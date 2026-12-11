'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  LogOut,
  Navigation,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { CoopHudSnapshot, CoopTransportMode } from '@/lib/dino/types';

const NICKNAME_STORAGE_KEY = 'dino3d_coop_name';

const QUICK_EMOTES = [
  '👋 Chào bạn!',
  '❤️ Yêu quá!',
  '🦖 Đi theo tớ!',
  '🍌 Ăn chuối!',
];

interface ClientEnvFlags {
  ready: boolean;
  isHttps: boolean;
  canUseP2p: boolean;
  isLocalhost: boolean;
  originPort: string;
  pathname: string;
}

const DEFAULT_ENV_FLAGS: ClientEnvFlags = {
  ready: false,
  isHttps: false,
  canUseP2p: false,
  isLocalhost: false,
  originPort: '',
  pathname: '/',
};

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback to execCommand below
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function CoopRoomModal({
  open,
  coop,
  initialRoomCode,
  onJoinRoom,
  onLeaveRoom,
  onSendEmote,
  onTeleportToFriend,
  onClose,
}: {
  open: boolean;
  coop: CoopHudSnapshot;
  initialRoomCode?: string | null;
  onJoinRoom: (roomCode: string, playerName: string, mode: CoopTransportMode) => void;
  onLeaveRoom: () => void;
  onSendEmote: (text: string) => void;
  onTeleportToFriend: () => void;
  onClose: () => void;
}) {
  const [nickname, setNickname] = useState('Bé Khủng Long');
  const [roomInput, setRoomInput] = useState(initialRoomCode ?? '');
  const [mode, setMode] = useState<CoopTransportMode>('auto');
  const [copiedMode, setCopiedMode] = useState<'code' | 'link' | null>(null);
  const [envFlags, setEnvFlags] = useState<ClientEnvFlags>(DEFAULT_ENV_FLAGS);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedName = window.localStorage.getItem(NICKNAME_STORAGE_KEY);
      if (savedName) setNickname(savedName);
    } catch {
      // Ignore storage errors
    }
    const hostname = window.location.hostname;
    setEnvFlags({
      ready: true,
      isHttps: window.location.protocol === 'https:',
      canUseP2p: Boolean(window.isSecureContext && window.crypto?.subtle),
      isLocalhost:
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '[::1]',
      originPort: window.location.port,
      pathname: window.location.pathname || '/',
    });
  }, []);

  useEffect(() => {
    if (initialRoomCode) {
      setRoomInput(initialRoomCode);
    }
  }, [initialRoomCode]);

  if (!open) return null;

  const persistName = (name: string) => {
    const clean = name.slice(0, 18);
    setNickname(clean);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(NICKNAME_STORAGE_KEY, clean);
      } catch {
        // Ignore storage errors
      }
    }
  };

  const handleCreateRoom = () => {
    const randomCode = String(1000 + Math.floor(Math.random() * 9000));
    setRoomInput(randomCode);
    onJoinRoom(randomCode, nickname || 'Bé Khủng Long', mode);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onJoinRoom(roomInput, nickname || 'Bé Khủng Long', mode);
  };

  const lanInviteUrl =
    coop.roomCode &&
    coop.transport === 'lan' &&
    envFlags.isLocalhost &&
    coop.lanHost
      ? `http://${coop.lanHost}${envFlags.originPort ? `:${envFlags.originPort}` : ''}${envFlags.pathname}?room=${encodeURIComponent(coop.roomCode)}`
      : null;

  const handleCopy = async (copyKind: 'code' | 'link') => {
    if (!coop.roomCode || typeof window === 'undefined') return;
    const text =
      copyKind === 'code'
        ? coop.roomCode
        : lanInviteUrl ??
          `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(coop.roomCode)}`;
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopiedMode(copyKind);
      window.setTimeout(() => setCopiedMode(null), 1800);
    }
  };

  const modeHelperText =
    mode === 'auto'
      ? envFlags.ready && envFlags.isHttps
        ? 'Đang mở qua HTTPS: tự chọn Internet (P2P) xuyên mạng.'
        : 'Đang mở qua HTTP: tự chọn Wi-Fi nhà (LAN) để điện thoại/iPad vào được bằng IP.'
      : mode === 'lan'
        ? 'Chơi chung cùng mạng Wi-Fi (hỗ trợ cả http://192.168.x.x không cần HTTPS).'
        : envFlags.ready && !envFlags.canUseP2p
          ? 'Chế độ Internet (P2P) cần HTTPS vì trình duyệt khóa Web Crypto trên http://IP.'
          : 'Kết nối P2P trực tiếp qua Internet (yêu cầu HTTPS hoặc localhost).';

  return (
    <div
      data-hud-interactive="true"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="d3-stone-panel w-full max-w-[420px] rounded-[6px] border border-[#9A7544]/75 bg-[#120D0A] p-4 sm:p-5 text-[#F5E6CC] shadow-[0_20px_50px_rgba(0,0,0,0.85)]"
      >
        <div className="flex items-center justify-between border-b border-[#9A7544]/30 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#38BDF8]/60 bg-[#0C2A44] text-[#7DD3FC]">
              <Users className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-[#F5E6CC]">
                Chơi Chung Co-op
              </h2>
              <p className="text-[11px] text-[#B8A182]">
                Hỗ trợ cả Wi-Fi nhà (LAN HTTP) &amp; Internet (WebRTC P2P)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng Co-op"
            className="flex h-8 w-8 items-center justify-center rounded-[3px] border border-[#9A7544]/40 bg-[#1B130E] text-[#D7C7B0] hover:border-[#E5B869]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3.5 space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#C9B9A3]">
              Tên của bé / người chơi
            </label>
            <input
              type="text"
              value={nickname}
              onChange={(e) => persistName(e.target.value)}
              maxLength={18}
              placeholder="Bé Khủng Long"
              className="mt-1 w-full rounded-[3px] border border-[#8E6D43]/60 bg-[#0B0807] px-3 py-2 text-sm text-[#FFF3DB] outline-none focus:border-[#38BDF8]"
            />
          </div>

          {!coop.connected && coop.status !== 'connecting' ? (
            <>
              <div>
                <div className="mb-1 text-[11px] font-semibold text-[#C9B9A3]">
                  Chế độ kết nối
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'auto', label: 'Tự động' },
                      { id: 'lan', label: 'Wi-Fi nhà (LAN)' },
                      { id: 'p2p', label: 'Internet (P2P)' },
                    ] as const
                  ).map((opt) => {
                    const active = mode === opt.id;
                    const p2pDisabledNote =
                      opt.id === 'p2p' && envFlags.ready && !envFlags.canUseP2p;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMode(opt.id)}
                        className={`rounded-[3px] border px-2 py-1.5 text-[11px] font-semibold transition ${
                          active
                            ? 'border-[#38BDF8] bg-[#0C2A44] text-[#E0F2FE]'
                            : 'border-[#8E6D43]/45 bg-[#16100C] text-[#C9B9A3] hover:border-[#D4A75A]/70'
                        } ${p2pDisabledNote ? 'opacity-55' : ''}`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p
                  className={`mt-1 text-[10.5px] leading-snug ${
                    mode === 'p2p' && envFlags.ready && !envFlags.canUseP2p
                      ? 'text-[#FBBF24]'
                      : 'text-[#9E8B74]'
                  }`}
                >
                  {modeHelperText}
                </p>
              </div>

              <button
                type="button"
                onClick={handleCreateRoom}
                className="flex w-full items-center justify-center gap-2 rounded-[4px] border border-[#7DD3FC]/70 bg-gradient-to-b from-[#0284C7] to-[#0369A1] px-4 py-2.5 font-display text-sm font-bold text-white shadow-[0_6px_16px_rgba(2,132,199,0.35)] hover:brightness-110 active:scale-[0.99]"
              >
                <Sparkles className="h-4 w-4" />
                Tạo Phòng Mới (Mã 4 số)
              </button>

              <div className="flex items-center gap-2 text-[11px] text-[#8E7D6B]">
                <span className="h-px flex-1 bg-[#8E6D43]/30" />
                <span>Hoặc nhập mã phòng</span>
                <span className="h-px flex-1 bg-[#8E6D43]/30" />
              </div>

              <form onSubmit={handleJoinSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                  maxLength={12}
                  placeholder="Ví dụ: 4821"
                  className="flex-1 rounded-[3px] border border-[#8E6D43]/60 bg-[#0B0807] px-3 py-2 font-mono text-sm uppercase tracking-wider text-[#FDE047] outline-none focus:border-[#38BDF8]"
                />
                <button
                  type="submit"
                  className="rounded-[3px] border border-[#D4A75A]/80 bg-gradient-to-b from-[#92400E] to-[#5C2809] px-4 py-2 font-display text-xs sm:text-sm font-bold text-[#FFF3DB] hover:brightness-115"
                >
                  Vào Phòng
                </button>
              </form>

              {coop.error && (
                <div className="rounded-[3px] border border-[#EF4444]/50 bg-[#450A0A]/70 px-3 py-2 text-xs text-[#FCA5A5]">
                  {coop.error}
                </div>
              )}
            </>
          ) : coop.status === 'connecting' ? (
            <div className="rounded-[4px] border border-[#38BDF8]/45 bg-[#0C2338]/75 p-4 text-center">
              <div className="font-display text-sm font-bold text-[#7DD3FC]">
                Đang kết nối phòng {coop.roomCode}...
              </div>
              <p className="mt-1 text-xs text-[#B8D8F0]">
                {mode === 'lan' || (!envFlags.isHttps && mode === 'auto')
                  ? 'Đang mở kênh Wi-Fi nhà (LAN Relay)...'
                  : 'Đang mở kênh WebRTC P2P qua Internet...'}
              </p>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="mt-3 rounded-[3px] border border-[#8E6D43]/60 bg-[#1B130E] px-3 py-1.5 text-xs text-[#E8D6B9] hover:border-[#E5B869]"
              >
                Hủy kết nối
              </button>
            </div>
          ) : (
            <div className="space-y-3 rounded-[4px] border border-[#38BDF8]/50 bg-[#0B1B2B]/80 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[#93C5FD]">
                      Mã phòng hiện tại
                    </span>
                    <span className="rounded-full border border-[#38BDF8]/40 bg-[#0C2A44] px-2 py-0.5 text-[10px] font-semibold text-[#BAE6FD]">
                      {coop.transport === 'lan'
                        ? '📶 Wi-Fi nhà (LAN)'
                        : '🌐 Internet (P2P)'}
                    </span>
                  </div>
                  <div className="font-mono text-2xl font-extrabold tracking-widest text-[#FDE047]">
                    {coop.roomCode}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy('code')}
                    className="inline-flex items-center gap-1 rounded-[3px] border border-[#38BDF8]/50 bg-[#0C2A44] px-2.5 py-1.5 text-xs font-semibold text-[#E0F2FE] hover:brightness-115"
                  >
                    {copiedMode === 'code' ? (
                      <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy mã
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy('link')}
                    className="inline-flex items-center gap-1 rounded-[3px] border border-[#38BDF8]/50 bg-[#0C2A44] px-2.5 py-1.5 text-xs font-semibold text-[#E0F2FE] hover:brightness-115"
                  >
                    {copiedMode === 'link' ? (
                      <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    Link mời
                  </button>
                </div>
              </div>

              {lanInviteUrl && (
                <div className="rounded-[3px] border border-[#38BDF8]/30 bg-[#071524] px-2.5 py-1.5 text-[11px] text-[#BAE6FD]">
                  <div className="font-semibold text-[#7DD3FC]">
                    Link cho điện thoại / iPad cùng Wi-Fi:
                  </div>
                  <div className="mt-0.5 break-all font-mono text-[10.5px] text-[#FDE047]">
                    {lanInviteUrl}
                  </div>
                </div>
              )}

              <div className="rounded-[3px] border border-[#38BDF8]/25 bg-[#07111C] px-3 py-2 text-xs">
                <div className="font-semibold text-[#7DD3FC]">
                  Bạn cùng đảo ({coop.peerCount})
                </div>
                {coop.peerNames.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {coop.peerNames.map((pn, i) => (
                      <span
                        key={`${pn}-${i}`}
                        className="rounded-full border border-[#38BDF8]/40 bg-[#0C2A44] px-2.5 py-0.5 text-[11px] font-semibold text-[#E0F2FE]"
                      >
                        🦖 {pn}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    Đang chờ bố/mẹ hoặc bạn bè nhập mã <strong className="text-[#FDE047]">{coop.roomCode}</strong> vào...
                  </p>
                )}
              </div>

              {coop.peerCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onTeleportToFriend();
                      onClose();
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#34D399]/60 bg-[#065F46] px-3 py-2 text-xs font-bold text-[#ECFDF5] hover:brightness-115"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Dịch chuyển tới chỗ bạn ngay
                  </button>

                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-[#93C5FD]">
                      Gửi biểu cảm vui
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {QUICK_EMOTES.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => onSendEmote(em)}
                          className="rounded-[3px] border border-[#8E6D43]/45 bg-[#1A130F] px-2 py-1.5 text-xs font-medium text-[#FFF3DB] hover:border-[#FDE047]"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={onLeaveRoom}
                className="flex w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#EF4444]/45 bg-[#450A0A]/80 px-3 py-2 text-xs font-semibold text-[#FECACA] hover:bg-[#7F1D1D]/80"
              >
                <LogOut className="h-3.5 w-3.5" />
                Rời phòng Co-op
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
