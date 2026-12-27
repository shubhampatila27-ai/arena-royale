import { LadderDef, PlayerSeat, SnakeDef, SnakesState } from '../types.js';

export const WORLD_TOUR_LADDERS: LadderDef[] = [
  { id: 'L1', from: 4, to: 25 },
  { id: 'L2', from: 13, to: 46 },
  { id: 'L3', from: 38, to: 62 }, // Hero golden ladder from mockup
  { id: 'L4', from: 48, to: 69 },
  { id: 'L5', from: 51, to: 72 },
  { id: 'L6', from: 67, to: 85 },
  { id: 'L7', from: 76, to: 96 },
];

export const WORLD_TOUR_SNAKES: SnakeDef[] = [
  { id: 'S1', from: 29, to: 9, color: 'violet' },
  { id: 'S2', from: 55, to: 34, color: 'gold' },
  { id: 'S3', from: 81, to: 58, color: 'emerald' }, // Emerald crowned snake from mockup
  { id: 'S4', from: 94, to: 72, color: 'ruby' },    // Ruby crowned snake from mockup
  { id: 'S5', from: 98, to: 78, color: 'ruby' },
];

export const WORLD_TOUR_SHIELDS = [16, 43, 64, 85];

export function createInitialSnakesState(players: PlayerSeat[]): SnakesState {
  const positions: Record<number, number> = {};
  const shieldedSeats: Record<number, boolean> = {};
  const powerUpCharges: SnakesState['powerUpCharges'] = {};

  for (const p of players) {
    positions[p.seatIndex] = 1;
    shieldedSeats[p.seatIndex] = false;
    powerUpCharges[p.seatIndex] = { lucky_roll: 2, shield: 2, speed_x2: 2 };
  }

  return {
    kind: 'snakes',
    positions,
    shieldedSeats,
    diceValues: null,
    totalRoll: null,
    phase: 'roll',
    snakes: WORLD_TOUR_SNAKES,
    ladders: WORLD_TOUR_LADDERS,
    shieldTiles: WORLD_TOUR_SHIELDS,
    extraTurnBanner: null,
    lastEvent: null,
    activePowerUp: null,
    powerUpCharges,
  };
}

export interface SnakesRollOutcome {
  dice: [number, number];
  from: number;
  landed: number;
  finalTile: number;
  eventType: 'normal' | 'ladder' | 'snake' | 'shield_block' | 'shield_pickup' | 'win';
  extraTurn: boolean;
  coinsEarned: number;
  banner: string | null;
}

