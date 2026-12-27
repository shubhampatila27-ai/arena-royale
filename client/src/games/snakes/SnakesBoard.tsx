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

const LeatherDiceCupIcon: React.FC = () => (
  <svg width="24" height="22" viewBox="0 0 32 28" aria-hidden="true" style={{ filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.45))' }}>
    <defs>
      <linearGradient id="snCupLeather" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#c27438" />
        <stop offset="55%" stopColor="#7c3a14" />
        <stop offset="100%" stopColor="#431c06" />
      </linearGradient>
    </defs>
    <path d="M 6 6 L 26 6 L 23 24 C 22.5 26, 9.5 26, 9 24 Z" fill="url(#snCupLeather)" stroke="#fef08a" strokeWidth="1.4" />
    <ellipse cx="16" cy="6" rx="10" ry="3.2" fill="#2e1104" stroke="#facc15" strokeWidth="1.4" />
    <path d="M 9 11 L 23 11" stroke="#fde047" strokeWidth="1" strokeDasharray="2 2" opacity="0.8" />
  </svg>
);

export const SnakesBoard: React.FC<SnakesBoardProps> = ({ room, state, mySeatIndex, onAction }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rolling, setRolling] = useState(false);
  const visualPosRef = useRef<Record<number, number>>({});

  const isMyTurn = room.status === 'playing' && (room.mode === 'pass_and_play' || room.activeSeat === mySeatIndex);
  const activeSeat = room.activeSeat;
  const charges = state.powerUpCharges[activeSeat] ?? { lucky_roll: 0, shield: 0, speed_x2: 0 };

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
      const w = Math.max(260, rect.width);
      const h = Math.max(340, rect.height);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // 1. Sculpted 3D Mossy Stone Mountain Base Silhouette (transparent around edges so painted amphitheater & waterfalls shine through!)
      drawMountainFoundation(ctx, w, h);

      // 2. Centered Golden Classical Summit Temple + Trophy + Crown + Fireworks directly above Top Tier!
      drawSummitTemple(ctx, w * 0.5, h * 0.13, Math.min(w, h) * 0.15, time);

      // 3. Strictly Non-Overlapping 10x10 Stepped Stone-Temple Tiles (drawn top-down so 3D front walls layer cleanly)
      for (let tier = 9; tier >= 0; tier--) {
        const progressUp = tier / 9;
        const widthFactor = 1.0 - progressUp * 0.24;
        const tileW = (w * 0.084) * widthFactor;
        const tileH = h * 0.048;

        for (let col = 0; col < 10; col++) {
          const rawCol = tier % 2 === 0 ? col : 9 - col;
          const tile = tier * 10 + rawCol + 1;
          const pt = getTempleTileCoord(tile);
          const isShield = state.shieldTiles.includes(tile);
          drawStoneTempleTile(ctx, pt.x * w, pt.y * h, tileW, tileH, tile, isShield, time);
        }
      }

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

      // 6. Fiery Rocket Trail on Ladder Climb!
      if (state.lastEvent && state.lastEvent.type === 'ladder' && Date.now() - state.lastEvent.ts < 2200) {
        const fromPt = getTempleTileCoord(state.lastEvent.from);
        const toPt = getTempleTileCoord(state.lastEvent.to);
        drawRocketFlameTrail(ctx, fromPt.x * w, fromPt.y * h, toPt.x * w, toPt.y * h, time);
      }

      // 7. Smoothly Animated Player Runners (neatly offset so tile numbers stay readable!)
      const tileStack = new Map<number, number>();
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

        const stackIdx = tileStack.get(baseIdx) ?? 0;
        tileStack.set(baseIdx, stackIdx + 1);
        const jitterX = (stackIdx - (room.players.length > 2 ? 0.8 : 0.3)) * 6;
        const px = (p1.x + (p2.x - p1.x) * frac) * w + jitterX;
        const py = (p1.y + (p2.y - p1.y) * frac) * h - Math.sin(frac * Math.PI) * 9 - 2;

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
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, minHeight: 0, justifyContent: 'space-between' }}>
      {/* 3D Stepped Temple Mountain Canvas filling the entire middle stage cleanly! */}
      <div style={{ position: 'relative', width: '100%', flex: 1, minHeight: 0 }}>
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      </div>

      {/* Compact Twin Golden Dice & Extra-Turn Tray directly above Controls (no empty gap!) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          padding: '2px 8px 4px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          {[d1, d2].map((val, idx) => (
            <div
              key={idx}
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                background: 'linear-gradient(145deg, #fff7c2 0%, #facc15 50%, #b45309 100%)',
                border: '2px solid #fef9c3',
                boxShadow: '0 0 14px rgba(250, 204, 21, 0.8), 0 4px 10px rgba(0,0,0,0.6)',
                position: 'relative',
                transform: rolling
                  ? `rotate(${idx === 0 ? -24 : 24}deg) scale(1.12)`
                  : `rotate(${idx === 0 ? -9 : 8}deg)`,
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
                    width: 5.5,
                    height: 5.5,
                    borderRadius: '50%',
                    background: '#271202',
                    transform: 'translate(-50%, -50%)',
                  }}
                />
              ))}
            </div>
          ))}
        </div>

        {state.extraTurnBanner ? (
          <div className="extra-turn-banner">🎲🔥 {state.extraTurnBanner}</div>
        ) : (
          <div
            style={{
              padding: '4px 10px',
              borderRadius: 999,
              background: 'rgba(8, 20, 46, 0.88)',
              border: '1px solid rgba(250, 204, 21, 0.45)',
              fontSize: 11,
              fontWeight: 800,
              color: '#fef08a',
            }}
          >
            {state.totalRoll !== null ? `ROLLED ${state.totalRoll} (${d1} + ${d2})` : 'RACE TO TEMPLE 100!'}
          </div>
        )}
      </div>

      {/* Bottom Controls Dock: LUCKY ROLL | TAP TO ROLL (Leather Cup) | SHIELD | SPEED x2 */}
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

        <button type="button" className="gold-cta-btn" disabled={!isMyTurn} onClick={handleRoll}>
          <LeatherDiceCupIcon />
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

