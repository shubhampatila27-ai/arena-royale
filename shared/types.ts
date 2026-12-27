export type GameId = 'ludo' | 'snakes' | 'carrom' | 'tictactoe';
export type RoomMode = 'private_link' | 'quick_2p' | 'pass_and_play' | 'vs_bots';

export interface AvatarConfig {
  skinTone: number;       // 0..5
  hairStyle: number;      // 0..7
  hairColor: string;
  facialHair: number;     // 0..4 (0=none, 1=stubble, 2=beard, 3=mustache, 4=goatee)
  accessory: number;      // 0..5 (0=none, 1=shades, 2=headband, 3=crown, 4=headphones, 5=glasses)
  outfitColor: string;
  countryCode: string;    // 'IN' | 'BR' | 'GB' | 'US' | 'JP' | 'AU' | 'DE' | 'FR'
  genderStyle: 'masculine' | 'feminine';
}

export type AvatarMood = 'idle' | 'active' | 'streak' | 'cheer' | 'shocked';

export interface PlayerSeat {
  seatIndex: number;
  playerId: string;
  nickname: string;
  avatar: AvatarConfig;
  mood: AvatarMood;
  isBot: boolean;
  connected: boolean;
  streak: number;
  coins: number;
  score: number;
  color: string;
  colorName: string;
}

export interface ReactionEvent {
  id: string;
  senderSeat: number;
  senderId: string;
  kind: 'emoji' | 'nudge';
  text: string;
  createdAt: number;
  expiresAt: number;
}

export interface FloatingFeedback {
  id: string;
  text: string;
  subtext?: string;
  variant: 'coins' | 'pts' | 'knockout' | 'boost' | 'winner' | 'shield';
  x?: number; // 0..100%
  y?: number; // 0..100%
}

export interface DailyMission {
  id: string;
  title: string;
  progress: number;
  target: number;
  rewardCoins: number;
  claimed: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  nickname: string;
  countryCode: string;
  avatar: AvatarConfig;
  coins: number;
  streak: number;
  wins: number;
}

// --- LUDO ROYALE (2 to 6 Players) ---
export interface LudoToken {
  id: number;            // 0..3
  seatIndex: number;
  state: 'yard' | 'track' | 'home_col' | 'home';
  trackPos: number;      // 0..(ringLen-1) relative to global track
  stepsMoved: number;    // 0..(ringLen + homeLen)
  shielded: boolean;
}

export interface LudoState {
  kind: 'ludo';
  armCount: 4 | 5 | 6;
  ringLength: number;    // armCount * 13 (52 for 4-arm, 65 for 5-arm, 78 for 6-arm)
  homeColumnLength: number; // 5
  tokens: LudoToken[];
  diceValue: number | null;
  phase: 'roll' | 'select_token' | 'animating' | 'finished';
  validTokenIds: number[];
  consecutiveSixes: number;
  extraTurnBanner: string | null;
  lastKnockout: { attackerSeat: number; victimSeat: number; trackPos: number; ts: number } | null;
  activePowerUp: 'lucky_dice' | 'shield' | 'speed_x2' | null;
  powerUpCharges: Record<number, { lucky_dice: number; shield: number; speed_x2: number }>;
  rulesMode: 'royale' | 'classic';
}

// --- SNAKES & LADDERS: WORLD TOUR (2 to 6 Players) ---
export interface SnakeDef {
  id: string;
  from: number;
  to: number;
  color: 'emerald' | 'ruby' | 'gold' | 'violet';
}

export interface LadderDef {
  id: string;
  from: number;
  to: number;
}

export interface SnakesState {
  kind: 'snakes';
  positions: Record<number, number>; // seatIndex -> tile (1..100, 0 = start)
  shieldedSeats: Record<number, boolean>;
  diceValues: [number, number] | null;
  totalRoll: number | null;
  phase: 'roll' | 'moving' | 'finished';
  snakes: SnakeDef[];
  ladders: LadderDef[];
  shieldTiles: number[];
  extraTurnBanner: string | null;
  lastEvent: { type: 'ladder' | 'snake' | 'shield' | 'boost' | 'win'; seat: number; from: number; to: number; ts: number } | null;
  activePowerUp: 'lucky_roll' | 'shield' | 'speed_x2' | null;
  powerUpCharges: Record<number, { lucky_roll: number; shield: number; speed_x2: number }>;
}

// --- CARROM STAR (2P & 2v2 / 4P) ---
export interface CarromPiece {
  id: string;
  kind: 'white' | 'black' | 'queen' | 'striker';
  x: number; // normalized board coords -1..1
  y: number;
  vx: number;
  vy: number;
  radius: number;
  pocketed: boolean;
}

export interface CarromState {
  kind: 'carrom';
  pieces: CarromPiece[];
  phase: 'aim' | 'simulating' | 'finished';
  strikerX: number;      // -0.58..0.58 along active baseline
  aimAngle: number;      // radians
  power: number;         // 0.15..1.0
  scores: Record<number, number>; // white count or team score (target 9 or Queen+points)
  seatColor: Record<number, 'white' | 'black'>;
  queenState: 'on_board' | 'pending_cover' | 'covered';
  queenHolderSeat: number | null;
  lastShotSummary: { pocketed: string[]; points: number; foul: boolean; ts: number } | null;
  activePowerUp: 'precision_aim' | 'striker_skin' | 'shot_boost' | null;
  strikerSkins: Record<number, 'emerald' | 'solar' | 'cyber'>;
  powerUpCharges: Record<number, { precision_aim: number; striker_skin: number; shot_boost: number }>;
}

