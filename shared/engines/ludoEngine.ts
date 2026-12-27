import { LudoState, LudoToken, PlayerSeat } from '../types.js';

export function getArmCount(playerCount: number): 4 | 5 | 6 {
  if (playerCount <= 4) return 4;
  if (playerCount === 5) return 5;
  return 6;
}

export function getStartIndexForSeat(seatIndex: number, armCount: 4 | 5 | 6, totalPlayers: number): number {
  const armSpacing = 13;
  if (armCount === 4 && totalPlayers === 2) {
    // Opposite corners for 2-player duels
    return seatIndex === 0 ? 0 : 26;
  }
  return (seatIndex % armCount) * armSpacing;
}

export function getSafeTrackIndices(armCount: 4 | 5 | 6): Set<number> {
  const safe = new Set<number>();
  for (let a = 0; a < armCount; a++) {
    safe.add(a * 13);      // Arm start tile
    safe.add(a * 13 + 8);  // Star safe tile
  }
  return safe;
}

export function createInitialLudoState(players: PlayerSeat[], rulesMode: 'royale' | 'classic' = 'royale'): LudoState {
  const armCount = getArmCount(players.length);
  const ringLength = armCount * 13;
  const homeColumnLength = 5;
  const tokens: LudoToken[] = [];
  const powerUpCharges: LudoState['powerUpCharges'] = {};

  for (const p of players) {
    powerUpCharges[p.seatIndex] = { lucky_dice: 2, shield: 2, speed_x2: 2 };
    for (let t = 0; t < 4; t++) {
      // Start 1 token on the start square in Royale mode for instant action, 3 in yard
      const startTrack = getStartIndexForSeat(p.seatIndex, armCount, players.length);
      if (rulesMode === 'royale' && t === 0) {
        tokens.push({
          id: t,
          seatIndex: p.seatIndex,
          state: 'track',
          trackPos: startTrack,
          stepsMoved: 0,
          shielded: false,
        });
      } else {
        tokens.push({
          id: t,
          seatIndex: p.seatIndex,
          state: 'yard',
          trackPos: -1,
          stepsMoved: -1,
          shielded: false,
        });
      }
    }
  }

  return {
    kind: 'ludo',
    armCount,
    ringLength,
    homeColumnLength,
    tokens,
    diceValue: null,
    phase: 'roll',
    validTokenIds: [],
    consecutiveSixes: 0,
    extraTurnBanner: null,
    lastKnockout: null,
    activePowerUp: null,
    powerUpCharges,
    rulesMode,
  };
}

export function getMaxSteps(state: LudoState): number {
  // ringLength - 2 steps around outer track + homeColumnLength + 1 to enter central pyramid
  return state.ringLength - 2 + state.homeColumnLength + 1;
}

export function computeValidLudoTokens(state: LudoState, seatIndex: number, diceValue: number): number[] {
  const effectiveSteps = state.activePowerUp === 'speed_x2' ? diceValue * 2 : diceValue;
  const maxSteps = getMaxSteps(state);
  const valid: number[] = [];

  for (const token of state.tokens) {
    if (token.seatIndex !== seatIndex) continue;
    if (token.state === 'home') continue;
    if (token.state === 'yard') {
      if (diceValue === 6 || state.activePowerUp === 'lucky_dice') {
        valid.push(token.id);
      }
    } else {
      if (token.stepsMoved + effectiveSteps <= maxSteps) {
        valid.push(token.id);
      }
    }
  }
  return valid;
}

export function rollLudoDice(
  state: LudoState,
  seatIndex: number
): { dice: number; validTokenIds: number[]; forfeited: boolean; extraBanner: string | null } {
  let dice = Math.floor(Math.random() * 6) + 1;

  if (state.activePowerUp === 'lucky_dice') {
    const myTokens = state.tokens.filter((t) => t.seatIndex === seatIndex && t.state !== 'home');
    const maxSteps = getMaxSteps(state);
    // Check if any token can finish exactly
    const finisher = myTokens.find((t) => t.state !== 'yard' && maxSteps - t.stepsMoved >= 1 && maxSteps - t.stepsMoved <= 6);
    if (finisher) {
      dice = maxSteps - finisher.stepsMoved;
    } else {
      dice = Math.random() < 0.7 ? 6 : 5;
    }
  }

  const nextSixes = dice === 6 ? state.consecutiveSixes + 1 : 0;
  if (nextSixes >= 3) {
    state.diceValue = dice;
    state.consecutiveSixes = 0;
    state.validTokenIds = [];
    state.extraTurnBanner = '3 SIXES! TURN PASSED';
    state.activePowerUp = null;
    return { dice, validTokenIds: [], forfeited: true, extraBanner: state.extraTurnBanner };
  }

  state.diceValue = dice;
  state.consecutiveSixes = nextSixes;
  const validTokenIds = computeValidLudoTokens(state, seatIndex, dice);
  state.validTokenIds = validTokenIds;
  state.phase = validTokenIds.length > 0 ? 'select_token' : 'roll';
  state.extraTurnBanner = dice === 6 ? 'ROLL 6! EXTRA TURN!' : null;

  return { dice, validTokenIds, forfeited: false, extraBanner: state.extraTurnBanner };
}