// --- 3D Stepped Stone-Temple Pyramid Renderers ---

function drawMountainFoundation(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  const grad = ctx.createLinearGradient(w * 0.5, h * 0.16, w * 0.5, h * 0.94);
  grad.addColorStop(0, 'rgba(104, 83, 56, 0.92)');
  grad.addColorStop(0.6, 'rgba(68, 52, 34, 0.96)');
  grad.addColorStop(1, 'rgba(22, 33, 54, 0.95)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, h * 0.18);
  ctx.lineTo(w * 0.86, h * 0.18);
  ctx.lineTo(w * 0.97, h * 0.92);
  ctx.lineTo(w * 0.03, h * 0.92);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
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
  const isGreen = tile === 4 || tile === 25 || tile === 36 || tile === 60 || tile === 85;
  const depth = 5;

  // 3D Stone Front Lip (compact so it NEVER occludes the row below!)
  ctx.fillStyle = isGold ? '#78480a' : isGreen ? '#14532d' : '#4a3a2a';
  ctx.fillRect(x - tw / 2, y + th / 2 - 1, tw, depth);

  // Beveled Top Tile Face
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
    topGrad.addColorStop(0, '#efe1c6');
    topGrad.addColorStop(1, '#b8a080');
  }

  ctx.fillStyle = topGrad;
  ctx.fillRect(x - tw / 2, y - th / 2, tw, th);
  ctx.strokeStyle = isGold ? '#fef9c3' : 'rgba(40, 26, 12, 0.6)';
  ctx.lineWidth = isGold ? 1.3 : 0.85;
  ctx.strokeRect(x - tw / 2, y - th / 2, tw, th);

  if (isShield) {
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 6 + Math.sin(time * 0.006) * 2;
    ctx.font = `${Math.max(10, Math.round(tw * 0.44))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🛡️', x, y);
  } else {
    ctx.fillStyle = isGold ? '#3b1901' : isGreen ? '#052e16' : '#241a10';
    ctx.font = `900 ${Math.max(8.5, Math.round(tw * 0.42))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(tile), x, y + 0.5);
  }
  ctx.restore();
}

