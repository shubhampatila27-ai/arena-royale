import React, { useEffect, useRef, useState } from 'react';
import { RoomState, SEAT_PALETTE, SnakesState } from '@shared/types';
import { getTempleTileCoord } from '@shared/engines/snakesEngine';
import { sfx } from '../../audio/sfx';

interface SnakesBoardProps {
  room: RoomState;
  state: SnakesState;
  mySeatIndex: number;
  onAction: (action: Record<string, unknown>) => void;
}

const DIE_PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.28, 0.28], [0.72, 0.72]],
  3: [[0.26, 0.26], [0.5, 0.5], [0.74, 0.74]],
  4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
  5: [[0.26, 0.26], [0.74, 0.26], [0.5, 0.5], [0.26, 0.74], [0.74, 0.74]],
  6: [[0.28, 0.22], [0.72, 0.22], [0.28, 0.5], [0.72, 0.5], [0.28, 0.78], [0.72, 0.78]],
};

export const SnakesBoard: React.FC<SnakesBoardProps> = ({ room, state, mySeatIndex, onAction }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rolling, setRolling] = useState(false);
  // Smooth animated visual tile per seat for hopping, ladder rocket climbs & snake slides
  const visualPosRef = useRef<Record<number, number>>({});

  const isMyTurn = room.status === 'playing' && (room.mode === 'pass_and_play' || room.activeSeat === mySeatIndex);
  const activeSeat = room.activeSeat;
  const charges = state.powerUpCharges[activeSeat] ?? { lucky_roll: 0, shield: 0, speed_x2: 0 };

  // Play contextual SFX when ladder/snake events arrive
  useEffect(() => {
    if (!state.lastEvent) return;
    if (Date.now() - state.lastEvent.ts > 2000) return;
    if (state.lastEvent.type === 'ladder') sfx.playLadderRocket();
    else if (state.lastEvent.type === 'snake') sfx.playSnakeSlide();
    else if (state.lastEvent.type === 'win') sfx.playVictory();
    else sfx.playHop();
  }, [state.lastEvent]);

  const handleRoll = () => {
    if (!isMyTurn || state.phase !== 'roll') return;
    sfx.playDiceRoll();
    setRolling(true);
    setTimeout(() => setRolling(false), 380);
    onAction({ type: 'roll' });
  };

  useEffect(() => {
    let raf = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const render = (time: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(280, rect.width);
      const h = Math.max(330, rect.height);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // 1. Sky Amphitheater, Floating Islands & Cascading Waterfalls Backdrop
      drawWorldTourBackdrop(ctx, w, h, time);

      // 2. Stepped 3D Stone-Temple Mountain (drawn top-down by tier so lower tiers overlap cleanly)
      for (let tier = 9; tier >= 0; tier--) {
        for (let col = 0; col < 10; col++) {
          const rawCol = tier % 2 === 0 ? col : 9 - col;
          const tile = tier * 10 + rawCol + 1;
          const pt = getTempleTileCoord(tile);
          const sx = pt.x * w;
          const sy = pt.y * h;
          const tileW = (w * 0.088) * (1 - (tier / 9) * 0.36);
          const tileH = h * 0.044;
          const isShield = state.shieldTiles.includes(tile);
          drawStoneTempleTile(ctx, sx, sy, tileW, tileH, tile, isShield, time);
        }
      }

      // 3. Summit Golden Temple + Trophy + Crown + Fireworks above Tile 100
      const summit = getTempleTileCoord(100);
      drawSummitTemple(ctx, summit.x * w, summit.y * h - 22, w * 0.14, time);

      // 4. Glowing Golden Wooden Ladders
      for (const ladder of state.ladders) {
        const a = getTempleTileCoord(ladder.from);
        const b = getTempleTileCoord(ladder.to);
        const isHero = ladder.from === 38;
        drawGoldenLadder(ctx, a.x * w, a.y * h, b.x * w, b.y * h, isHero, time);
      }

      // 5. Coiled Crowned 3D Snakes
      for (const snake of state.snakes) {
        const head = getTempleTileCoord(snake.from);
        const tail = getTempleTileCoord(snake.to);
        drawCrowned3DSnake(ctx, head.x * w, head.y * h, tail.x * w, tail.y * h, snake.color, time);
      }

      // 6. Fiery Rocket Trail on recent Ladder Climb!
      if (state.lastEvent && state.lastEvent.type === 'ladder' && Date.now() - state.lastEvent.ts < 2200) {
        const fromPt = getTempleTileCoord(state.lastEvent.from);
        const toPt = getTempleTileCoord(state.lastEvent.to);
        drawRocketFlameTrail(ctx, fromPt.x * w, fromPt.y * h, toPt.x * w, toPt.y * h, time);
      }

      // 7. Smoothly Animated Player Runners (2 to 6 players)
      for (const p of room.players) {
        const targetTile = state.positions[p.seatIndex] ?? 1;
        const prev = visualPosRef.current[p.seatIndex] ?? targetTile;
        const nextVis = Math.abs(targetTile - prev) < 0.08 ? targetTile : prev + (targetTile - prev) * 0.14;
        visualPosRef.current[p.seatIndex] = nextVis;

        const baseIdx = Math.max(1, Math.min(100, Math.floor(nextVis)));
        const nextIdx = Math.max(1, Math.min(100, Math.ceil(nextVis)));
        const frac = nextVis - baseIdx;
        const p1 = getTempleTileCoord(baseIdx);
        const p2 = getTempleTileCoord(nextIdx);

        const offsetAngle = (p.seatIndex * Math.PI * 2) / Math.max(1, room.players.length);
        const jitterX = Math.cos(offsetAngle) * 7;
        const jitterY = Math.sin(offsetAngle) * 3;
        const px = (p1.x + (p2.x - p1.x) * frac) * w + jitterX;
        const py = (p1.y + (p2.y - p1.y) * frac) * h - Math.sin(frac * Math.PI) * 10 + jitterY;

        drawRunnerPawn(
          ctx,
          px,
          py,
          SEAT_PALETTE[p.seatIndex % SEAT_PALETTE.length].hex,
          !!state.shieldedSeats[p.seatIndex],
          p.seatIndex === activeSeat,
          time
        );
      }

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [state, room.players, activeSeat]);

  const d1 = state.diceValues?.[0] ?? 6;
  const d2 = state.diceValues?.[1] ?? 6;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, justifyContent: 'space-between' }}>
      {/* 3D Isometric Temple Mountain Canvas */}
      <div style={{ position: 'relative', width: '100%', flex: 1, minHeight: 315, maxHeight: 420 }}>
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', display: 'block' }}
        />

        {/* Floating Twin Golden Dice + ROLL 6! EXTRA TURN! Banner */}
        <div
          style={{
            position: 'absolute',
            bottom: 6,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 4,
            pointerEvents: 'none',
          }}
        >
          <div style={{ display: 'flex', gap: 10 }}>
            {[d1, d2].map((val, idx) => (
              <div
                key={idx}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: 'linear-gradient(145deg, #fff7c2 0%, #facc15 50%, #b45309 100%)',
                  border: '2px solid #fef9c3',
                  boxShadow: '0 0 18px rgba(250, 204, 21, 0.85), 0 4px 10px rgba(0,0,0,0.6)',
                  position: 'relative',
                  transform: rolling
                    ? `rotate(${idx === 0 ? -28 : 28}deg) scale(1.14)`
                    : `rotate(${idx === 0 ? -12 : 10}deg)`,
                  transition: 'transform 0.16s ease',
                }}
              >
                {(DIE_PIPS[val] ?? DIE_PIPS[6]).map(([px, py], i) => (
                  <span
                    key={i}
                    style={{
                      position: 'absolute',
                      left: `${px * 100}%`,
                      top: `${py * 100}%`,
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: '#271202',
                      transform: 'translate(-50%, -50%)',
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
          {state.extraTurnBanner && (
            <div className="extra-turn-banner">🎲🔥 {state.extraTurnBanner}</div>
          )}
        </div>
      </div>

      {/* Bottom Controls Dock: LUCKY ROLL | TAP TO ROLL | SHIELD | SPEED x2 */}
      <div className="controls-dock">
        <button
          type="button"
          className={`powerup-btn ${state.activePowerUp === 'lucky_roll' ? 'armed' : ''}`}
          disabled={!room.powerUpsEnabled || !isMyTurn || charges.lucky_roll <= 0}
          onClick={() => {
            sfx.playClick();
            onAction({ type: 'powerup', key: 'lucky_roll' });
          }}
        >
          <div className="powerup-icon-orb" style={{ background: 'radial-gradient(circle, #f59e0b, #9a3412)' }}>
            🎲
            <span className="powerup-count">{charges.lucky_roll}</span>
          </div>
          <span>LUCKY ROLL</span>
        </button>

        <button
          type="button"
          className="gold-cta-btn"
          disabled={!isMyTurn}
          onClick={handleRoll}
        >
          <span style={{ fontSize: 18, lineHeight: 1 }}>🥃</span>
          <span>TAP TO ROLL</span>
        </button>

        <button
          type="button"
          className={`powerup-btn ${state.activePowerUp === 'shield' || state.shieldedSeats[activeSeat] ? 'armed' : ''}`}
          disabled={!room.powerUpsEnabled || !isMyTurn || charges.shield <= 0}
          onClick={() => {
            sfx.playClick();
            onAction({ type: 'powerup', key: 'shield' });
          }}
        >
          <div className="powerup-icon-orb" style={{ background: 'radial-gradient(circle, #38bdf8, #0369a1)' }}>
            🛡️
            <span className="powerup-count">{charges.shield}</span>
          </div>
          <span>SHIELD</span>
        </button>

        <button
          type="button"
          className={`powerup-btn ${state.activePowerUp === 'speed_x2' ? 'armed' : ''}`}
          disabled={!room.powerUpsEnabled || !isMyTurn || charges.speed_x2 <= 0}
          onClick={() => {
            sfx.playClick();
            onAction({ type: 'powerup', key: 'speed_x2' });
          }}
        >
          <div className="powerup-icon-orb" style={{ background: 'radial-gradient(circle, #22c55e, #15803d)' }}>
            🚀
            <span className="powerup-count">{charges.speed_x2}</span>
          </div>
          <span>SPEED x2</span>
        </button>
      </div>
    </div>
  );
};

// --- 3D Isometric World Tour Temple Canvas Renderers ---

function drawWorldTourBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, time: number) {
  // Classical Amphitheater Arches (left & right)
  ctx.save();
  ctx.fillStyle = 'rgba(214, 188, 148, 0.34)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.16);
  ctx.lineTo(w * 0.25, h * 0.24);
  ctx.lineTo(w * 0.22, h * 0.45);
  ctx.lineTo(0, h * 0.42);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(w, h * 0.16);
  ctx.lineTo(w * 0.75, h * 0.24);
  ctx.lineTo(w * 0.78, h * 0.45);
  ctx.lineTo(w, h * 0.42);
  ctx.closePath();
  ctx.fill();

  // Floating Sky Island (top-left)
  const bob = Math.sin(time * 0.002) * 3;
  ctx.fillStyle = '#927b5c';
  ctx.beginPath();
  ctx.moveTo(w * 0.16, h * 0.12 + bob);
  ctx.lineTo(w * 0.27, h * 0.12 + bob);
  ctx.lineTo(w * 0.215, h * 0.21 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(w * 0.16, h * 0.11 + bob, w * 0.11, 5);

  // Cascading Animated Waterfalls (left & right cliffs + bottom canyon)
  const waterOffset = (time * 0.04) % 16;
  const drawWaterfall = (x: number, y: number, ww: number, wh: number) => {
    const grad = ctx.createLinearGradient(x, y, x, y + wh);
    grad.addColorStop(0, 'rgba(125, 211, 252, 0.85)');
    grad.addColorStop(0.7, 'rgba(56, 189, 248, 0.72)');
    grad.addColorStop(1, 'rgba(224, 242, 254, 0.05)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, ww, wh);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1.5;
    for (let s = 0; s < 3; s++) {
      ctx.beginPath();
      ctx.moveTo(x + ww * (0.25 + s * 0.25), y + ((waterOffset + s * 5) % 16));
      ctx.lineTo(x + ww * (0.25 + s * 0.25), y + wh * 0.85);
      ctx.stroke();
    }
  };
  drawWaterfall(w * 0.05, h * 0.36, w * 0.065, h * 0.22);
  drawWaterfall(w * 0.88, h * 0.36, w * 0.065, h * 0.22);
  drawWaterfall(w * 0.73, h * 0.73, w * 0.08, h * 0.22);

  // Dark mossy mountain cliff foundation behind steps
  const mtnGrad = ctx.createLinearGradient(w / 2, h * 0.24, w / 2, h * 0.94);
  mtnGrad.addColorStop(0, '#5c4b37');
  mtnGrad.addColorStop(0.55, '#423526');
  mtnGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = mtnGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.21);
  ctx.lineTo(w * 0.95, h * 0.86);
  ctx.lineTo(w * 0.5, h * 0.96);
  ctx.lineTo(w * 0.05, h * 0.86);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStoneTempleTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tw: number,
  th: number,
  tile: number,
  isShield: boolean,
  time: number
) {
  ctx.save();
  const isGold = tile === 1 || tile === 100 || tile % 10 === 0 || tile === 38 || tile === 62;
  const isGreen = tile % 11 === 0 || tile === 36 || tile === 60 || tile === 85;
  const depth = 9;

  // 3D Extruded Stone Front Wall
  ctx.fillStyle = isGold ? '#78480a' : isGreen ? '#166534' : '#574736';
  ctx.fillRect(x - tw / 2, y, tw, th / 2 + depth);

  // Top Face
  const topGrad = ctx.createLinearGradient(x - tw / 2, y - th / 2, x + tw / 2, y + th / 2);
  if (isShield) {
    topGrad.addColorStop(0, '#7dd3fc');
    topGrad.addColorStop(1, '#0284c7');
  } else if (isGold) {
    topGrad.addColorStop(0, '#fef08a');
    topGrad.addColorStop(1, '#d97706');
  } else if (isGreen) {
    topGrad.addColorStop(0, '#86efac');
    topGrad.addColorStop(1, '#16a34a');
  } else {
    topGrad.addColorStop(0, '#e5d4b7');
    topGrad.addColorStop(1, '#a89274');
  }

  ctx.fillStyle = topGrad;
  ctx.fillRect(x - tw / 2, y - th / 2, tw, th);
  ctx.strokeStyle = isGold ? '#fef9c3' : 'rgba(30, 20, 10, 0.55)';
  ctx.lineWidth = isGold ? 1.4 : 0.9;
  ctx.strokeRect(x - tw / 2, y - th / 2, tw, th);

  if (isShield) {
    // Glowing 3D Shield Emblem on Tile!
    ctx.fillStyle = '#e0f2fe';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 8 + Math.sin(time * 0.006) * 3;
    ctx.font = `900 ${Math.max(9, Math.round(tw * 0.45))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🛡️', x, y - 1);
  } else {
    ctx.fillStyle = isGold ? '#3f1d02' : isGreen ? '#052e16' : '#292017';
    ctx.font = `900 ${Math.max(8, Math.round(tw * 0.38))}px Chakra Petch, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(tile), x, y);
  }
  ctx.restore();
}

function drawSummitTemple(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, time: number) {
  ctx.save();
  // Fireworks behind temple
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + time * 0.0012;
    const rad = size * 0.55 + ((time * 0.025 + i * 9) % (size * 0.7));
    ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#f472b6';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * rad, cy - size * 0.35 + Math.sin(a) * rad * 0.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Temple Pedestal & Columns
  ctx.fillStyle = '#fde68a';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.4;
  ctx.fillRect(cx - size * 0.65, cy, size * 1.3, size * 0.22);
  for (let c = -2; c <= 2; c++) {
    ctx.fillRect(cx + c * size * 0.26 - 3, cy - size * 0.52, 6, size * 0.52);
  }
  // Golden Pediment Roof
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.76, cy - size * 0.52);
  ctx.lineTo(cx, cy - size * 0.92);
  ctx.lineTo(cx + size * 0.76, cy - size * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Golden Trophy & Crown
  ctx.font = `${Math.round(size * 0.52)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🏆', cx, cy - size * 0.22);
  ctx.fillText('👑', cx, cy - size * 1.08);
  ctx.restore();
}

function drawGoldenLadder(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  isHero: boolean,
  time: number
) {
  ctx.save();
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (isHero ? 8 : 5.5);
  const ny = (dx / len) * (isHero ? 8 : 5.5);

  if (isHero) {
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 12 + Math.sin(time * 0.008) * 4;
  }

  // Rails
  ctx.strokeStyle = isHero ? '#fde047' : '#d99b26';
  ctx.lineWidth = isHero ? 3.8 : 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1 + nx, y1 + ny);
  ctx.lineTo(x2 + nx, y2 + ny);
  ctx.moveTo(x1 - nx, y1 - ny);
  ctx.lineTo(x2 - nx, y2 - ny);
  ctx.stroke();

  // Rungs
  const rungs = Math.max(4, Math.floor(len / 13));
  ctx.lineWidth = isHero ? 2.6 : 1.8;
  for (let i = 1; i < rungs; i++) {
    const t = i / rungs;
    const rx = x1 + dx * t;
    const ry = y1 + dy * t;
    ctx.beginPath();
    ctx.moveTo(rx + nx, ry + ny);
    ctx.lineTo(rx - nx, ry - ny);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCrowned3DSnake(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  tx: number,
  ty: number,
  colorName: 'emerald' | 'ruby' | 'gold' | 'violet',
  time: number
) {
  const palette = {
    emerald: { main: '#10b981', dark: '#064e3b', belly: '#a7f3d0' },
    ruby: { main: '#ef4444', dark: '#7f1d1d', belly: '#fecaca' },
    gold: { main: '#eab308', dark: '#713f12', belly: '#fef08a' },
    violet: { main: '#a855f7', dark: '#4c1d95', belly: '#e9d5ff' },
  }[colorName];

  ctx.save();
  const sway = Math.sin(time * 0.004 + hx) * 4;
  const c1x = hx + (tx - hx) * 0.35 + 30 + sway;
  const c1y = hy + (ty - hy) * 0.25;
  const c2x = hx + (tx - hx) * 0.65 - 30 - sway;
  const c2y = hy + (ty - hy) * 0.75;

  // Shadow
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hx, hy + 4);
  ctx.bezierCurveTo(c1x, c1y + 4, c2x, c2y + 4, tx, ty + 4);
  ctx.stroke();

  // Outer scaled snake body
  ctx.strokeStyle = palette.dark;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tx, ty);
  ctx.stroke();

  ctx.strokeStyle = palette.main;
  ctx.lineWidth = 7.5;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tx, ty);
  ctx.stroke();

  // Dotted belly sheen
  ctx.strokeStyle = palette.belly;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);

  // Expressive 3D Snake Head + Forked Tongue + Mini Gold Crown!
  ctx.fillStyle = palette.main;
  ctx.strokeStyle = palette.dark;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(hx, hy, 9, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Eyes
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(hx - 3, hy - 2, 2.3, 0, Math.PI * 2);
  ctx.arc(hx + 3, hy - 2, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(hx - 3, hy - 2, 1.1, 0, Math.PI * 2);
  ctx.arc(hx + 3, hy - 2, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Forked red tongue
  ctx.strokeStyle = '#fb7185';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(hx, hy + 6);
  ctx.lineTo(hx, hy + 12);
  ctx.lineTo(hx - 3, hy + 15);
  ctx.moveTo(hx, hy + 12);
  ctx.lineTo(hx + 3, hy + 15);
  ctx.stroke();

  // Miniature Gold Crown on Snake Head
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(hx - 5, hy - 7);
  ctx.lineTo(hx - 4, hy - 13);
  ctx.lineTo(hx, hy - 10);
  ctx.lineTo(hx + 4, hy - 13);
  ctx.lineTo(hx + 5, hy - 7);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawRocketFlameTrail(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  time: number
) {
  ctx.save();
  const grad = ctx.createLinearGradient(x1, y1, x2, y2);
  grad.addColorStop(0, 'rgba(239, 68, 68, 0.15)');
  grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.85)');
  grad.addColorStop(1, '#fef08a');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 10 + Math.sin(time * 0.03) * 3;
  ctx.lineCap = 'round';
  ctx.shadowColor = '#f97316';
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function drawRunnerPawn(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  shielded: boolean,
  isActive: boolean,
  time: number
) {
  ctx.save();
  const hop = isActive ? Math.abs(Math.sin(time * 0.008)) * 5 : 0;
  const py = y - hop;

  if (isActive) {
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 7.5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body
  ctx.fillStyle = color;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x - 5.5, py - 15, 11, 14, 5);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.beginPath();
  ctx.arc(x, py - 19, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (shielded) {
    ctx.strokeStyle = '#7dd3fc';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, py - 12, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
