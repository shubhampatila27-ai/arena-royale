import { Server, Socket } from 'socket.io';
import {
  AvatarConfig,
  CarromState,
  DEFAULT_AVATARS,
  FloatingFeedback,
  GameId,
  LeaderboardEntry,
  LudoState,
  PlayerSeat,
  PRESET_NUDGES,
  QUICK_EMOJIS,
  ReactionEvent,
  RoomMode,
  RoomState,
  SEAT_PALETTE,
  SnakesState,
  TicTacToeState,
} from '../shared/types.js';
import {
  chooseLudoBotToken,
  createInitialLudoState,
  moveLudoToken,
  rollLudoDice,
} from '../shared/engines/ludoEngine.js';
import { createInitialSnakesState, rollAndMoveSnakes } from '../shared/engines/snakesEngine.js';
import {
  chooseCarromBotShot,
  createInitialCarromState,
  simulateFullCarromShot,
} from '../shared/engines/carromPhysics.js';
import {
  chooseTicTacToeBotCell,
  createInitialTicTacToeState,
  placeTicTacToeMove,
  startNextTicTacToeRound,
} from '../shared/engines/tttEngine.js';

const BOT_PROFILES = [
  { nickname: 'RAJ (PRO)', avatar: DEFAULT_AVATARS[2], streak: 3 },
  { nickname: 'SOPHIA', avatar: DEFAULT_AVATARS[1], streak: 4 },
  { nickname: 'ELENA', avatar: DEFAULT_AVATARS[3], streak: 2 },
  { nickname: 'MARCUS', avatar: DEFAULT_AVATARS[4], streak: 5 },
  { nickname: 'YUKI', avatar: DEFAULT_AVATARS[5], streak: 3 },
];

const POT_BY_GAME: Record<GameId, number> = {
  ludo: 5000000,
  snakes: 3500000,
  carrom: 4500000,
  tictactoe: 1500000,
};

const TURN_MS_BY_GAME: Record<GameId, number> = {
  ludo: 15000,
  snakes: 15000,
  carrom: 22000,
  tictactoe: 12000,
};

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export interface JoinProfile {
  playerId: string;
  nickname: string;
  avatar: AvatarConfig;
  streak?: number;
  coins?: number;
}

