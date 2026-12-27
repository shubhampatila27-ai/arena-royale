import { CarromPiece, CarromState, PlayerSeat } from '../types.js';

export const BOARD_LIMIT = 0.88;
export const POCKET_RADIUS = 0.095;
export const COIN_RADIUS = 0.052;
export const STRIKER_RADIUS = 0.072;

export const POCKETS = [
  { x: -0.83, y: -0.83 },
  { x: 0.83, y: -0.83 },
  { x: -0.83, y: 0.83 },
  { x: 0.83, y: 0.83 },
] as const;

export function getBaselineYForSeat(seatIndex: number, playerCount: number): number {
  if (playerCount <= 2) {
    return seatIndex === 0 ? 0.62 : -0.62;
  }
  // 4-player 2v2: seats 0 & 2 shoot from bottom/top, seats 1 & 3 from top/bottom alternating
  return seatIndex % 2 === 0 ? 0.62 : -0.62;
}

export function createInitialCarromState(players: PlayerSeat[]): CarromState {
  const pieces: CarromPiece[] = [];

  // Center Red Queen
  pieces.push({
    id: 'queen',
    kind: 'queen',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: COIN_RADIUS,
    pocketed: false,
  });

  // Inner ring of 6 alternating white/black coins
  const r1 = COIN_RADIUS * 2.15;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    pieces.push({
      id: `inner_${i}`,
      kind: i % 2 === 0 ? 'white' : 'black',
      x: Math.cos(a) * r1,
      y: Math.sin(a) * r1,
      vx: 0,
      vy: 0,
      radius: COIN_RADIUS,
      pocketed: false,
    });
  }

  // Outer ring of 12 alternating white/black coins (total 9 white, 9 black)
  const r2 = COIN_RADIUS * 4.25;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 + Math.PI / 12;
    pieces.push({
      id: `outer_${i}`,
      kind: i % 2 === 0 ? 'white' : 'black',
      x: Math.cos(a) * r2,
      y: Math.sin(a) * r2,
      vx: 0,
      vy: 0,
      radius: COIN_RADIUS,
      pocketed: false,
    });
  }

  // Striker on Seat 0's baseline
  pieces.push({
    id: 'striker',
    kind: 'striker',
    x: 0,
    y: 0.62,
    vx: 0,
    vy: 0,
    radius: STRIKER_RADIUS,
    pocketed: false,
  });

  const scores: Record<number, number> = {};
  const seatColor: Record<number, 'white' | 'black'> = {};
  const strikerSkins: Record<number, 'emerald' | 'solar' | 'cyber'> = {};
  const powerUpCharges: CarromState['powerUpCharges'] = {};

  for (const p of players) {
    scores[p.seatIndex] = 0;
    seatColor[p.seatIndex] = p.seatIndex % 2 === 0 ? 'white' : 'black';
    strikerSkins[p.seatIndex] = 'emerald';
    powerUpCharges[p.seatIndex] = { precision_aim: 2, striker_skin: 99, shot_boost: 2 };
  }

  return {
    kind: 'carrom',
    pieces,
    phase: 'aim',
    strikerX: 0,
    aimAngle: -Math.PI / 2,
    power: 0.72,
    scores,
    seatColor,
    queenState: 'on_board',
    queenHolderSeat: null,
    lastShotSummary: null,
    activePowerUp: null,
    strikerSkins,
    powerUpCharges,
  };
}

export interface CarromStepResult {
  moving: boolean;
  pocketedThisStep: CarromPiece[];
}

