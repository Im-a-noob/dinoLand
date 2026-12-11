import os from 'node:os';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_ROOMS = 64;
const MAX_PEERS_PER_ROOM = 8;
const STALE_PEER_TTL_MS = 35_000;
const HEARTBEAT_INTERVAL_MS = 12_000;

interface ServerPeer {
  peerId: string;
  sendRaw: (chunk: string) => void;
  close: () => void;
  cleanup: (broadcastLeave: boolean) => void;
  lastSeen: number;
  lastState: unknown | null;
}

interface ServerRoom {
  peers: Map<string, ServerPeer>;
  updatedAt: number;
}

const globalScope = globalThis as typeof globalThis & {
  __dino3dCoopRooms?: Map<string, ServerRoom>;
};

function getRoomRegistry(): Map<string, ServerRoom> {
  if (!globalScope.__dino3dCoopRooms) {
    globalScope.__dino3dCoopRooms = new Map<string, ServerRoom>();
  }
  return globalScope.__dino3dCoopRooms;
}

function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 12);
}

function sanitizePeerId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 36);
}

function isPrivate172(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  if (parts[0] !== '172') return false;
  const second = Number(parts[1]);
  return second >= 16 && second <= 31;
}

function detectPrimaryLanIpv4(): string | null {
  try {
    const interfaces = os.networkInterfaces();
    const candidates: string[] = [];
    for (const entries of Object.values(interfaces)) {
      if (!entries) continue;
      for (const entry of entries) {
        const isV4 = entry.family === 'IPv4' || String(entry.family) === '4';
        if (!isV4 || entry.internal) continue;
        if (entry.address.startsWith('169.254.')) continue;
        candidates.push(entry.address);
      }
    }
    if (candidates.length === 0) return null;
    return (
      candidates.find((ip) => ip.startsWith('192.168.')) ??
      candidates.find((ip) => ip.startsWith('10.')) ??
      candidates.find((ip) => isPrivate172(ip)) ??
      candidates[0]
    );
  } catch {
    return null;
  }
}

function formatSseMessage(payload: Record<string, unknown>): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function broadcastToRoom(
  room: ServerRoom,
  senderId: string,
  payload: Record<string, unknown>,
  targetId?: string,
): void {
  const chunk = formatSseMessage(payload);
  if (targetId) {
    const targetPeer = room.peers.get(targetId);
    if (targetPeer && targetId !== senderId) {
      targetPeer.sendRaw(chunk);
    }
    return;
  }
  room.peers.forEach((peer, id) => {
    if (id !== senderId) {
      peer.sendRaw(chunk);
    }
  });
}

