import * as THREE from 'three';
import type { Room, MessageAction, Unsubscribe } from '@trystero-p2p/core/types';
import type {
  CoopActiveTransport,
  CoopHudSnapshot,
  CoopTransportMode,
  FloatingTextKind,
  MinimapBlip,
  SpeciesId,
} from '../types';
import {
  getLifeStageForGrowth,
  getSkinById,
  SPECIES_CATALOG,
} from '../types';
import {
  animateDinosaurRig,
  applySkinToRig,
  createDinosaurRig,
  DinosaurRig,
} from '../dinoModel';
import type { CombatVfxSystem } from '../combatVfx';
import type { DinoAudioEngine } from '../audio';

const TRYSTERO_APP_ID = 'dino3d-sanctuary-coop-v1';

export type CoopPeerStatePayload = {
  name: string;
  species: SpeciesId;
  skinId: string;
  growth: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speedRatio: number;
  inWater: boolean;
  isFlying: boolean;
  isSleeping: boolean;
  attackAnim: number;
  roarAnim: number;
  dashAnim: number;
  seed: number;
  preset: string;
};

export type CoopEventPayload =
  | { kind: 'roar' }
  | { kind: 'emote'; text: string }
  | { kind: 'egg_found'; eggIndex: number }
  | { kind: 'tree_shake'; treeIndex: number }
  | { kind: 'rock_break'; rockIndex: number };

interface RemotePeerEntity {
  peerId: string;
  name: string;
  species: SpeciesId;
  skinId: string;
  growth: number;
  inWater: boolean;
  isFlying: boolean;
  isSleeping: boolean;
  x: number;
  y: number;
  z: number;
  heading: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetHeading: number;
  speedRatio: number;
  attackAnim: number;
  roarAnim: number;
  dashAnim: number;
  rig: DinosaurRig;
  nameSprite: THREE.Sprite;
  nameTexture: THREE.CanvasTexture;
}

export interface DinoCoopCallbacks {
  scene: THREE.Scene;
  getAnisotropy: () => number;
  getShadows: () => boolean;
  vfx: CombatVfxSystem;
  audio: DinoAudioEngine;
  spawnFloatingText: (
    wx: number,
    wy: number,
    wz: number,
    text: string,
    kind?: FloatingTextKind,
    subtext?: string,
  ) => void;
  emitToast: (
    title: string,
    detail?: string,
    tone?: 'info' | 'reward' | 'warning',
  ) => void;
  onStatusChange: () => void;
  onPeerEvent: (peerId: string, peerName: string, evt: CoopEventPayload) => void;
}

function createNameplateSprite(name: string): {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 76;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const padX = 12;
    const padY = 10;
    const w = canvas.width - padX * 2;
    const h = canvas.height - padY * 2;
    const r = h * 0.5;
    ctx.beginPath();
    ctx.moveTo(padX + r, padY);
    ctx.lineTo(padX + w - r, padY);
    ctx.arc(padX + w - r, padY + r, r, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.lineTo(padX + r, padY + h);
    ctx.arc(padX + r, padY + r, r, Math.PI * 0.5, Math.PI * 1.5);
    ctx.closePath();

    ctx.fillStyle = 'rgba(10, 22, 36, 0.84)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#38BDF8';
    ctx.stroke();

    ctx.font = 'bold 28px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#E0F2FE';
    ctx.fillText(name.slice(0, 18), canvas.width * 0.5, canvas.height * 0.5 + 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.9, 0.7, 1);
  sprite.position.set(0, 3.0, 0);
  return { sprite, texture };
}

function updateNameplateTexture(
  entity: RemotePeerEntity,
  nextName: string,
): void {
  if (entity.name === nextName) return;
  entity.name = nextName;
  const { sprite, texture } = createNameplateSprite(nextName);
  entity.rig.root.remove(entity.nameSprite);
  entity.nameSprite.material.dispose();
  entity.nameTexture.dispose();
  entity.nameSprite = sprite;
  entity.nameTexture = texture;
  entity.rig.root.add(sprite);
}

function computeRigWorldScale(species: SpeciesId, growth: number): number {
  const spec = SPECIES_CATALOG[species] ?? SPECIES_CATALOG.trex;
  const stage = getLifeStageForGrowth(growth);
  return THREE.MathUtils.lerp(spec.baseScale, spec.adultScale, growth / 100) *
    (0.82 + stage.scaleFactor * 0.18);
}

function createSafePeerId(): string {
  const timePart = Date.now().toString(36);
  const randA = Math.random().toString(36).slice(2, 8);
  const randB = Math.random().toString(36).slice(2, 6);
  return `p_${timePart}_${randA}${randB}`.slice(0, 32);
}

function hasSecureWebCrypto(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    Boolean(window.crypto?.subtle)
  );
}