export function stepCarromPhysics(pieces: CarromPiece[], dt = 1): CarromStepResult {
  const substeps = 4;
  const subDt = dt / substeps;
  const friction = Math.pow(0.982, subDt);
  const wallRestitution = 0.82;
  const coinRestitution = 0.90;
  const pocketedThisStep: CarromPiece[] = [];

  for (let s = 0; s < substeps; s++) {
    // 1. Integrate velocities & wall bounce
    for (const p of pieces) {
      if (p.pocketed) continue;
      p.x += p.vx * subDt;
      p.y += p.vy * subDt;

      const limit = BOARD_LIMIT - p.radius;
      if (p.x < -limit) {
        p.x = -limit;
        p.vx = Math.abs(p.vx) * wallRestitution;
      } else if (p.x > limit) {
        p.x = limit;
        p.vx = -Math.abs(p.vx) * wallRestitution;
      }
      if (p.y < -limit) {
        p.y = -limit;
        p.vy = Math.abs(p.vy) * wallRestitution;
      } else if (p.y > limit) {
        p.y = limit;
        p.vy = -Math.abs(p.vy) * wallRestitution;
      }

      // Pocket check
      for (const pk of POCKETS) {
        const dx = p.x - pk.x;
        const dy = p.y - pk.y;
        if (dx * dx + dy * dy < POCKET_RADIUS * POCKET_RADIUS) {
          p.pocketed = true;
          p.vx = 0;
          p.vy = 0;
          pocketedThisStep.push(p);
          break;
        }
      }
    }

    // 2. Circle-circle elastic collisions
    for (let i = 0; i < pieces.length; i++) {
      const a = pieces[i];
      if (a.pocketed) continue;
      for (let j = i + 1; j < pieces.length; j++) {
        const b = pieces[j];
        if (b.pocketed) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        const minDist = a.radius + b.radius;

        if (distSq < minDist * minDist && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;

          // Separate overlap
          const overlap = minDist - dist;
          const massA = a.kind === 'striker' ? 2.1 : 1.0;
          const massB = b.kind === 'striker' ? 2.1 : 1.0;
          const totalMass = massA + massB;

          a.x -= nx * overlap * (massB / totalMass);
          a.y -= ny * overlap * (massB / totalMass);
          b.x += nx * overlap * (massA / totalMass);
          b.y += ny * overlap * (massA / totalMass);

          // Relative velocity along normal
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;

          if (velAlongNormal < 0) {
            const impulse = (-(1 + coinRestitution) * velAlongNormal) / (1 / massA + 1 / massB);
            a.vx -= (impulse / massA) * nx;
            a.vy -= (impulse / massA) * ny;
            b.vx += (impulse / massB) * nx;
            b.vy += (impulse / massB) * ny;
          }
        }
      }
    }

    // 3. Apply friction
    for (const p of pieces) {
      if (p.pocketed) continue;
      p.vx *= friction;
      p.vy *= friction;
      if (Math.hypot(p.vx, p.vy) < 0.0018) {
        p.vx = 0;
        p.vy = 0;
      }
    }
  }

  const moving = pieces.some((p) => !p.pocketed && (p.vx !== 0 || p.vy !== 0));
  return { moving, pocketedThisStep };
}

export interface CarromShotResult {
  pocketedIds: string[];
  pointsEarned: number;
  coinsEarned: number;
  foul: boolean;
  extraTurn: boolean;
  wonGame: boolean;
  winnerSeat: number | null;
  banner: string | null;
}

