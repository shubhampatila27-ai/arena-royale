import { io, Socket } from 'socket.io-client';
import {
  AvatarConfig,
  FloatingFeedback,
  GameId,
  LeaderboardEntry,
  ReactionEvent,
  RoomMode,
  RoomState,
} from '@shared/types';

// Default server URL can be baked at APK build time via VITE_SERVER_URL, or overridden in Settings for zero lock-in!
const STORAGE_SERVER_KEY = 'arena_royale_server_url';

export function getConfiguredServerUrl(): string {
  try {
    const override = localStorage.getItem(STORAGE_SERVER_KEY);
    if (override && override.trim()) return override.trim().replace(/\/$/, '');
  } catch {
    // ignore storage errors
  }
  const baked = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim();
  if (baked) return baked.replace(/\/$/, '');
  if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    return window.location.origin;
  }
  return 'http://localhost:8080';
}

export function setConfiguredServerUrl(url: string): void {
  try {
    if (!url.trim()) localStorage.removeItem(STORAGE_SERVER_KEY);
    else localStorage.setItem(STORAGE_SERVER_KEY, url.trim().replace(/\/$/, ''));
  } catch {
    // ignore
  }
}

export function getInviteLink(roomCode: string): string {
  const base = getConfiguredServerUrl();
  return `${base}/play/${roomCode}`;
}

export interface PlayerProfilePayload {
  playerId: string;
  nickname: string;
  avatar: AvatarConfig;
  streak: number;
  coins: number;
}

class ArenaNetClient {
  private socket: Socket | null = null;
  private currentUrl = '';

  public connect(): Socket {
    const url = getConfiguredServerUrl();
    if (this.socket && this.currentUrl === url) {
      if (!this.socket.connected) this.socket.connect();
      return this.socket;
    }
    if (this.socket) {
      this.socket.disconnect();
    }
    this.currentUrl = url;
    this.socket = io(url, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 600,
    });
    return this.socket;
  }

  public getSocket(): Socket {
    return this.connect();
  }

  public createRoom(payload: {
    gameId: GameId;
    mode: RoomMode;
    maxPlayers: number;
    profile: PlayerProfilePayload;
    powerUpsEnabled: boolean;
    ludoRulesMode?: 'royale' | 'classic';
  }): Promise<{ ok: boolean; state?: RoomState; seatIndex?: number; error?: string }> {
    const s = this.connect();
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, error: 'Connection timed out' }), 8000);
      s.emit('room:create', payload, (res: { ok: boolean; state?: RoomState; seatIndex?: number; error?: string }) => {
        clearTimeout(timer);
        resolve(res);
      });
    });
  }

  public joinRoom(
    roomCode: string,
    profile: PlayerProfilePayload
  ): Promise<{ ok: boolean; state?: RoomState; seatIndex?: number; error?: string }> {
    const s = this.connect();
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, error: 'Connection timed out' }), 8000);
      s.emit('room:join', { roomCode, profile }, (res: { ok: boolean; state?: RoomState; seatIndex?: number; error?: string }) => {
        clearTimeout(timer);
        resolve(res);
      });
    });
  }

  public startRoom(roomCode: string): void {
    this.connect().emit('room:start', { roomCode });
  }

  public rematch(roomCode: string): void {
    this.connect().emit('room:rematch', { roomCode });
  }

  public leaveRoom(): void {
    if (this.socket && this.socket.connected) {
      this.socket.emit('room:leave');
    }
  }

  public sendAction(action: Record<string, unknown>): void {
    this.connect().emit('game:action', action);
  }

  public sendReaction(kind: 'emoji' | 'nudge', text: string): void {
    this.connect().emit('reaction:send', { kind, text });
  }

  public async fetchLeaderboard(): Promise<LeaderboardEntry[]> {
    try {
      const res = await fetch(`${getConfiguredServerUrl()}/api/leaderboard`);
      if (!res.ok) return [];
      const data = (await res.json()) as { entries: LeaderboardEntry[] };
      return data.entries ?? [];
    } catch {
      return [];
    }
  }
}

export const arenaNet = new ArenaNetClient();
export type { FloatingFeedback, ReactionEvent };