function drawSummitTemple(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, time: number) {
  ctx.save();
  // Animated Fireworks around Summit Temple
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + time * 0.0014;
    const rad = size * 0.55 + ((time * 0.025 + i * 9) % (size * 0.85));
    ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#f472b6';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * rad, cy - size * 0.2 + Math.sin(a) * rad * 0.45, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Golden Classical Temple Pedestal & Columns
  ctx.fillStyle = '#fde68a';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.4;
  ctx.fillRect(cx - size * 0.78, cy + size * 0.05, size * 1.56, size * 0.22);
  ctx.strokeRect(cx - size * 0.78, cy + size * 0.05, size * 1.56, size * 0.22);

  for (let c = -2; c <= 2; c++) {
    ctx.fillRect(cx + c * size * 0.28 - 3, cy - size * 0.44, 6, size * 0.49);
  }
  // Golden Pediment Roof
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.88, cy - size * 0.44);
  ctx.lineTo(cx, cy - size * 0.85);
  ctx.lineTo(cx + size * 0.88, cy - size * 0.44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Trophy & Royal Crown
  ctx.font = `${Math.round(size * 0.48)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🏆', cx, cy - size * 0.16);
  ctx.fillText('👑', cx, cy - size * 0.98);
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
  const nx = (-dy / len) * (isHero ? 6.5 : 4.5);
  const ny = (dx / len) * (isHero ? 6.5 : 4.5);

  if (isHero) {
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 10 + Math.sin(time * 0.008) * 3;
  }

  ctx.strokeStyle = isHero ? '#fde047' : 'rgba(245, 194, 66, 0.92)';
  ctx.lineWidth = isHero ? 3.2 : 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1 + nx, y1 + ny);
  ctx.lineTo(x2 + nx, y2 + ny);
  ctx.moveTo(x1 - nx, y1 - ny);
  ctx.lineTo(x2 - nx, y2 - ny);
  ctx.stroke();

  const rungs = Math.max(4, Math.floor(len / 12));
  ctx.lineWidth = isHero ? 2.2 : 1.5;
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
  const sway = Math.sin(time * 0.004 + hx) * 3;
  const c1x = hx + (tx - hx) * 0.35 + 22 + sway;
  const c1y = hy + (ty - hy) * 0.25;
  const c2x = hx + (tx - hx) * 0.65 - 22 - sway;
  const c2y = hy + (ty - hy) * 0.75;

  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 8.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hx, hy + 3);
  ctx.bezierCurveTo(c1x, c1y + 3, c2x, c2y + 3, tx, ty + 3);
  ctx.stroke();

  ctx.strokeStyle = palette.dark;
  ctx.lineWidth = 8.5;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tx, ty);
  ctx.stroke();

  ctx.strokeStyle = palette.main;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tx, ty);
  ctx.stroke();

  ctx.strokeStyle = palette.belly;
  ctx.lineWidth = 2;
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);

  // Snake Head + Eyes + Crown
  ctx.fillStyle = palette.main;
  ctx.strokeStyle = palette.dark;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(hx, hy, 7.5, 5.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(hx - 2.5, hy - 1.5, 1.9, 0, Math.PI * 2);
  ctx.arc(hx + 2.5, hy - 1.5, 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(hx - 2.5, hy - 1.5, 0.9, 0, Math.PI * 2);
  ctx.arc(hx + 2.5, hy - 1.5, 0.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(hx - 4, hy - 5.5);
  ctx.lineTo(hx - 3, hy - 10.5);
  ctx.lineTo(hx, hy - 8);
  ctx.lineTo(hx + 3, hy - 10.5);
  ctx.lineTo(hx + 4, hy - 5.5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawRocketFlameTrail(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, time: number) {
  ctx.save();
  const grad = ctx.createLinearGradient(x1, y1, x2, y2);
  grad.addColorStop(0, 'rgba(239, 68, 68, 0.15)');
  grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.88)');
  grad.addColorStop(1, '#fef08a');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 8 + Math.sin(time * 0.03) * 2.5;
  ctx.lineCap = 'round';
  ctx.shadowColor = '#f97316';
  ctx.shadowBlur = 14;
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
  const hop = isActive ? Math.abs(Math.sin(time * 0.008)) * 4 : 0;
  const py = y - hop;

  if (isActive) {
    ctx.beginPath();
    ctx.arc(x, y, 9.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(x, y + 1.5, 6, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x - 4.2, py - 11.5, 8.4, 11, 4);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, py - 14.5, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (shielded) {
    ctx.strokeStyle = '#7dd3fc';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(x, py - 9, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