function mapTrysteroError(err: { code?: string; message?: string }): string {
  switch (err.code) {
    case 'relay-failed':
      return 'Mất kết nối relay WebRTC. Thử chuyển sang Wi-Fi nhà (LAN) hoặc thử lại.';
    case 'identity-failed':
      return 'Trình duyệt chặn Web Crypto trên http://IP. Hãy chọn "Wi-Fi nhà (LAN)" hoặc mở bằng https://.';
    case 'peer-connect-failed':
      return 'Không thể kết nối trực tiếp với máy bạn (khác mạng NAT chặt).';
    default:
      return err.message || 'Lỗi kết nối WebRTC P2P.';
  }
}

interface LanSseMessage {
  type?: 'ready' | 'join' | 'leave' | 'state' | 'event';
  from?: string;
  peers?: string[];
  lanHost?: string | null;
  payload?: unknown;
}

export class DinoCoopManager {
  private readonly callbacks: DinoCoopCallbacks;
  private room: Room | null = null;
  private stateAction: MessageAction<CoopPeerStatePayload> | null = null;
  private eventAction: MessageAction<CoopEventPayload> | null = null;
  private unsubs: Unsubscribe[] = [];
  private peers = new Map<string, RemotePeerEntity>();
  private knownPeerIds = new Set<string>();

  private roomCode: string | null = null;
  private playerName = 'Bé Khủng Long';
  private status: CoopHudSnapshot['status'] = 'idle';
  private error: string | null = null;
  private transport: CoopActiveTransport = null;
  private lanHost: string | null = null;
  private lanEventSource: EventSource | null = null;
  private lanPeerId: string | null = null;
  private lanStateInFlight = false;
  private unloadHandler: (() => void) | null = null;
  private connectSeq = 0;

  private sendAccum = 0;
  private lastLocalState: CoopPeerStatePayload | null = null;
  private disposed = false;

  constructor(callbacks: DinoCoopCallbacks) {
    this.callbacks = callbacks;
  }

  public async joinRoom(
    rawCode: string,
    rawName: string,
    mode: CoopTransportMode = 'auto',
  ): Promise<void> {
    if (this.disposed || typeof window === 'undefined') return;
    const cleanCode = rawCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 12);
    if (!cleanCode) {
      this.status = 'error';
      this.error = 'Vui lòng nhập mã phòng (ví dụ: 4821).';
      this.callbacks.onStatusChange();
      return;
    }

    const cleanName = rawName.trim().slice(0, 18) || 'Bé Khủng Long';
    this.leaveRoom(true);
    const seq = ++this.connectSeq;

    this.roomCode = cleanCode;
    this.playerName = cleanName;
    this.status = 'connecting';
    this.error = null;
    this.callbacks.onStatusChange();

    const preferred: 'lan' | 'p2p' =
      mode === 'lan'
        ? 'lan'
        : mode === 'p2p'
          ? 'p2p'
          : window.location.protocol === 'https:'
            ? 'p2p'
            : 'lan';

    if (preferred === 'p2p' && !hasSecureWebCrypto()) {
      this.status = 'error';
      this.error =
        'Chế độ Internet (P2P) cần HTTPS vì trình duyệt chặn Web Crypto trên http://IP. Hãy chọn "Wi-Fi nhà (LAN)" hoặc mở bằng https://.';
      this.callbacks.emitToast('Cần Wi-Fi LAN hoặc HTTPS', this.error, 'warning');
      this.callbacks.onStatusChange();
      return;
    }