interface InternalRoom {
  state: RoomState;
  socketsByPlayerId: Map<string, string>; // playerId -> socketId
  reactionCooldowns: Map<string, number>;
  turnTimer?: NodeJS.Timeout;
  botTimer?: NodeJS.Timeout;
  roundTimer?: NodeJS.Timeout;
}

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();
  private socketToRoom = new Map<string, { roomCode: string; playerId: string }>();
  private leaderboard: LeaderboardEntry[] = [
    { rank: 1, nickname: 'ALEX (CHAMP)', countryCode: 'IN', avatar: DEFAULT_AVATARS[0], coins: 5420000, streak: 7, wins: 48 },
    { rank: 2, nickname: 'RAJ (PRO)', countryCode: 'IN', avatar: DEFAULT_AVATARS[2], coins: 4890000, streak: 5, wins: 41 },
    { rank: 3, nickname: 'SOPHIA', countryCode: 'BR', avatar: DEFAULT_AVATARS[1], coins: 4210000, streak: 4, wins: 36 },
    { rank: 4, nickname: 'ELENA', countryCode: 'GB', avatar: DEFAULT_AVATARS[3], coins: 3875000, streak: 3, wins: 31 },
    { rank: 5, nickname: 'MARCUS', countryCode: 'US', avatar: DEFAULT_AVATARS[4], coins: 3450000, streak: 4, wins: 27 },
    { rank: 6, nickname: 'YUKI', countryCode: 'JP', avatar: DEFAULT_AVATARS[5], coins: 3120000, streak: 2, wins: 24 },
  ];

  constructor(private io: Server) {}

  public getLeaderboard(): LeaderboardEntry[] {
    return this.leaderboard;
  }

  public getRoomSummary(roomCode: string) {
    const internal = this.rooms.get(roomCode.toUpperCase());
    if (!internal) return null;
    const { state } = internal;
    return {
      roomCode: state.roomCode,
      gameId: state.gameId,
      mode: state.mode,
      status: state.status,
      maxPlayers: state.maxPlayers,
      playerCount: state.players.length,
      potGold: state.potGold,
    };
  }

  public createRoom(
    socket: Socket,
    opts: {
      gameId: GameId;
      mode: RoomMode;
      maxPlayers: number;
      profile: JoinProfile;
      powerUpsEnabled?: boolean;
      ludoRulesMode?: 'royale' | 'classic';
    }
  ): RoomState {
    this.leaveCurrentRoom(socket);

    let roomCode = generateRoomCode();
    while (this.rooms.has(roomCode)) {
      roomCode = generateRoomCode();
    }

    const clampedMax =
      opts.gameId === 'tictactoe'
        ? 2
        : opts.gameId === 'carrom'
        ? opts.maxPlayers >= 4
          ? 4
          : 2
        : Math.max(2, Math.min(6, opts.maxPlayers));

    const hostSeat: PlayerSeat = {
      seatIndex: 0,
      playerId: opts.profile.playerId,
      nickname: opts.profile.nickname.slice(0, 16) || 'YOU (ALEX)',
      avatar: opts.profile.avatar,
      mood: 'active',
      isBot: false,
      connected: true,
      streak: opts.profile.streak ?? 4,
      coins: opts.profile.coins ?? 25000,
      score: 0,
      color: SEAT_PALETTE[0].hex,
      colorName: SEAT_PALETTE[0].name,
    };

    const players: PlayerSeat[] = [hostSeat];

    // If vs_bots, quick_2p, or pass_and_play, immediately populate seats
    if (opts.mode === 'vs_bots' || opts.mode === 'quick_2p') {
      for (let i = 1; i < clampedMax; i++) {
        const bp = BOT_PROFILES[(i - 1) % BOT_PROFILES.length];
        players.push({
          seatIndex: i,
          playerId: `bot_${roomCode}_${i}`,
          nickname: bp.nickname,
          avatar: bp.avatar,
          mood: 'idle',
          isBot: true,
          connected: true,
          streak: bp.streak,
          coins: 15000 + i * 2500,
          score: 0,
          color: SEAT_PALETTE[i].hex,
          colorName: SEAT_PALETTE[i].name,
        });
      }
    } else if (opts.mode === 'pass_and_play') {
      for (let i = 1; i < clampedMax; i++) {
        const bp = BOT_PROFILES[(i - 1) % BOT_PROFILES.length];
        players.push({
          seatIndex: i,
          playerId: `local_${roomCode}_${i}`,
          nickname: `PLAYER ${i + 1}`,
          avatar: bp.avatar,
          mood: 'idle',
          isBot: false,
          connected: true,
          streak: 1,
          coins: 15000,
          score: 0,
          color: SEAT_PALETTE[i].hex,
          colorName: SEAT_PALETTE[i].name,
        });
      }
    }

    const status = opts.mode === 'private_link' ? 'lobby' : 'playing';
    const turnDurationMs = TURN_MS_BY_GAME[opts.gameId];
    const gameState = this.createGameState(opts.gameId, players, opts.ludoRulesMode ?? 'royale');

    const roomState: RoomState = {
      roomCode,
      gameId: opts.gameId,
      mode: opts.mode,
      maxPlayers: clampedMax,
      potGold: POT_BY_GAME[opts.gameId],
      status,
      players,
      activeSeat: 0,
      turnEndsAt: Date.now() + turnDurationMs,
      turnDurationMs,
      powerUpsEnabled: opts.powerUpsEnabled ?? true,
      gameState,
      winnerSeat: null,
      updatedAt: Date.now(),
    };

    const internal: InternalRoom = {
      state: roomState,
      socketsByPlayerId: new Map([[opts.profile.playerId, socket.id]]),
      reactionCooldowns: new Map(),
    };

    this.rooms.set(roomCode, internal);
    this.socketToRoom.set(socket.id, { roomCode, playerId: opts.profile.playerId });
    socket.join(roomCode);

    if (status === 'playing') {
      this.scheduleTurnAndBot(internal);
    }

    this.broadcastRoom(internal);
    return roomState;
  }

  public joinRoom(
    socket: Socket,
    roomCodeRaw: string,
    profile: JoinProfile
  ): { ok: true; state: RoomState; seatIndex: number } | { ok: false; error: string } {
    const roomCode = roomCodeRaw.trim().toUpperCase();
    const internal = this.rooms.get(roomCode);
    if (!internal) {
      return { ok: false, error: 'Room not found. Check the 6-character code or start a new match!' };
    }

    this.leaveCurrentRoom(socket);

    const { state } = internal;
    // Check if player is reconnecting
    const existing = state.players.find((p) => p.playerId === profile.playerId);
    if (existing) {
      existing.connected = true;
      existing.isBot = false;
      existing.nickname = profile.nickname.slice(0, 16) || existing.nickname;
      existing.avatar = profile.avatar;
      internal.socketsByPlayerId.set(profile.playerId, socket.id);
      this.socketToRoom.set(socket.id, { roomCode, playerId: profile.playerId });
      socket.join(roomCode);
      this.broadcastRoom(internal);
      return { ok: true, state, seatIndex: existing.seatIndex };
    }

    // Can join an open seat in lobby OR take over a bot seat in an active private match
    if (state.status === 'lobby' && state.players.length < state.maxPlayers) {
      const seatIndex = state.players.length;
      state.players.push({
        seatIndex,
        playerId: profile.playerId,
        nickname: profile.nickname.slice(0, 16) || `PLAYER ${seatIndex + 1}`,
        avatar: profile.avatar,
        mood: 'idle',
        isBot: false,
        connected: true,
        streak: profile.streak ?? 2,
        coins: profile.coins ?? 20000,
        score: 0,
        color: SEAT_PALETTE[seatIndex].hex,
        colorName: SEAT_PALETTE[seatIndex].name,
      });
      internal.socketsByPlayerId.set(profile.playerId, socket.id);
      this.socketToRoom.set(socket.id, { roomCode, playerId: profile.playerId });
      socket.join(roomCode);

      // Rebuild initial game state with updated player count
      state.gameState = this.createGameState(
        state.gameId,
        state.players,
        state.gameState.kind === 'ludo' ? state.gameState.rulesMode : 'royale'
      );

      if (state.players.length >= state.maxPlayers) {
        this.startRoom(roomCode);
      } else {
        this.broadcastRoom(internal);
      }
      return { ok: true, state, seatIndex };
    }

    // Take over a bot seat if room is playing
    const botSeat = state.players.find((p) => p.isBot);
    if (botSeat && state.status === 'playing') {
      botSeat.playerId = profile.playerId;
      botSeat.nickname = profile.nickname.slice(0, 16) || `PLAYER ${botSeat.seatIndex + 1}`;
      botSeat.avatar = profile.avatar;
      botSeat.isBot = false;
      botSeat.connected = true;
      internal.socketsByPlayerId.set(profile.playerId, socket.id);
      this.socketToRoom.set(socket.id, { roomCode, playerId: profile.playerId });
      socket.join(roomCode);
      this.broadcastRoom(internal);
      return { ok: true, state, seatIndex: botSeat.seatIndex };
    }

    return { ok: false, error: 'Room is already full!' };
  }

  public startRoom(roomCode: string): void {
    const internal = this.rooms.get(roomCode.toUpperCase());
    if (!internal) return;
    const { state } = internal;
    if (state.status !== 'lobby') return;

    // Fill any empty seats with AI bots up to maxPlayers (or min 2)
    const targetCount = Math.max(2, state.maxPlayers);
    for (let i = state.players.length; i < targetCount; i++) {
      const bp = BOT_PROFILES[(i - 1) % BOT_PROFILES.length];
      state.players.push({
        seatIndex: i,
        playerId: `bot_${roomCode}_${i}`,
        nickname: bp.nickname,
        avatar: bp.avatar,
        mood: 'idle',
        isBot: true,
        connected: true,
        streak: bp.streak,
        coins: 15000 + i * 2500,
        score: 0,
        color: SEAT_PALETTE[i].hex,
        colorName: SEAT_PALETTE[i].name,
      });
    }

    state.status = 'playing';
    state.activeSeat = 0;
    state.winnerSeat = null;
    state.gameState = this.createGameState(
      state.gameId,
      state.players,
      state.gameState.kind === 'ludo' ? state.gameState.rulesMode : 'royale'
    );
    state.turnEndsAt = Date.now() + state.turnDurationMs;
    this.updatePlayerMoods(state);
    this.scheduleTurnAndBot(internal);
    this.broadcastRoom(internal);
  }

  public rematchRoom(roomCode: string): void {
    const internal = this.rooms.get(roomCode.toUpperCase());
    if (!internal) return;
    const { state } = internal;
    state.status = 'playing';
    state.activeSeat = 0;
    state.winnerSeat = null;
    for (const p of state.players) {
      p.score = 0;
      p.mood = p.seatIndex === 0 ? 'active' : 'idle';
    }
    state.gameState = this.createGameState(
      state.gameId,
      state.players,
      state.gameState.kind === 'ludo' ? state.gameState.rulesMode : 'royale'
    );
    state.turnEndsAt = Date.now() + state.turnDurationMs;
    this.scheduleTurnAndBot(internal);
    this.broadcastRoom(internal);
  }

  public handleReaction(socket: Socket, payload: { kind: 'emoji' | 'nudge'; text: string }): void {
    const membership = this.socketToRoom.get(socket.id);
    if (!membership) return;
    const internal = this.rooms.get(membership.roomCode);
    if (!internal) return;

    const { state } = internal;
    // Strictly enforce Quick Reactions & Preset Nudges only (NO free-text chat!)
    if (payload.kind === 'emoji') {
      if (!(QUICK_EMOJIS as readonly string[]).includes(payload.text)) return;
    } else if (payload.kind === 'nudge') {
      if (!PRESET_NUDGES[state.gameId].includes(payload.text)) return;
    } else {
      return;
    }

    const now = Date.now();
    const last = internal.reactionCooldowns.get(membership.playerId) ?? 0;
    if (now - last < 1800) return; // Anti-spam cooldown
    internal.reactionCooldowns.set(membership.playerId, now);

    const senderSeat =
      state.mode === 'pass_and_play'
        ? state.activeSeat
        : state.players.find((p) => p.playerId === membership.playerId)?.seatIndex ?? 0;

    const event: ReactionEvent = {
      id: `rx_${now}_${Math.random().toString(36).slice(2, 6)}`,
      senderSeat,
      senderId: membership.playerId,
      kind: payload.kind,
      text: payload.text,
      createdAt: now,
      expiresAt: now + 2500,
    };

    this.io.to(state.roomCode).emit('reaction:event', event);
  }

  public handleGameAction(socket: Socket, action: Record<string, unknown>): void {
    const membership = this.socketToRoom.get(socket.id);
    if (!membership) return;
    const internal = this.rooms.get(membership.roomCode);
    if (!internal) return;

    const { state } = internal;
    if (state.status !== 'playing') return;

    const activePlayer = state.players[state.activeSeat];
    if (!activePlayer) return;

    // Validate caller owns the active seat (or mode is pass_and_play)
    if (state.mode !== 'pass_and_play' && activePlayer.playerId !== membership.playerId) {
      return;
    }

    this.executeAction(internal, state.activeSeat, action);
  }

  public leaveRoom(socket: Socket): void {
    this.leaveCurrentRoom(socket, false);
  }

  public handleDisconnect(socket: Socket): void {
    this.leaveCurrentRoom(socket, true);
  }

  private leaveCurrentRoom(socket: Socket, convertToBotIfPlaying = false): void {
    const membership = this.socketToRoom.get(socket.id);
    if (!membership) return;
    this.socketToRoom.delete(socket.id);
    socket.leave(membership.roomCode);

    const internal = this.rooms.get(membership.roomCode);
    if (!internal) return;

    const seat = internal.state.players.find((p) => p.playerId === membership.playerId);
    if (seat) {
      seat.connected = false;
      if (convertToBotIfPlaying && internal.state.status === 'playing' && internal.state.mode !== 'pass_and_play') {
        seat.isBot = true;
      }
    }
    internal.socketsByPlayerId.delete(membership.playerId);

    const anyHumanConnected = internal.socketsByPlayerId.size > 0;
    if (!anyHumanConnected) {
      // Stop timers immediately so leaving a solo/local room never fires ghost turns
      this.clearTimers(internal);
      setTimeout(() => {
        const current = this.rooms.get(membership.roomCode);
        if (current && current.socketsByPlayerId.size === 0) {
          this.clearTimers(current);
          this.rooms.delete(membership.roomCode);
        }
      }, 60000);
    } else {
      if (seat && seat.isBot && internal.state.activeSeat === seat.seatIndex) {
        this.scheduleTurnAndBot(internal);
      }
      this.broadcastRoom(internal);
    }
  }

  private executeAction(internal: InternalRoom, seatIndex: number, action: Record<string, unknown>): void {
    const { state } = internal;
    const type = String(action.type ?? '');

    if (state.gameState.kind === 'ludo') {
      this.handleLudoAction(internal, state.gameState, seatIndex, type, action);
    } else if (state.gameState.kind === 'snakes') {
      this.handleSnakesAction(internal, state.gameState, seatIndex, type, action);
    } else if (state.gameState.kind === 'carrom') {
      this.handleCarromAction(internal, state.gameState, seatIndex, type, action);
    } else if (state.gameState.kind === 'tictactoe') {
      this.handleTttAction(internal, state.gameState, seatIndex, type, action);
    }
  }

  private handleLudoAction(
    internal: InternalRoom,
    gs: LudoState,
    seatIndex: number,
    type: string,
    action: Record<string, unknown>
  ): void {
    const { state } = internal;

    if (type === 'powerup' && state.powerUpsEnabled) {
      const key = String(action.key ?? '') as 'lucky_dice' | 'shield' | 'speed_x2';
      const charges = gs.powerUpCharges[seatIndex];
      if (charges && charges[key] > 0 && gs.activePowerUp !== key) {
        charges[key] -= 1;
        gs.activePowerUp = key;
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: `${key.replace('_', ' ').toUpperCase()} ARMED!`,
          variant: key === 'shield' ? 'shield' : 'boost',
        });
        this.broadcastRoom(internal);
      }
      return;
    }

    if (type === 'roll' && gs.phase === 'roll') {
      const res = rollLudoDice(gs, seatIndex);
      this.io.to(state.roomCode).emit('game:fx', { kind: 'ludo_roll', seatIndex, dice: res.dice });

      if (res.forfeited || res.validTokenIds.length === 0) {
        this.advanceTurn(internal, false);
      } else if (res.validTokenIds.length === 1 && state.players[seatIndex].isBot) {
        this.broadcastRoom(internal);
        this.scheduleTurnAndBot(internal);
      } else {
        state.turnEndsAt = Date.now() + state.turnDurationMs;
        this.broadcastRoom(internal);
        this.scheduleTurnAndBot(internal);
      }
      return;
    }

    if (type === 'move' && gs.phase === 'select_token') {
      const tokenId = Number(action.tokenId);
      const outcome = moveLudoToken(gs, seatIndex, tokenId, state.players.length);
      if (!outcome.moved) return;

      const player = state.players[seatIndex];
      player.coins += outcome.coinsEarned;
      player.score = gs.tokens.filter((t) => t.seatIndex === seatIndex && t.state === 'home').length;

      if (outcome.knockoutSeat !== null) {
        state.players[outcome.knockoutSeat].mood = 'shocked';
        player.mood = 'cheer';
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: '+2,500 COINS!',
          subtext: 'KNOCKOUT! 💥',
          variant: 'knockout',
        });
      } else if (outcome.reachedHome) {
        player.mood = 'cheer';
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: '+2,500 COINS!',
          subtext: 'HOME PYRAMID! 🏆',
          variant: 'coins',
        });
      }

      if (outcome.wonGame) {
        this.finishMatch(internal, seatIndex);
      } else {
        this.advanceTurn(internal, outcome.extraTurn);
      }
    }
  }

  private handleSnakesAction(
    internal: InternalRoom,
    gs: SnakesState,
    seatIndex: number,
    type: string,
    action: Record<string, unknown>
  ): void {
    const { state } = internal;

    if (type === 'powerup' && state.powerUpsEnabled) {
      const key = String(action.key ?? '') as 'lucky_roll' | 'shield' | 'speed_x2';
      const charges = gs.powerUpCharges[seatIndex];
      if (charges && charges[key] > 0 && gs.activePowerUp !== key) {
        charges[key] -= 1;
        gs.activePowerUp = key;
        if (key === 'shield') gs.shieldedSeats[seatIndex] = true;
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: `${key.replace('_', ' ').toUpperCase()} ACTIVE!`,
          variant: key === 'shield' ? 'shield' : 'boost',
        });
        this.broadcastRoom(internal);
      }
      return;
    }

    if (type === 'roll' && gs.phase === 'roll') {
      const outcome = rollAndMoveSnakes(gs, seatIndex);
      const player = state.players[seatIndex];
      player.coins += outcome.coinsEarned;
      player.score = outcome.finalTile;

      this.io.to(state.roomCode).emit('game:fx', {
        kind: 'snakes_move',
        seatIndex,
        ...outcome,
      });

      if (outcome.eventType === 'ladder') {
        player.mood = 'cheer';
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: '+2,500 COINS!',
          subtext: 'LADDER CLIMB! 🚀',
          variant: 'boost',
        });
      } else if (outcome.eventType === 'snake') {
        player.mood = 'shocked';
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: 'SNAKE BITE!',
          subtext: `SLIDE TO ${outcome.finalTile}`,
          variant: 'knockout',
        });
      } else if (outcome.eventType === 'shield_block') {
        player.mood = 'cheer';
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: 'SHIELD SAVED!',
          subtext: '+1,000 COINS 🛡️',
          variant: 'shield',
        });
      }

      if (outcome.eventType === 'win') {
        this.finishMatch(internal, seatIndex);
      } else {
        this.advanceTurn(internal, outcome.extraTurn);
      }
    }
  }

  private handleCarromAction(
    internal: InternalRoom,
    gs: CarromState,
    seatIndex: number,
    type: string,
    action: Record<string, unknown>
  ): void {
    const { state } = internal;

    if (type === 'powerup' && state.powerUpsEnabled) {
      const key = String(action.key ?? '') as 'precision_aim' | 'striker_skin' | 'shot_boost';
      if (key === 'striker_skin') {
        const order: ('emerald' | 'solar' | 'cyber')[] = ['emerald', 'solar', 'cyber'];
        const cur = gs.strikerSkins[seatIndex] ?? 'emerald';
        gs.strikerSkins[seatIndex] = order[(order.indexOf(cur) + 1) % order.length];
        this.broadcastRoom(internal);
        return;
      }
      const charges = gs.powerUpCharges[seatIndex];
      if (charges && charges[key] > 0 && gs.activePowerUp !== key) {
        charges[key] -= 1;
        gs.activePowerUp = key;
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: `${key.replace('_', ' ').toUpperCase()} READY!`,
          variant: 'boost',
        });
        this.broadcastRoom(internal);
      }
      return;
    }

    if (type === 'aim_update' && gs.phase === 'aim') {
      const sx = Number(action.strikerX);
      const ang = Number(action.aimAngle);
      const pwr = Number(action.power);
      if (Number.isFinite(sx)) gs.strikerX = Math.max(-0.58, Math.min(0.58, sx));
      if (Number.isFinite(ang)) gs.aimAngle = ang;
      if (Number.isFinite(pwr)) gs.power = Math.max(0.15, Math.min(1, pwr));
      const striker = gs.pieces.find((p) => p.kind === 'striker');
      if (striker) striker.x = gs.strikerX;
      // Broadcast lightweight aim delta without resetting timers
      this.io.to(state.roomCode).emit('carrom:aim', {
        seatIndex,
        strikerX: gs.strikerX,
        aimAngle: gs.aimAngle,
        power: gs.power,
      });
      return;
    }

    if (type === 'strike' && gs.phase === 'aim') {
      const sx = Number.isFinite(Number(action.strikerX)) ? Number(action.strikerX) : gs.strikerX;
      const ang = Number.isFinite(Number(action.aimAngle)) ? Number(action.aimAngle) : gs.aimAngle;
      const pwr = Number.isFinite(Number(action.power)) ? Number(action.power) : gs.power;
      const shotBoost = gs.activePowerUp === 'shot_boost';

      // Snapshot pre-shot pieces so clients animate the exact same deterministic shot live!
      const preShotPieces = gs.pieces.map((p) => ({ ...p }));

      const res = simulateFullCarromShot(gs, seatIndex, sx, ang, pwr, state.players.length);

      // Update player scores & coins
      for (const p of state.players) {
        p.score = gs.scores[p.seatIndex] ?? 0;
      }
      state.players[seatIndex].coins += res.coinsEarned;

      this.io.to(state.roomCode).emit('game:fx', {
        kind: 'carrom_shot',
        seatIndex,
        strikerX: sx,
        aimAngle: ang,
        power: pwr,
        shotBoost,
        preShotPieces,
        banner: res.banner,
        pointsEarned: res.pointsEarned,
        foul: res.foul,
      });

      if (res.pointsEarned > 0 && !res.foul) {
        state.players[seatIndex].mood = 'cheer';
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: `+${res.pointsEarned.toLocaleString()} PTS!`,
          subtext: 'NICE SHOT! 💥',
          variant: 'pts',
        });
      } else if (res.foul) {
        state.players[seatIndex].mood = 'shocked';
      }

      if (res.wonGame && res.winnerSeat !== null) {
        this.finishMatch(internal, res.winnerSeat);
      } else {
        this.advanceTurn(internal, res.extraTurn);
      }
    }
  }

  private handleTttAction(
    internal: InternalRoom,
    gs: TicTacToeState,
    seatIndex: number,
    type: string,
    action: Record<string, unknown>
  ): void {
    const { state } = internal;

    if (type === 'powerup' && state.powerUpsEnabled) {
      const key = String(action.key ?? '') as 'extra_turn' | 'freeze_move' | 'double_score';
      const charges = gs.powerUpCharges[seatIndex];
      if (charges && charges[key] > 0 && gs.activePowerUp !== key) {
        charges[key] -= 1;
        gs.activePowerUp = key;
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: `${key.replace('_', ' ').toUpperCase()} ARMED!`,
          variant: key === 'freeze_move' ? 'shield' : 'boost',
        });
        this.broadcastRoom(internal);
      }
      return;
    }

    if (type === 'select' && gs.phase === 'playing') {
      const cell = Number(action.cell);
      if (cell >= 0 && cell <= 8 && gs.board[cell] === null && !gs.frozenCells.includes(cell)) {
        gs.selectedCell = cell;
        this.broadcastRoom(internal);
      }
      return;
    }

    if (type === 'confirm' && gs.phase === 'playing') {
      const cell = Number.isFinite(Number(action.cell)) ? Number(action.cell) : gs.selectedCell;
      if (cell === null || cell === undefined) return;
      const outcome = placeTicTacToeMove(gs, seatIndex, cell);
      if (!outcome.placed) return;

      state.players[0].score = gs.roundScores[0];
      state.players[1].score = gs.roundScores[1];
      state.players[seatIndex].coins += outcome.coinsEarned;

      this.io.to(state.roomCode).emit('game:fx', {
        kind: 'ttt_place',
        seatIndex,
        cell,
        outcome,
      });

      if (outcome.roundWinner !== null) {
        state.players[outcome.roundWinner].mood = 'cheer';
        state.players[outcome.roundWinner === 0 ? 1 : 0].mood = 'shocked';
        this.emitFeedback(state.roomCode, {
          id: `fb_${Date.now()}`,
          text: outcome.matchWinner !== null ? '+5,000 COINS!' : '+2,500 COINS!',
          subtext: outcome.matchWinner !== null ? 'MATCH POINT! ✨' : '3-IN-A-ROW! 🔥',
          variant: 'winner',
        });
      }

      if (outcome.matchWinner !== null) {
        this.finishMatch(internal, outcome.matchWinner);
      } else if (outcome.roundWinner !== null || outcome.isDraw) {
        this.clearTimers(internal);
        this.broadcastRoom(internal);
        internal.roundTimer = setTimeout(() => {
          startNextTicTacToeRound(gs);
          state.activeSeat = (gs.roundNumber - 1) % 2;
          state.turnEndsAt = Date.now() + state.turnDurationMs;
          this.updatePlayerMoods(state);
          this.scheduleTurnAndBot(internal);
          this.broadcastRoom(internal);
        }, 2200);
      } else {
        this.advanceTurn(internal, outcome.extraTurn);
      }
    }
  }

  private advanceTurn(internal: InternalRoom, extraTurn: boolean): void {
    const { state } = internal;
    if (!extraTurn) {
      state.activeSeat = (state.activeSeat + 1) % state.players.length;
    }
    state.turnEndsAt = Date.now() + state.turnDurationMs;
    this.updatePlayerMoods(state);
    this.scheduleTurnAndBot(internal);
    this.broadcastRoom(internal);
  }

  private finishMatch(internal: InternalRoom, winnerSeat: number): void {
    this.clearTimers(internal);
    const { state } = internal;
    state.status = 'finished';
    state.winnerSeat = winnerSeat;

    const winner = state.players[winnerSeat];
    if (winner) {
      winner.streak += 1;
      winner.coins += 5000;
      winner.mood = 'cheer';
      this.recordLeaderboardWin(winner);
    }
    for (const p of state.players) {
      if (p.seatIndex !== winnerSeat) {
        p.mood = 'shocked';
      }
    }

    this.emitFeedback(state.roomCode, {
      id: `fb_win_${Date.now()}`,
      text: '+5,000 COINS!',
      subtext: `${winner?.nickname ?? 'CHAMPION'} WINS! 🏆`,
      variant: 'winner',
    });

    this.broadcastRoom(internal);
  }

  private recordLeaderboardWin(winner: PlayerSeat): void {
    const existing = this.leaderboard.find((e) => e.nickname === winner.nickname);
    if (existing) {
      existing.coins += 50000;
      existing.streak = Math.max(existing.streak, winner.streak);
      existing.wins += 1;
    } else {
      this.leaderboard.push({
        rank: this.leaderboard.length + 1,
        nickname: winner.nickname,
        countryCode: winner.avatar.countryCode,
        avatar: winner.avatar,
        coins: 1500000 + winner.coins,
        streak: winner.streak,
        wins: 1,
      });
    }
    this.leaderboard.sort((a, b) => b.coins - a.coins);
    this.leaderboard = this.leaderboard.slice(0, 15).map((e, i) => ({ ...e, rank: i + 1 }));
  }

  private updatePlayerMoods(state: RoomState): void {
    for (const p of state.players) {
      if (p.seatIndex === state.activeSeat) {
        p.mood = p.streak >= 3 ? 'streak' : 'active';
      } else {
        p.mood = 'idle';
      }
    }
  }

  private scheduleTurnAndBot(internal: InternalRoom): void {
    this.clearTimers(internal);
    const { state } = internal;
    if (state.status !== 'playing') return;

    const activePlayer = state.players[state.activeSeat];
    if (!activePlayer) return;

    // Auto-play turn on timeout so matches never stall
    internal.turnTimer = setTimeout(() => {
      if (state.status !== 'playing') return;
      this.runAutoMove(internal, state.activeSeat);
    }, state.turnDurationMs + 250);

    // If active player is an AI Bot, trigger swift natural move
    if (activePlayer.isBot) {
      const delay = state.gameId === 'carrom' ? 1400 : 850;
      internal.botTimer = setTimeout(() => {
        if (state.status !== 'playing') return;
        this.runAutoMove(internal, state.activeSeat);
      }, delay);
    }
  }

  private runAutoMove(internal: InternalRoom, seatIndex: number): void {
    const { state } = internal;
    const gs = state.gameState;

    if (gs.kind === 'ludo') {
      if (gs.phase === 'roll') {
        this.executeAction(internal, seatIndex, { type: 'roll' });
      } else if (gs.phase === 'select_token') {
        const bestToken = chooseLudoBotToken(gs, seatIndex, state.players.length);
        this.executeAction(internal, seatIndex, { type: 'move', tokenId: bestToken });
      }
    } else if (gs.kind === 'snakes') {
      this.executeAction(internal, seatIndex, { type: 'roll' });
    } else if (gs.kind === 'carrom') {
      const shot = chooseCarromBotShot(gs, seatIndex, state.players.length);
      this.executeAction(internal, seatIndex, { type: 'strike', ...shot });
    } else if (gs.kind === 'tictactoe') {
      const cell = chooseTicTacToeBotCell(gs, seatIndex);
      this.executeAction(internal, seatIndex, { type: 'confirm', cell });
    }
  }

  private clearTimers(internal: InternalRoom): void {
    if (internal.turnTimer) clearTimeout(internal.turnTimer);
    if (internal.botTimer) clearTimeout(internal.botTimer);
    if (internal.roundTimer) clearTimeout(internal.roundTimer);
    internal.turnTimer = undefined;
    internal.botTimer = undefined;
    internal.roundTimer = undefined;
  }

  private createGameState(gameId: GameId, players: PlayerSeat[], ludoRulesMode: 'royale' | 'classic') {
    switch (gameId) {
      case 'ludo':
        return createInitialLudoState(players, ludoRulesMode);
      case 'snakes':
        return createInitialSnakesState(players);
      case 'carrom':
        return createInitialCarromState(players);
      case 'tictactoe':
        return createInitialTicTacToeState();
    }
  }

  private emitFeedback(roomCode: string, fb: FloatingFeedback): void {
    this.io.to(roomCode).emit('arena:feedback', fb);
  }

  private broadcastRoom(internal: InternalRoom): void {
    internal.state.updatedAt = Date.now();
    this.io.to(internal.state.roomCode).emit('room:state', internal.state);
  }
}