export interface LudoMoveOutcome {
  moved: boolean;
  extraTurn: boolean;
  knockoutSeat: number | null;
  reachedHome: boolean;
  wonGame: boolean;
  coinsEarned: number;
  banner: string | null;
}

export function moveLudoToken(
  state: LudoState,
  seatIndex: number,
  tokenId: number,
  totalPlayers: number
): LudoMoveOutcome {
  if (state.diceValue === null || !state.validTokenIds.includes(tokenId)) {
    return { moved: false, extraTurn: false, knockoutSeat: null, reachedHome: false, wonGame: false, coinsEarned: 0, banner: null };
  }

  const token = state.tokens.find((t) => t.seatIndex === seatIndex && t.id === tokenId);
  if (!token) {
    return { moved: false, extraTurn: false, knockoutSeat: null, reachedHome: false, wonGame: false, coinsEarned: 0, banner: null };
  }

  const startIdx = getStartIndexForSeat(seatIndex, state.armCount, totalPlayers);
  const maxSteps = getMaxSteps(state);
  const effectiveSteps = state.activePowerUp === 'speed_x2' ? state.diceValue * 2 : state.diceValue;
  const grantShield = state.activePowerUp === 'shield';

  let knockoutSeat: number | null = null;
  let reachedHome = false;
  let coinsEarned = 0;
  let banner: string | null = null;

  if (token.state === 'yard') {
    token.state = 'track';
    token.stepsMoved = 0;
    token.trackPos = startIdx;
    token.shielded = grantShield;
    coinsEarned += 250;
  } else {
    token.stepsMoved += effectiveSteps;
    if (token.stepsMoved >= maxSteps) {
      token.state = 'home';
      token.trackPos = -2;
      token.shielded = false;
      reachedHome = true;
      coinsEarned += 2500;
      banner = 'HOME PYRAMID! +2,500 COINS!';
    } else if (token.stepsMoved > state.ringLength - 2) {
      token.state = 'home_col';
      token.trackPos = token.stepsMoved - (state.ringLength - 1); // 0..homeColumnLength-1
      token.shielded = true; // Safe inside private home column
    } else {
      token.state = 'track';
      token.trackPos = (startIdx + token.stepsMoved) % state.ringLength;
      token.shielded = grantShield;

      // Check knockouts on non-safe track tiles
      const safeTiles = getSafeTrackIndices(state.armCount);
      if (!safeTiles.has(token.trackPos)) {
        const victims = state.tokens.filter(
          (other) =>
            other.seatIndex !== seatIndex &&
            other.state === 'track' &&
            other.trackPos === token.trackPos &&
            !other.shielded
        );
        if (victims.length > 0) {
          for (const v of victims) {
            v.state = 'yard';
            v.trackPos = -1;
            v.stepsMoved = -1;
            v.shielded = false;
            knockoutSeat = v.seatIndex;
          }
          state.lastKnockout = {
            attackerSeat: seatIndex,
            victimSeat: victims[0].seatIndex,
            trackPos: token.trackPos,
            ts: Date.now(),
          };
          coinsEarned += 2500;
          banner = 'KNOCKOUT! +2,500 COINS!';
        }
      }
    }
  }

  const homeCount = state.tokens.filter((t) => t.seatIndex === seatIndex && t.state === 'home').length;
  const wonGame = homeCount === 4;
  const rolledSix = state.diceValue === 6;
  const extraTurn = !wonGame && (rolledSix || knockoutSeat !== null || reachedHome);

  if (wonGame) {
    state.phase = 'finished';
    coinsEarned += 5000;
  } else {
    state.phase = 'roll';
  }
  state.diceValue = null;
  state.validTokenIds = [];
  state.activePowerUp = null;
  if (!extraTurn) {
    state.consecutiveSixes = 0;
  }
  state.extraTurnBanner = extraTurn ? (banner ?? 'EXTRA TURN!') : null;

  return { moved: true, extraTurn, knockoutSeat, reachedHome, wonGame, coinsEarned, banner };
}