export function simulateFullCarromShot(
  state: CarromState,
  seatIndex: number,
  strikerX: number,
  aimAngle: number,
  power: number,
  playerCount: number
): CarromShotResult {
  const striker = state.pieces.find((p) => p.kind === 'striker')!;
  const clampedX = Math.max(-0.58, Math.min(0.58, strikerX));
  const baseY = getBaselineYForSeat(seatIndex, playerCount);

  striker.pocketed = false;
  striker.x = clampedX;
  striker.y = baseY;

  const boostMult = state.activePowerUp === 'shot_boost' ? 1.32 : 1.0;
  const speed = (0.04 + Math.max(0.1, Math.min(1, power)) * 0.115) * boostMult;
  striker.vx = Math.cos(aimAngle) * speed;
  striker.vy = Math.sin(aimAngle) * speed;

  const pocketed: CarromPiece[] = [];
  for (let tick = 0; tick < 500; tick++) {
    const res = stepCarromPhysics(state.pieces, 1);
    if (res.pocketedThisStep.length > 0) {
      pocketed.push(...res.pocketedThisStep);
    }
    if (!res.moving) break;
  }

  const myColor = state.seatColor[seatIndex] ?? 'white';
  let foul = false;
  let pocketedOwn = 0;
  let pocketedQueen = false;
  let pointsEarned = 0;

  for (const p of pocketed) {
    if (p.kind === 'striker') {
      foul = true;
    } else if (p.kind === 'queen') {
      pocketedQueen = true;
      state.queenState = 'pending_cover';
      state.queenHolderSeat = seatIndex;
      pointsEarned += 1000;
    } else if (p.kind === myColor) {
      pocketedOwn++;
      pointsEarned += 1500;
    } else {
      // Opponent coin pocketed credits opponent
      for (const sKey of Object.keys(state.seatColor)) {
        const sIdx = Number(sKey);
        if (state.seatColor[sIdx] === p.kind) {
          state.scores[sIdx] = (state.scores[sIdx] ?? 0) + 1;
        }
      }
    }
  }

  // Handle Queen covering
  if (state.queenState === 'pending_cover' && state.queenHolderSeat === seatIndex) {
    if (pocketedOwn > 0 && !foul) {
      state.queenState = 'covered';
      pointsEarned += 2500;
    } else if (!pocketedQueen) {
      // Failed to cover Queen -> return Queen to center
      const q = state.pieces.find((p) => p.kind === 'queen');
      if (q) {
        q.pocketed = false;
        q.x = 0;
        q.y = 0;
        q.vx = 0;
        q.vy = 0;
      }
      state.queenState = 'on_board';
      state.queenHolderSeat = null;
    }
  }

  // Credit own pocketed coins
  if (pocketedOwn > 0) {
    // In 2v2 both teammates share color score
    for (const sKey of Object.keys(state.seatColor)) {
      const sIdx = Number(sKey);
      if (state.seatColor[sIdx] === myColor) {
        state.scores[sIdx] = (state.scores[sIdx] ?? 0) + pocketedOwn;
      }
    }
  }

  // Handle foul: return 1 own coin if available
  if (foul) {
    const ownPocketed = state.pieces.find((p) => p.kind === myColor && p.pocketed);
    if (ownPocketed) {
      ownPocketed.pocketed = false;
      ownPocketed.x = (Math.random() - 0.5) * 0.1;
      ownPocketed.y = (Math.random() - 0.5) * 0.1;
      for (const sKey of Object.keys(state.seatColor)) {
        const sIdx = Number(sKey);
        if (state.seatColor[sIdx] === myColor) {
          state.scores[sIdx] = Math.max(0, (state.scores[sIdx] ?? 0) - 1);
        }
      }
    }
  }

  // Check win condition (all 9 of a color pocketed)
  const whiteLeft = state.pieces.filter((p) => p.kind === 'white' && !p.pocketed).length;
  const blackLeft = state.pieces.filter((p) => p.kind === 'black' && !p.pocketed).length;
  let wonGame = false;
  let winnerSeat: number | null = null;
  if (whiteLeft === 0) {
    wonGame = true;
    winnerSeat = 0;
  } else if (blackLeft === 0) {
    wonGame = true;
    winnerSeat = 1;
  }

  const extraTurn = !wonGame && !foul && (pocketedOwn > 0 || pocketedQueen);
  const nextSeat = extraTurn ? seatIndex : (seatIndex + 1) % playerCount;

  // Reset striker onto next player's baseline
  striker.pocketed = false;
  striker.x = 0;
  striker.y = getBaselineYForSeat(nextSeat, playerCount);
  striker.vx = 0;
  striker.vy = 0;

  state.strikerX = 0;
  state.aimAngle = nextSeat % 2 === 0 ? -Math.PI / 2 : Math.PI / 2;
  state.phase = wonGame ? 'finished' : 'aim';
  state.activePowerUp = null;
  state.lastShotSummary = {
    pocketed: pocketed.map((p) => p.kind),
    points: pointsEarned,
    foul,
    ts: Date.now(),
  };

  let banner: string | null = null;
  if (wonGame) banner = 'PRO CHAMPION VICTORY! 🏆';
  else if (foul) banner = 'STRIKER FOUL! COIN RETURNED';
  else if (pocketedQueen && pocketedOwn > 0) banner = 'QUEEN COVERED! +3,500 PTS!';
  else if (pocketedQueen) banner = 'QUEEN POCKETED! COVER NOW! 👑';
  else if (pocketedOwn > 0) banner = `+${pointsEarned.toLocaleString()} PTS! NICE SHOT!`;

  return {
    pocketedIds: pocketed.map((p) => p.id),
    pointsEarned,
    coinsEarned: foul ? 0 : Math.max(0, pointsEarned),
    foul,
    extraTurn,
    wonGame,
    winnerSeat,
    banner,
  };
}

export interface AimPreview {
  points: { x: number; y: number }[];
  targetBounce?: { x: number; y: number }[];
  accuracy: number;
}

/**
 * Computes neon-green dotted aim & wall-rebound / target-deflection guide
 */