    try {
      if (preferred === 'lan') {
        try {
          await this.connectLanRoom(cleanCode, seq);
          return;
        } catch (lanErr) {
          if (
            this.disposed ||
            this.connectSeq !== seq ||
            mode !== 'auto' ||
            !hasSecureWebCrypto()
          ) {
            throw lanErr;
          }
          await this.connectP2pRoom(cleanCode, seq);
          return;
        }
      }

      await this.connectP2pRoom(cleanCode, seq);
    } catch (err) {
      if (this.disposed || this.connectSeq !== seq) return;
      this.status = 'error';
      this.error =
        err instanceof Error
          ? err.message
          : 'Không thể kết nối phòng Co-op.';
      this.callbacks.emitToast(
        'Lỗi kết nối Co-op',
        this.error,
        'warning',
      );
      this.callbacks.onStatusChange();
    }
  }

  private async connectLanRoom(cleanCode: string, seq: number): Promise<void> {
    if (typeof EventSource === 'undefined') {
      throw new Error('Trình duyệt không hỗ trợ kết nối Wi-Fi LAN (SSE).');
    }

    const peerId = createSafePeerId();
    this.lanPeerId = peerId;
    const url = `/api/coop?room=${encodeURIComponent(cleanCode)}&peerId=${encodeURIComponent(peerId)}`;
    const es = new EventSource(url);
    this.lanEventSource = es;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const readyTimeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        if (this.lanEventSource === es) {
          this.lanEventSource = null;
        }
        es.close();
        reject(new Error('Hết thời gian kết nối máy chủ Wi-Fi LAN.'));
      }, 6000);

      const handleUnload = () => {
        if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
          try {
            navigator.sendBeacon(
              '/api/coop',
              JSON.stringify({ room: cleanCode, peerId, type: 'leave' }),
            );
          } catch {
            // Ignore unload beacon failures
          }
        }
      };

      es.onmessage = (rawEvent) => {
        if (this.disposed || this.connectSeq !== seq || this.lanEventSource !== es) {
          es.close();
          if (!settled) {
            settled = true;
            window.clearTimeout(readyTimeout);
            resolve();
          }
          return;
        }

        let msg: LanSseMessage;
        try {
          msg = JSON.parse(String(rawEvent.data)) as LanSseMessage;
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          if (!settled) {
            settled = true;
            window.clearTimeout(readyTimeout);
            this.transport = 'lan';
            this.lanHost = typeof msg.lanHost === 'string' ? msg.lanHost : null;
            this.status = 'connected';
            this.error = null;
            if (Array.isArray(msg.peers)) {
              for (const existingId of msg.peers) {
                if (typeof existingId === 'string' && existingId !== peerId) {
                  this.knownPeerIds.add(existingId);
                }
              }
            }
            this.removeUnloadHandler();
            let leaveSent = false;
            const onceUnload = () => {
              if (leaveSent) return;
              leaveSent = true;
              handleUnload();
            };
            this.unloadHandler = onceUnload;
            window.addEventListener('pagehide', onceUnload);
            window.addEventListener('beforeunload', onceUnload);

            if (this.lastLocalState) {
              void this.postLanMessage('state', {
                ...this.lastLocalState,
                name: this.playerName,
              });
            }

            this.callbacks.emitToast(
              `Đã vào phòng ${cleanCode} (Wi-Fi LAN)`,
              'Bé và người thân cùng Wi-Fi có thể chơi chung ngay!',
              'reward',
            );
            this.callbacks.onStatusChange();
            resolve();
          }
          return;
        }

        if (msg.type === 'join' && typeof msg.from === 'string') {
          const joinedId = msg.from;
          if (joinedId !== peerId) {
            this.knownPeerIds.add(joinedId);
            if (this.lastLocalState) {
              void this.postLanMessage(
                'state',
                { ...this.lastLocalState, name: this.playerName },
                joinedId,
              );
            }
            this.callbacks.onStatusChange();
          }
          return;
        }

        if (msg.type === 'leave' && typeof msg.from === 'string') {
          const leftId = msg.from;
          this.knownPeerIds.delete(leftId);
          const existing = this.peers.get(leftId);
          if (existing) {
            this.callbacks.emitToast(
              'Bạn đã rời phòng',
              `${existing.name} vừa ngắt kết nối.`,
              'info',
            );
            this.removePeer(leftId);
          }
          this.callbacks.onStatusChange();
          return;
        }

        if (msg.type === 'state' && typeof msg.from === 'string' && msg.payload) {
          this.knownPeerIds.add(msg.from);
          this.handleRemoteState(msg.from, msg.payload as CoopPeerStatePayload);
          return;
        }

        if (msg.type === 'event' && typeof msg.from === 'string' && msg.payload) {
          this.handleRemoteEvent(msg.from, msg.payload as CoopEventPayload);
        }
      };

      es.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(readyTimeout);
          if (this.lanEventSource === es) {
            this.lanEventSource = null;
          }
          es.close();
          reject(new Error('Không thể kết nối máy chủ Wi-Fi LAN (/api/coop).'));
          return;
        }

        if (
          es.readyState === EventSource.CLOSED &&
          this.connectSeq === seq &&
          !this.disposed
        ) {
          this.status = 'error';
          this.error = 'Mất kết nối máy chủ LAN.';
          this.callbacks.onStatusChange();
        }
      };
    });
  }

  private async connectP2pRoom(cleanCode: string, seq: number): Promise<void> {
    if (!hasSecureWebCrypto()) {
      throw new Error(
        'Chế độ Internet (P2P) cần HTTPS hoặc localhost vì trình duyệt chặn Web Crypto.',
      );
    }

    const { joinRoom } = await import('trystero');
    if (this.disposed || this.connectSeq !== seq) return;

    const room = joinRoom(
      { appId: TRYSTERO_APP_ID },
      `dino3d-room-${cleanCode}`,
    );
    if (this.disposed || this.connectSeq !== seq) {
      void room.leave().catch(() => {});
      return;
    }
    this.room = room;

    const stateAct = room.makeAction<CoopPeerStatePayload>('dino_state');
    const eventAct = room.makeAction<CoopEventPayload>('dino_event');
    this.stateAction = stateAct;
    this.eventAction = eventAct;

    this.unsubs.push(
      room.onPeerJoin(({ peerId }) => {
        this.knownPeerIds.add(peerId);
        if (this.lastLocalState && this.stateAction) {
          void this.stateAction
            .send(
              { ...this.lastLocalState, name: this.playerName },
              { target: peerId },
            )
            .catch(() => {});
        }
        this.callbacks.onStatusChange();
      }),
      room.onPeerLeave(({ peerId }) => {
        this.knownPeerIds.delete(peerId);
        const existing = this.peers.get(peerId);
        if (existing) {
          this.callbacks.emitToast(
            'Bạn đã rời phòng',
            `${existing.name} vừa ngắt kết nối.`,
            'info',
          );
          this.removePeer(peerId);
        }
        this.callbacks.onStatusChange();
      }),
      room.onError((err) => {
        if (this.disposed || this.connectSeq !== seq) return;
        this.error = mapTrysteroError(err);
        this.callbacks.onStatusChange();
      }),
      stateAct.onMessage((data, { peerId }) => {
        this.knownPeerIds.add(peerId);
        this.handleRemoteState(peerId, data);
      }),
      eventAct.onMessage((evt, { peerId }) => {
        this.handleRemoteEvent(peerId, evt);
      }),
    );

    let readyTimeoutId: number | null = null;
    try {
      await Promise.race([
        room.ready,
        new Promise<never>((_, reject) => {
          readyTimeoutId = window.setTimeout(() => {
            reject(new Error('Hết thời gian kết nối relay P2P.'));
          }, 12_000);
        }),
      ]);
    } finally {
      if (readyTimeoutId !== null) {
        window.clearTimeout(readyTimeoutId);
      }
    }

    if (this.disposed || this.connectSeq !== seq || this.room !== room) return;

    this.transport = 'p2p';
    this.lanHost = null;
    this.status = 'connected';
    this.error = null;
    this.callbacks.emitToast(
      `Đã vào phòng ${cleanCode} (Internet P2P)`,
      'Chia sẻ mã phòng này để người thân cùng chơi chung!',
      'reward',
    );
    this.callbacks.onStatusChange();
  }

  private removeUnloadHandler(): void {
    if (this.unloadHandler && typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.unloadHandler);
      window.removeEventListener('beforeunload', this.unloadHandler);
    }
    this.unloadHandler = null;
  }

  private async postLanMessage(
    type: 'state' | 'event' | 'leave',
    payload?: unknown,
    target?: string,
  ): Promise<void> {
    if (!this.roomCode || !this.lanPeerId) return;
    try {
      await fetch('/api/coop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room: this.roomCode,
          peerId: this.lanPeerId,
          type,
          payload,
          target,
        }),
      });
    } catch {
      // Ignore transient network errors on state/event ticks
    }
  }

  public leaveRoom(silent = false): void {
    this.connectSeq += 1;

    const prevRoomCode = this.roomCode;
    const prevLanPeerId = this.lanPeerId;
    const prevTransport = this.transport;

    this.removeUnloadHandler();

    if (this.lanEventSource) {
      this.lanEventSource.close();
      this.lanEventSource = null;
    }

    if (prevRoomCode && prevLanPeerId && (prevTransport === 'lan' || !this.room)) {
      void fetch('/api/coop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          room: prevRoomCode,
          peerId: prevLanPeerId,
          type: 'leave',
        }),
      }).catch(() => {});
    }
    this.lanPeerId = null;
    this.lanStateInFlight = false;

    for (const unsub of this.unsubs) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.unsubs = [];

    if (this.room) {
      const prevRoom = this.room;
      this.room = null;
      void prevRoom.leave().catch(() => {});
    }

    this.stateAction = null;
    this.eventAction = null;
    this.knownPeerIds.clear();
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }

    const hadRoom = this.roomCode !== null;
    this.roomCode = null;
    this.status = 'idle';
    this.error = null;
    this.transport = null;
    this.lanHost = null;
    this.sendAccum = 0;

    if (hadRoom && !silent) {
      this.callbacks.emitToast('Đã rời phòng Co-op', undefined, 'info');
    }
    this.callbacks.onStatusChange();
  }

  public broadcastEvent(evt: CoopEventPayload): void {
    const hasRemotePeers = this.peers.size > 0 || this.knownPeerIds.size > 0;
    if (this.status !== 'connected' || !hasRemotePeers) return;

    if (this.transport === 'lan') {
      void this.postLanMessage('event', evt);
      return;
    }
    if (this.eventAction) {
      void this.eventAction.send(evt).catch(() => {});
    }
  }

  public update(
    dt: number,
    elapsed: number,
    localState: CoopPeerStatePayload,
  ): void {
    this.lastLocalState = { ...localState, name: this.playerName };
    const hasRemotePeers = this.peers.size > 0 || this.knownPeerIds.size > 0;

    if (this.status === 'connected' && hasRemotePeers) {
      this.sendAccum += dt;
      if (this.sendAccum >= 0.07) {
        this.sendAccum = 0;
        if (this.transport === 'lan') {
          if (!this.lanStateInFlight) {
            this.lanStateInFlight = true;
            void this.postLanMessage('state', this.lastLocalState).finally(() => {
              this.lanStateInFlight = false;
            });
          }
        } else if (this.stateAction) {
          void this.stateAction.send(this.lastLocalState).catch(() => {});
        }
      }
    }

    this.peers.forEach((peer) => {
      const posBlend = 1 - Math.exp(-Math.min(0.1, dt) * 14);
      peer.x = THREE.MathUtils.lerp(peer.x, peer.targetX, posBlend);
      peer.y = THREE.MathUtils.lerp(peer.y, peer.targetY, posBlend);
      peer.z = THREE.MathUtils.lerp(peer.z, peer.targetZ, posBlend);

      let angleDiff = peer.targetHeading - peer.heading;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      peer.heading += angleDiff * posBlend;

      peer.roarAnim = Math.max(0, peer.roarAnim - dt * 1.15);
      peer.attackAnim = Math.max(0, peer.attackAnim - dt * 2.9);
      peer.dashAnim = Math.max(0, peer.dashAnim - dt * 3.1);

      const rigScale = computeRigWorldScale(peer.species, peer.growth);
      peer.rig.root.scale.setScalar(rigScale);
      peer.rig.root.position.set(
        peer.x,
        peer.isSleeping ? peer.y - 0.34 * rigScale : peer.y,
        peer.z,
      );
      peer.rig.root.rotation.y = peer.heading;
      peer.rig.contactShadow.visible = !peer.inWater && !peer.isFlying;

      animateDinosaurRig(peer.rig, {
        time: elapsed,
        speedRatio: peer.isSleeping ? 0 : peer.speedRatio,
        attackAnim: peer.attackAnim,
        heavySkillAnim: 0,
        tailWhipAnim: 0,
        dashAnim: peer.dashAnim,
        roarAnim: peer.roarAnim,
        drinkAnim: 0,
        inWater: peer.inWater,
        isFlying: peer.isFlying,
      });

      if (peer.isSleeping && peer.rig.bones) {
        const breath = Math.sin(elapsed * 1.6);
        peer.rig.bones.chest.rotation.x += 0.14 + breath * 0.02;
        peer.rig.bones.neck.rotation.x += 0.38;
        peer.rig.bones.head.rotation.x += 0.32 + breath * 0.03;
        peer.rig.bones.head.rotation.y += 0.42;
        peer.rig.bones.tailBase.rotation.y += 0.45;
      }
    });
  }

  public getFirstPeerPosition(): {
    x: number;
    y: number;
    z: number;
    name: string;
  } | null {
    const first = this.peers.values().next().value as
      | RemotePeerEntity
      | undefined;
    if (!first) return null;
    return { x: first.x, y: first.y, z: first.z, name: first.name };
  }

  public getMinimapBlips(
    px: number,
    pz: number,
    maxR: number,
  ): MinimapBlip[] {
    const blips: MinimapBlip[] = [];
    this.peers.forEach((peer) => {
      let dx = peer.x - px;
      let dz = peer.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist > maxR * 0.92 && dist > 0.001) {
        const scale = (maxR * 0.92) / dist;
        dx *= scale;
        dz *= scale;
      }
      blips.push({ dx, dz, kind: 'friend' });
    });
    return blips;
  }

  public getHudSnapshot(): CoopHudSnapshot {
    return {
      connected: this.status === 'connected',
      roomCode: this.roomCode,
      peerCount: this.peers.size,
      peerNames: Array.from(this.peers.values()).map((p) => p.name),
      playerName: this.playerName,
      status: this.status,
      error: this.error,
      transport: this.transport,
      lanHost: this.lanHost,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.leaveRoom(true);
  }

  private handleRemoteState(
    peerId: string,
    data: CoopPeerStatePayload,
  ): void {
    if (this.disposed) return;
    const validSpecies: SpeciesId = SPECIES_CATALOG[data.species]
      ? data.species
      : 'trex';
    const skin = getSkinById(data.skinId);
    const peerName = (data.name || 'Bạn Khủng Long').slice(0, 18);
    let peer = this.peers.get(peerId);

    if (!peer) {
      const rig = createDinosaurRig(
        validSpecies,
        skin,
        this.callbacks.getAnisotropy(),
        this.callbacks.getShadows(),
      );
      const { sprite, texture } = createNameplateSprite(peerName);
      rig.root.add(sprite);
      const rigScale = computeRigWorldScale(validSpecies, data.growth);
      rig.root.scale.setScalar(rigScale);
      rig.root.position.set(data.x, data.y, data.z);
      rig.root.rotation.y = data.heading;
      this.callbacks.scene.add(rig.root);

      peer = {
        peerId,
        name: peerName,
        species: validSpecies,
        skinId: skin.id,
        growth: data.growth,
        inWater: data.inWater,
        isFlying: data.isFlying,
        isSleeping: data.isSleeping,
        x: data.x,
        y: data.y,
        z: data.z,
        heading: data.heading,
        targetX: data.x,
        targetY: data.y,
        targetZ: data.z,
        targetHeading: data.heading,
        speedRatio: data.speedRatio,
        attackAnim: data.attackAnim,
        roarAnim: data.roarAnim,
        dashAnim: data.dashAnim,
        rig,
        nameSprite: sprite,
        nameTexture: texture,
      };
      this.peers.set(peerId, peer);
      this.callbacks.emitToast(
        `${peerName} đã tham gia!`,
        `Đang chơi ${SPECIES_CATALOG[validSpecies].name} trên cùng hòn đảo.`,
        'reward',
      );
      this.callbacks.onStatusChange();
      return;
    }

    if (peer.species !== validSpecies) {
      const newRig = createDinosaurRig(
        validSpecies,
        skin,
        this.callbacks.getAnisotropy(),
        this.callbacks.getShadows(),
      );
      peer.rig.root.remove(peer.nameSprite);
      this.callbacks.scene.remove(peer.rig.root);
      peer.rig.dispose();
      newRig.root.add(peer.nameSprite);
      this.callbacks.scene.add(newRig.root);
      peer.rig = newRig;
      peer.species = validSpecies;
      peer.skinId = skin.id;
    } else if (peer.skinId !== skin.id || peer.inWater !== data.inWater) {
      applySkinToRig(
        peer.rig,
        skin,
        this.callbacks.getAnisotropy(),
        undefined,
        data.inWater,
      );
      peer.skinId = skin.id;
    }

    updateNameplateTexture(peer, peerName);
    peer.growth = data.growth;
    peer.inWater = data.inWater;
    peer.isFlying = data.isFlying;
    peer.isSleeping = data.isSleeping;
    peer.targetX = data.x;
    peer.targetY = data.y;
    peer.targetZ = data.z;
    peer.targetHeading = data.heading;
    peer.speedRatio = data.speedRatio;
    peer.attackAnim = Math.max(peer.attackAnim, data.attackAnim);
    peer.roarAnim = Math.max(peer.roarAnim, data.roarAnim);
    peer.dashAnim = Math.max(peer.dashAnim, data.dashAnim);
  }

  private handleRemoteEvent(peerId: string, evt: CoopEventPayload): void {
    const peer = this.peers.get(peerId);
    const peerName = peer?.name ?? 'Bạn Khủng Long';
    if (peer) {
      if (evt.kind === 'roar') {
        peer.roarAnim = 1.0;
        const spec = SPECIES_CATALOG[peer.species];
        this.callbacks.audio.playRoar(spec.roarPitchHz, peer.growth / 100);
        this.callbacks.vfx.spawnShockwave({
          x: peer.x,
          y: peer.y + 0.35,
          z: peer.z,
          color: '#38BDF8',
          startScale: 0.8,
          endScale: 9.0,
          duration: 0.55,
        });
        this.callbacks.spawnFloatingText(
          peer.x,
          peer.y + 2.5,
          peer.z,
          'GRRR!!',
          'fury',
          peerName,
        );
      } else if (evt.kind === 'emote') {
        this.callbacks.spawnFloatingText(
          peer.x,
          peer.y + 2.8,
          peer.z,
          evt.text,
          'dna',
          peerName,
        );
        this.callbacks.emitToast(peerName, evt.text, 'info');
      }
    }
    this.callbacks.onPeerEvent(peerId, peerName, evt);
  }

  private removePeer(peerId: string): void {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    this.peers.delete(peerId);
    this.callbacks.scene.remove(peer.rig.root);
    peer.nameSprite.material.dispose();
    peer.nameTexture.dispose();
    peer.rig.dispose();
  }
}