export function chooseLudoBotToken(state: LudoState, seatIndex: number, totalPlayers: number): number {
  const valid = state.validTokenIds;
  if (valid.length <= 1) return valid[0] ?? 0;

  const startIdx = getStartIndexForSeat(seatIndex, state.armCount, totalPlayers);
  const maxSteps = getMaxSteps(state);
  const safeTiles = getSafeTrackIndices(state.armCount);
  const steps = state.activePowerUp === 'speed_x2' ? (state.diceValue ?? 1) * 2 : (state.diceValue ?? 1);

  let bestId = valid[0];
  let bestScore = -999;

  for (const id of valid) {
    const t = state.tokens.find((tok) => tok.seatIndex === seatIndex && tok.id === id)!;
    let score = 0;
    if (t.state === 'yard') {
      score += 65;
    } else {
      const nextSteps = t.stepsMoved + steps;
      if (nextSteps === maxSteps) score += 120;
      else if (nextSteps > state.ringLength - 2) score += 70 + nextSteps;
      else {
        const nextTrack = (startIdx + nextSteps) % state.ringLength;
        const canKO =
          !safeTiles.has(nextTrack) &&
          state.tokens.some(
            (o) => o.seatIndex !== seatIndex && o.state === 'track' && o.trackPos === nextTrack && !o.shielded
          );
        if (canKO) score += 105;
        if (safeTiles.has(nextTrack)) score += 45;
        score += nextSteps * 0.6;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

/**
 * Compute 2D board coordinates (normalized -1..1) for any arm count (4, 5, or 6)
 * so the Canvas renderer can draw classic 4-arm, pentagonal 5-arm, and hexagonal 6-arm boards seamlessly.
 */
export interface LudoPoint {
  x: number;
  y: number;
}

export function getLudoTrackPoint(
  trackPos: number,
  armCount: 4 | 5 | 6
): LudoPoint {
  if (armCount === 4) {
    return getClassic4ArmTrackPoint(trackPos);
  }
  return getPolygonArmTrackPoint(trackPos, armCount);
}

export function getLudoHomeColPoint(
  seatIndex: number,
  colStep: number, // 0..4
  armCount: 4 | 5 | 6,
  totalPlayers: number
): LudoPoint {
  const armIdx = armCount === 4 && totalPlayers === 2 ? (seatIndex === 0 ? 0 : 2) : seatIndex % armCount;
  if (armCount === 4) {
    // 15x15 grid mapped to -1..1
    const grid = [
      // Arm 0 (Red, left-to-center)
      [1, 7], [2, 7], [3, 7], [4, 7], [5, 7],
      // Arm 1 (Green, top-to-center)
      [7, 1], [7, 2], [7, 3], [7, 4], [7, 5],
      // Arm 2 (Gold, right-to-center)
      [13, 7], [12, 7], [11, 7], [10, 7], [9, 7],
      // Arm 3 (Blue, bottom-to-center)
      [7, 13], [7, 12], [7, 11], [7, 10], [7, 9],
    ];
    const [gx, gy] = grid[armIdx * 5 + Math.min(4, Math.max(0, colStep))];
    return { x: ((gx + 0.5) / 15) * 2 - 1, y: ((gy + 0.5) / 15) * 2 - 1 };
  }

  const angle = -Math.PI / 2 + (armIdx * Math.PI * 2) / armCount;
  const r = 0.78 - colStep * 0.12;
  return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
}

export function getLudoYardPoint(
  seatIndex: number,
  tokenId: number,
  armCount: 4 | 5 | 6,
  totalPlayers: number
): LudoPoint {
  const armIdx = armCount === 4 && totalPlayers === 2 ? (seatIndex === 0 ? 0 : 2) : seatIndex % armCount;
  if (armCount === 4) {
    const bases = [
      { cx: 2.5, cy: 2.5 },   // Red TL
      { cx: 11.5, cy: 2.5 },  // Green TR
      { cx: 11.5, cy: 11.5 }, // Gold BR
      { cx: 2.5, cy: 11.5 },  // Blue BL
    ];
    const offsets = [
      [-1, -1], [1, -1], [-1, 1], [1, 1],
    ];
    const base = bases[armIdx];
    const [ox, oy] = offsets[tokenId % 4];
    return {
      x: ((base.cx + ox * 0.95 + 0.5) / 15) * 2 - 1,
      y: ((base.cy + oy * 0.95 + 0.5) / 15) * 2 - 1,
    };
  }

  const angle = -Math.PI / 2 + ((armIdx + 0.5) * Math.PI * 2) / armCount;
  const baseR = 0.84;
  const bx = Math.cos(angle) * baseR;
  const by = Math.sin(angle) * baseR;
  const subAngle = (tokenId * Math.PI) / 2 + Math.PI / 4;
  return {
    x: bx + Math.cos(subAngle) * 0.085,
    y: by + Math.sin(subAngle) * 0.085,
  };
}

// Standard 52-cell clockwise outer ring on 15x15 grid
const CLASSIC_RING_15X15: [number, number][] = [
  // Red arm top row moving right (0..4)
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  // Up Green left col (5..10)
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  // Top turn (11..12)
  [7, 0], [8, 0],
  // Down Green right col (13..17)
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  // Right Gold top row (18..23)
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  // Right turn (24..25)
  [14, 7], [14, 8],
  // Left Gold bottom row (26..30)
  [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  // Down Blue right col (31..36)
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  // Bottom turn (37..38)
  [7, 14], [6, 14],
  // Up Blue left col (39..43)
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  // Left Red bottom row (44..49)
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  // Left turn (50..51)
  [0, 7], [0, 6],
];

function getClassic4ArmTrackPoint(trackPos: number): LudoPoint {
  const idx = ((trackPos % 52) + 52) % 52;
  const [gx, gy] = CLASSIC_RING_15X15[idx];
  return { x: ((gx + 0.5) / 15) * 2 - 1, y: ((gy + 0.5) / 15) * 2 - 1 };
}

function getPolygonArmTrackPoint(trackPos: number, armCount: 5 | 6): LudoPoint {
  const total = armCount * 13;
  const idx = ((trackPos % total) + total) % total;
  const arm = Math.floor(idx / 13);
  const step = idx % 13; // 0..12 along this arm's perimeter

  const armAngle = -Math.PI / 2 + (arm * Math.PI * 2) / armCount;
  const nextArmAngle = -Math.PI / 2 + ((arm + 1) * Math.PI * 2) / armCount;
  const perp = armAngle + Math.PI / 2;
  const laneOffset = armCount === 5 ? 0.11 : 0.095;

  // Steps 0..4: heading inward along left side of arm
  // Step 5: inner corner bridge to next arm
  // Steps 6..10: heading outward along right side of next arm
  // Steps 11..12: outer cap tip of next arm
  if (step <= 4) {
    const r = 0.80 - step * 0.12;
    return {
      x: Math.cos(armAngle) * r - Math.cos(perp) * laneOffset,
      y: Math.sin(armAngle) * r - Math.sin(perp) * laneOffset,
    };
  }
  if (step === 5) {
    const midAngle = (armAngle + nextArmAngle) / 2;
    const r = 0.30;
    return { x: Math.cos(midAngle) * r, y: Math.sin(midAngle) * r };
  }
  const nextPerp = nextArmAngle + Math.PI / 2;
  if (step <= 10) {
    const outIdx = step - 6; // 0..4
    const r = 0.32 + outIdx * 0.12;
    return {
      x: Math.cos(nextArmAngle) * r + Math.cos(nextPerp) * laneOffset,
      y: Math.sin(nextArmAngle) * r + Math.sin(nextPerp) * laneOffset,
    };
  }
  if (step === 11) {
    const r = 0.88;
    return {
      x: Math.cos(nextArmAngle) * r + Math.cos(nextPerp) * (laneOffset * 0.45),
      y: Math.sin(nextArmAngle) * r + Math.sin(nextPerp) * (laneOffset * 0.45),
    };
  }
  // step === 12: top cap center leading into next arm's step 0
  const r = 0.88;
  return {
    x: Math.cos(nextArmAngle) * r - Math.cos(nextPerp) * (laneOffset * 0.45),
    y: Math.sin(nextArmAngle) * r - Math.sin(nextPerp) * (laneOffset * 0.45),
  };
}