export function computeCarromAimPreview(
  pieces: CarromPiece[],
  strikerX: number,
  strikerY: number,
  aimAngle: number,
  precisionMode: boolean
): AimPreview {
  const dx = Math.cos(aimAngle);
  const dy = Math.sin(aimAngle);
  const maxRay = precisionMode ? 2.4 : 1.55;
  const limit = BOARD_LIMIT - STRIKER_RADIUS;

  // Raycast to nearest coin
  let bestT = maxRay;
  let hitPiece: CarromPiece | null = null;

  for (const p of pieces) {
    if (p.pocketed || p.kind === 'striker') continue;
    const fx = strikerX - p.x;
    const fy = strikerY - p.y;
    const r = STRIKER_RADIUS + p.radius;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / 2;
      if (t > 0.01 && t < bestT) {
        bestT = t;
        hitPiece = p;
      }
    }
  }

  // Check wall hit before coin hit
  let wallT = maxRay;
  let hitVertical = false;
  if (dx < -1e-5) {
    const t = (-limit - strikerX) / dx;
    if (t > 0 && t < wallT) {
      wallT = t;
      hitVertical = true;
    }
  } else if (dx > 1e-5) {
    const t = (limit - strikerX) / dx;
    if (t > 0 && t < wallT) {
      wallT = t;
      hitVertical = true;
    }
  }
  if (dy < -1e-5) {
    const t = (-limit - strikerY) / dy;
    if (t > 0 && t < wallT) {
      wallT = t;
      hitVertical = false;
    }
  } else if (dy > 1e-5) {
    const t = (limit - strikerY) / dy;
    if (t > 0 && t < wallT) {
      wallT = t;
      hitVertical = false;
    }
  }

  const pts: { x: number; y: number }[] = [{ x: strikerX, y: strikerY }];

  if (hitPiece && bestT < wallT) {
    const hx = strikerX + dx * bestT;
    const hy = strikerY + dy * bestT;
    pts.push({ x: hx, y: hy });

    // Deflection line of struck coin
    const nx = hitPiece.x - hx;
    const ny = hitPiece.y - hy;
    const nLen = Math.hypot(nx, ny) || 1;
    const ux = nx / nLen;
    const uy = ny / nLen;
    const guideLen = precisionMode ? 0.85 : 0.48;
    const targetEnd = { x: hitPiece.x + ux * guideLen, y: hitPiece.y + uy * guideLen };

    // Estimate accuracy based on alignment with nearest pocket
    let bestPocketAlign = 0.55;
    for (const pk of POCKETS) {
      const px = pk.x - hitPiece.x;
      const py = pk.y - hitPiece.y;
      const pLen = Math.hypot(px, py) || 1;
      const dot = (px / pLen) * ux + (py / pLen) * uy;
      if (dot > bestPocketAlign) bestPocketAlign = dot;
    }
    const accuracy = Math.min(99, Math.max(62, Math.round(bestPocketAlign * 98)));

    return {
      points: pts,
      targetBounce: [{ x: hitPiece.x, y: hitPiece.y }, targetEnd],
      accuracy,
    };
  }

  // Wall rebound guide
  const wx = strikerX + dx * wallT;
  const wy = strikerY + dy * wallT;
  pts.push({ x: wx, y: wy });
  const rdx = hitVertical ? -dx : dx;
  const rdy = hitVertical ? dy : -dy;
  const bounceLen = precisionMode ? 0.8 : 0.45;
  pts.push({ x: wx + rdx * bounceLen, y: wy + rdy * bounceLen });

  return { points: pts, accuracy: precisionMode ? 94 : 81 };
}

export function chooseCarromBotShot(
  state: CarromState,
  seatIndex: number,
  playerCount: number
): { strikerX: number; aimAngle: number; power: number } {
  const myColor = state.seatColor[seatIndex] ?? 'white';
  const baseY = getBaselineYForSeat(seatIndex, playerCount);
  const candidates = state.pieces.filter((p) => !p.pocketed && (p.kind === myColor || p.kind === 'queen'));

  if (candidates.length === 0) {
    return { strikerX: 0, aimAngle: baseY > 0 ? -Math.PI / 2 : Math.PI / 2, power: 0.7 };
  }

  // Pick candidate with best direct line to any pocket
  let best = { strikerX: 0, aimAngle: baseY > 0 ? -Math.PI / 2 : Math.PI / 2, power: 0.75, score: -99 };

  for (const c of candidates) {
    for (const pk of POCKETS) {
      const dx = c.x - pk.x;
      const dy = c.y - pk.y;
      const len = Math.hypot(dx, dy) || 1;
      // Ghost ball position behind coin opposite pocket
      const gx = c.x + (dx / len) * (COIN_RADIUS + STRIKER_RADIUS);
      const gy = c.y + (dy / len) * (COIN_RADIUS + STRIKER_RADIUS);
      const sx = Math.max(-0.55, Math.min(0.55, gx));
      const angle = Math.atan2(gy - baseY, gx - sx);
      const shotDist = Math.hypot(gx - sx, gy - baseY);
      const pocketDot =
        ((c.x - sx) * (pk.x - c.x) + (c.y - baseY) * (pk.y - c.y)) /
        ((Math.hypot(c.x - sx, c.y - baseY) || 1) * len);
      const score = pocketDot * 10 - shotDist * 2 + (c.kind === 'queen' ? 1.5 : 0);
      if (score > best.score) {
        best = {
          strikerX: sx,
          aimAngle: angle + (Math.random() - 0.5) * 0.04,
          power: Math.min(0.92, Math.max(0.55, 0.52 + shotDist * 0.3)),
          score,
        };
      }
    }
  }

  return { strikerX: best.strikerX, aimAngle: best.aimAngle, power: best.power };
}