export function rollAndMoveSnakes(state: SnakesState, seatIndex: number): SnakesRollOutcome {
  const from = state.positions[seatIndex] ?? 1;
  let d1 = Math.floor(Math.random() * 6) + 1;
  let d2 = Math.floor(Math.random() * 6) + 1;

  if (state.activePowerUp === 'lucky_roll') {
    // Try to hit a ladder or finish at 100!
    const distToWin = 100 - from;
    if (distToWin >= 2 && distToWin <= 12) {
      d1 = Math.min(6, Math.ceil(distToWin / 2));
      d2 = distToWin - d1;
    } else {
      const targetLadder = state.ladders.find((l) => l.from - from >= 2 && l.from - from <= 12);
      if (targetLadder) {
        const diff = targetLadder.from - from;
        d1 = Math.min(6, Math.ceil(diff / 2));
        d2 = diff - d1;
      } else {
        d1 = 6;
        d2 = Math.floor(Math.random() * 3) + 4; // 4..6
      }
    }
  }

  let total = d1 + d2;
  if (state.activePowerUp === 'speed_x2') {
    total = Math.min(100 - from, total + 5);
  }
  if (state.activePowerUp === 'shield') {
    state.shieldedSeats[seatIndex] = true;
  }

  let landed = from + total;
  if (landed > 100) {
    // Bounce back or stay if overshooting 100
    landed = 100 - (landed - 100);
  }

  let finalTile = landed;
  let eventType: SnakesRollOutcome['eventType'] = 'normal';
  let coinsEarned = total * 50;
  let banner: string | null = null;

  // Check shield tile pickup
  if (state.shieldTiles.includes(landed)) {
    state.shieldedSeats[seatIndex] = true;
    eventType = 'shield_pickup';
    coinsEarned += 500;
    banner = 'SHIELD ACQUIRED! 🛡️';
  }

  // Check ladder climb
  const ladder = state.ladders.find((l) => l.from === landed);
  if (ladder) {
    finalTile = ladder.to;
    eventType = 'ladder';
    coinsEarned += 2500;
    banner = 'LADDER CLIMB! +2,500 COINS!';
  }

  // Check snake bite
  const snake = state.snakes.find((s) => s.from === landed);
  if (snake) {
    if (state.shieldedSeats[seatIndex]) {
      state.shieldedSeats[seatIndex] = false;
      eventType = 'shield_block';
      coinsEarned += 1000;
      banner = 'SHIELD BLOCKED SNAKE! 🛡️';
    } else {
      finalTile = snake.to;
      eventType = 'snake';
      banner = 'SNAKE BITE! 🐍';
    }
  }

  state.positions[seatIndex] = finalTile;
  state.diceValues = [d1, d2];
  state.totalRoll = total;

  const won = finalTile === 100;
  if (won) {
    eventType = 'win';
    state.phase = 'finished';
    coinsEarned += 5000;
    banner = 'TEMPLE CROWN VICTORY! 🏆';
  }

  const hasSix = d1 === 6 || d2 === 6;
  const isDoubles = d1 === d2;
  const extraTurn = !won && (hasSix || isDoubles || eventType === 'ladder');
  state.extraTurnBanner = extraTurn
    ? eventType === 'ladder'
      ? 'LADDER BOOST! EXTRA TURN!'
      : hasSix
      ? 'ROLL 6! EXTRA TURN!'
      : 'DOUBLES! EXTRA TURN!'
    : null;
  state.lastEvent = {
    type:
      eventType === 'ladder'
        ? 'ladder'
        : eventType === 'snake'
        ? 'snake'
        : eventType === 'win'
        ? 'win'
        : eventType === 'shield_block' || eventType === 'shield_pickup'
        ? 'shield'
        : 'boost',
    seat: seatIndex,
    from: landed,
    to: finalTile,
    ts: Date.now(),
  };
  state.activePowerUp = null;

  return {
    dice: [d1, d2],
    from,
    landed,
    finalTile,
    eventType,
    extraTurn,
    coinsEarned,
    banner,
  };
}

/**
 * Compute 3D perspective stepped stone-temple pyramid coordinates (normalized 0..1)
 * winding cleanly in a serpentine ziggurat from tile 1 (bottom-left) to tile 100 (summit).
 * Every tier is strictly separated vertically so tile numbers NEVER overlap!
 */
export interface TempleTilePoint {
  tile: number;
  x: number; // 0..1
  y: number; // 0..1
  tier: number; // 0..9
  col: number;  // 0..9
  elevation: number;
}

export function getTempleTileCoord(tile: number): TempleTilePoint {
  const clamped = Math.max(1, Math.min(100, tile));
  const idx = clamped - 1;
  const tier = Math.floor(idx / 10); // 0 = bottom (1..10), 9 = top (91..100)
  const rawCol = idx % 10;
  const col = tier % 2 === 0 ? rawCol : 9 - rawCol;

  const progressUp = tier / 9; // 0..1
  const widthFactor = 1.0 - progressUp * 0.24; // Gentle 3D mountain taper with crisp legible tiles
  const u = (col - 4.5) / 4.5; // -1..1
  const x = 0.5 + u * 0.43 * widthFactor;
  // Even vertical tiers from y=0.87 (bottom) up to y=0.22 (summit), leaving clean space for the centered Golden Temple at y=0.10!
  const y = 0.875 - progressUp * 0.655;

  return {
    tile: clamped,
    x,
    y,
    tier,
    col,
    elevation: tier * 4,
  };
}