// --- TIC-TAC-TOE BLITZ (2 Players) ---
export interface TicTacToeState {
  kind: 'tictactoe';
  board: (number | null)[]; // length 9: seatIndex or null
  frozenCells: number[];    // shielded/locked cells for 1 opponent turn
  roundNumber: number;      // best of 3 (first to 2 or 3)
  targetWins: number;       // 2 (Best of 3)
  roundScores: [number, number];
  winningLine: number[] | null;
  phase: 'playing' | 'round_over' | 'finished';
  selectedCell: number | null;
  extraTurnPending: boolean;
  doubleScoreActive: boolean;
  activePowerUp: 'extra_turn' | 'freeze_move' | 'double_score' | null;
  powerUpCharges: Record<number, { extra_turn: number; freeze_move: number; double_score: number }>;
}

export type GameState = LudoState | SnakesState | CarromState | TicTacToeState;

export interface RoomState {
  roomCode: string;
  gameId: GameId;
  mode: RoomMode;
  maxPlayers: number;
  potGold: number;
  status: 'lobby' | 'playing' | 'finished';
  players: PlayerSeat[];
  activeSeat: number;
  turnEndsAt: number;
  turnDurationMs: number;
  powerUpsEnabled: boolean;
  gameState: GameState;
  winnerSeat: number | null;
  updatedAt: number;
}

export const SEAT_PALETTE = [
  { hex: '#ef4444', name: 'Red', glow: 'rgba(239, 68, 68, 0.55)' },
  { hex: '#22c55e', name: 'Green', glow: 'rgba(34, 197, 94, 0.55)' },
  { hex: '#eab308', name: 'Gold', glow: 'rgba(234, 179, 8, 0.55)' },
  { hex: '#3b82f6', name: 'Blue', glow: 'rgba(59, 130, 246, 0.55)' },
  { hex: '#a855f7', name: 'Violet', glow: 'rgba(168, 85, 247, 0.55)' },
  { hex: '#06b6d4', name: 'Cyan', glow: 'rgba(6, 182, 212, 0.55)' },
] as const;

export const QUICK_EMOJIS = ['😂', '😎', '😍', '😮', '😡', '🔥'] as const;

export const PRESET_NUDGES: Record<GameId, string[]> = {
  ludo: ['Boom! Gotcha! 😎💥', 'Safe & shielded! 🛡️', 'Rolling sixes! 🔥🎲', 'Catch me if you can! ⚡'],
  snakes: ['Up, up, and away! 🚀😎', 'Watch that snake! 🐍😱', 'Crown is mine! 👑🏆', 'Lucky ladder boost! ✨'],
  carrom: ['Perfect angle! 😎🎯', 'Queen secured! 👑🔥', 'Bank shot master! 💥', 'Nice pocket! 👏✨'],
  tictactoe: ['Boom! Checkmate! 😎🔥', 'Frozen solid! ❄️🛡️', 'Match point! ⚡🏆', 'Read your mind! 🎯'],
};

export const COUNTRIES = [
  { code: 'IN', name: 'INDIA', flag: '🇮🇳' },
  { code: 'BR', name: 'BRAZIL', flag: '🇧🇷' },
  { code: 'GB', name: 'UK', flag: '🇬🇧' },
  { code: 'US', name: 'USA', flag: '🇺🇸' },
  { code: 'JP', name: 'JAPAN', flag: '🇯🇵' },
  { code: 'AU', name: 'AUSTRALIA', flag: '🇦🇺' },
  { code: 'DE', name: 'GERMANY', flag: '🇩🇪' },
  { code: 'FR', name: 'FRANCE', flag: '🇫🇷' },
] as const;

export function getCountryFlag(code: string): string {
  return COUNTRIES.find((c) => c.code === code)?.flag ?? '🇮🇳';
}

export function getCountryName(code: string): string {
  return COUNTRIES.find((c) => c.code === code)?.name ?? 'INDIA';
}

export const DEFAULT_AVATARS: AvatarConfig[] = [
  { skinTone: 2, hairStyle: 1, hairColor: '#231815', facialHair: 1, accessory: 0, outfitColor: '#2563eb', countryCode: 'IN', genderStyle: 'masculine' },
  { skinTone: 3, hairStyle: 5, hairColor: '#3a2216', facialHair: 0, accessory: 0, outfitColor: '#16a34a', countryCode: 'BR', genderStyle: 'feminine' },
  { skinTone: 3, hairStyle: 2, hairColor: '#171312', facialHair: 2, accessory: 0, outfitColor: '#dc2626', countryCode: 'IN', genderStyle: 'masculine' },
  { skinTone: 1, hairStyle: 6, hairColor: '#4b2a19', facialHair: 0, accessory: 0, outfitColor: '#ca8a04', countryCode: 'GB', genderStyle: 'feminine' },
  { skinTone: 4, hairStyle: 3, hairColor: '#111111', facialHair: 4, accessory: 1, outfitColor: '#9333ea', countryCode: 'US', genderStyle: 'masculine' },
  { skinTone: 1, hairStyle: 4, hairColor: '#1c1917', facialHair: 0, accessory: 4, outfitColor: '#0891b2', countryCode: 'JP', genderStyle: 'feminine' },
];