function pruneStalePeers(
  rooms: Map<string, ServerRoom>,
  now = Date.now(),
): void {
  rooms.forEach((room, roomCode) => {
    const expired: ServerPeer[] = [];
    room.peers.forEach((peer) => {
      if (now - peer.lastSeen > STALE_PEER_TTL_MS) {
        expired.push(peer);
      }
    });
    for (const peer of expired) {
      peer.cleanup(true);
    }
    if (room.peers.size === 0) {
      rooms.delete(roomCode);
    }
  });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const roomCode = sanitizeRoomCode(url.searchParams.get('room'));
  const peerId = sanitizePeerId(url.searchParams.get('peerId'));

  if (!roomCode || !peerId) {
    return Response.json(
      { ok: false, error: 'Thiếu mã phòng hoặc mã người chơi hợp lệ.' },
      { status: 400 },
    );
  }

  const rooms = getRoomRegistry();
  pruneStalePeers(rooms);

  let room = rooms.get(roomCode);
  if (!room) {
    if (rooms.size >= MAX_ROOMS) {
      return Response.json(
        { ok: false, error: 'Máy chủ LAN đang có quá nhiều phòng hoạt động.' },
        { status: 503 },
      );
    }
    room = { peers: new Map<string, ServerPeer>(), updatedAt: Date.now() };
    rooms.set(roomCode, room);
  }

  const existingSamePeer = room.peers.get(peerId);
  if (existingSamePeer) {
    existingSamePeer.cleanup(false);
  } else if (room.peers.size >= MAX_PEERS_PER_ROOM) {
    return Response.json(
      { ok: false, error: `Phòng ${roomCode} đã đủ ${MAX_PEERS_PER_ROOM} người chơi.` },
      { status: 429 },
    );
  }

  const encoder = new TextEncoder();
  const targetRoom = room;
  let cleanedUp = false;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let peerRef: ServerPeer | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let streamClosed = false;

      const sendRaw = (chunk: string) => {
        if (streamClosed || cleanedUp) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup(true);
        }
      };

      const closeStream = () => {
        if (streamClosed) return;
        streamClosed = true;
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      };

      const cleanup = (broadcastLeave: boolean) => {
        if (cleanedUp) return;
        cleanedUp = true;
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        request.signal.removeEventListener('abort', onAbort);
        closeStream();

        if (peerRef && targetRoom.peers.get(peerId) === peerRef) {
          targetRoom.peers.delete(peerId);
          targetRoom.updatedAt = Date.now();
          if (broadcastLeave) {
            broadcastToRoom(targetRoom, peerId, { type: 'leave', from: peerId });
          }
          if (targetRoom.peers.size === 0) {
            rooms.delete(roomCode);
          }
        }
      };

      const onAbort = () => cleanup(true);

      const existingPeers: Array<{ id: string; lastState: unknown | null }> = [];
      targetRoom.peers.forEach((other, otherId) => {
        if (otherId !== peerId) {
          existingPeers.push({ id: otherId, lastState: other.lastState });
        }
      });

      const peer: ServerPeer = {
        peerId,
        sendRaw,
        close: closeStream,
        cleanup,
        lastSeen: Date.now(),
        lastState: null,
      };
      peerRef = peer;
      targetRoom.peers.set(peerId, peer);
      targetRoom.updatedAt = Date.now();

      request.signal.addEventListener('abort', onAbort);

      sendRaw(
        formatSseMessage({
          type: 'ready',
          peers: existingPeers.map((entry) => entry.id),
          lanHost: detectPrimaryLanIpv4(),
        }),
      );

      for (const other of existingPeers) {
        if (other.lastState !== null) {
          sendRaw(
            formatSseMessage({
              type: 'state',
              from: other.id,
              payload: other.lastState,
            }),
          );
        }
      }

      broadcastToRoom(targetRoom, peerId, { type: 'join', from: peerId });

      heartbeatTimer = setInterval(() => {
        if (cleanedUp) return;
        peer.lastSeen = Date.now();
        sendRaw(': ping\n\n');
      }, HEARTBEAT_INTERVAL_MS);
    },
    cancel() {
      peerRef?.cleanup(true);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown> | null = null;
  try {
    const rawText = await request.text();
    if (rawText) {
      body = JSON.parse(rawText) as Record<string, unknown>;
    }
  } catch {
    return Response.json(
      { ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' },
      { status: 400 },
    );
  }

  if (!body || typeof body !== 'object') {
    return Response.json(
      { ok: false, error: 'Thiếu nội dung yêu cầu.' },
      { status: 400 },
    );
  }

  const roomCode = sanitizeRoomCode(body.room);
  const peerId = sanitizePeerId(body.peerId);
  const msgType = typeof body.type === 'string' ? body.type : '';
  const targetId = sanitizePeerId(body.target) || undefined;

  if (!roomCode || !peerId) {
    return Response.json(
      { ok: false, error: 'Thiếu mã phòng hoặc mã người chơi.' },
      { status: 400 },
    );
  }

  const rooms = getRoomRegistry();
  const room = rooms.get(roomCode);

  if (msgType === 'leave') {
    if (room) {
      const existing = room.peers.get(peerId);
      if (existing) {
        existing.cleanup(true);
      } else {
        broadcastToRoom(room, peerId, { type: 'leave', from: peerId });
      }
      if (room.peers.size === 0) {
        rooms.delete(roomCode);
      }
    }
    return Response.json({ ok: true, peerCount: 0 });
  }

  if (!room) {
    return Response.json({ ok: true, peerCount: 0 });
  }

  const sender = room.peers.get(peerId);
  if (sender) {
    sender.lastSeen = Date.now();
    room.updatedAt = sender.lastSeen;
  }

  if (msgType === 'state') {
    if (sender && body.payload !== undefined) {
      sender.lastState = body.payload;
    }
    if (body.payload !== undefined) {
      broadcastToRoom(
        room,
        peerId,
        { type: 'state', from: peerId, payload: body.payload },
        targetId,
      );
    }
  } else if (msgType === 'event') {
    if (body.payload !== undefined) {
      broadcastToRoom(
        room,
        peerId,
        { type: 'event', from: peerId, payload: body.payload },
        targetId,
      );
    }
  } else {
    return Response.json(
      { ok: false, error: 'Loại gói tin Co-op không được hỗ trợ.' },
      { status: 400 },
    );
  }

  return Response.json({
    ok: true,
    peerCount: Math.max(0, room.peers.size - (sender ? 1 : 0)),
  });
}
