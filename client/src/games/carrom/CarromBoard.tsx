import React, { useEffect, useRef, useState } from 'react';
import { CarromPiece, CarromState, RoomState } from '@shared/types';
import {
  BOARD_LIMIT,
  computeCarromAimPreview,
  getBaselineYForSeat,
  POCKET_RADIUS,
  POCKETS,
  stepCarromPhysics,
} from '@shared/engines/carromPhysics';
import { sfx } from '../../audio/sfx';

export interface CarromShotFx {
  seatIndex: number;
  strikerX: number;
  aimAngle: number;
  power: number;
  shotBoost: boolean;
  preShotPieces: CarromPiece[];
  ts: number;
}

interface CarromBoardProps {
  room: RoomState;
  state: CarromState;
  mySeatIndex: number;
  latestShotFx: CarromShotFx | null;
  liveAim: { seatIndex: number; strikerX: number; aimAngle: number; power: number } | null;
  onAction: (action: Record<string, unknown>) => void;
}

export const CarromBoard: React.FC<CarromBoardProps> = ({
  room,
  state,
  mySeatIndex,
  latestShotFx,
  liveAim,
  onAction,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isMyTurn = room.status === 'playing' && (room.mode === 'pass_and_play' || room.activeSeat === mySeatIndex);
  const activeSeat = room.activeSeat;
  const baseY = getBaselineYForSeat(activeSeat, room.players.length);

  const [strikerX, setStrikerX] = useState(state.strikerX);
  const [aimAngle, setAimAngle] = useState(baseY > 0 ? -Math.PI / 2 : Math.PI / 2);
  const [power, setPower] = useState(0.74);
  const [isAnimatingShot, setIsAnimatingShot] = useState(false);

  const simPiecesRef = useRef<CarromPiece[] | null>(null);
  const pocketSparksRef = useRef<{ x: number; y: number; ts: number }[]>([]);
  const lastShotTsRef = useRef<number>(0);
  const aimEmitThrottleRef = useRef<number>(0);

  // Sync baseline when active turn changes
  useEffect(() => {
    setStrikerX(0);
    setAimAngle(baseY > 0 ? -Math.PI / 2 : Math.PI / 2);
  }, [activeSeat, baseY]);

  // Apply opponent's live aim updates when it's not our turn
  useEffect(() => {
    if (!isMyTurn && liveAim && liveAim.seatIndex === activeSeat) {
      setStrikerX(liveAim.strikerX);
      setAimAngle(liveAim.aimAngle);
      setPower(liveAim.power);
    }
  }, [liveAim, isMyTurn, activeSeat]);

  // Trigger 60fps local physics playback whenever a shot arrives
  useEffect(() => {
    if (!latestShotFx || latestShotFx.ts === lastShotTsRef.current) return;
    lastShotTsRef.current = latestShotFx.ts;

    const pieces = latestShotFx.preShotPieces.map((p) => ({ ...p }));
    const striker = pieces.find((p) => p.kind === 'striker');
    if (striker) {
      striker.pocketed = false;
      striker.x = Math.max(-0.58, Math.min(0.58, latestShotFx.strikerX));
      striker.y = getBaselineYForSeat(latestShotFx.seatIndex, room.players.length);
      const boost = latestShotFx.shotBoost ? 1.32 : 1.0;
      const speed = (0.04 + Math.max(0.1, Math.min(1, latestShotFx.power)) * 0.115) * boost;
      striker.vx = Math.cos(latestShotFx.aimAngle) * speed;
      striker.vy = Math.sin(latestShotFx.aimAngle) * speed;
    }

    sfx.playCarromStrike();
    simPiecesRef.current = pieces;
    setIsAnimatingShot(true);
  }, [latestShotFx, room.players.length]);

  const emitAimUpdate = (nx: number, na: number, np: number) => {
    const now = Date.now();
    if (now - aimEmitThrottleRef.current > 65) {
      aimEmitThrottleRef.current = now;
      onAction({ type: 'aim_update', strikerX: nx, aimAngle: na, power: np });
    }
  };

  const handleStrike = () => {
    if (!isMyTurn || isAnimatingShot || state.phase !== 'aim') return;
    sfx.playCarromStrike();
    onAction({ type: 'strike', strikerX, aimAngle, power });
  };

  const charges = state.powerUpCharges[activeSeat] ?? { precision_aim: 0, striker_skin: 99, shot_boost: 0 };
  const skin = state.strikerSkins[activeSeat] ?? 'emerald';
  const precisionActive = state.activePowerUp === 'precision_aim';

  const displayPieces = isAnimatingShot && simPiecesRef.current ? simPiecesRef.current : state.pieces;
  const aimPreview = computeCarromAimPreview(displayPieces, strikerX, baseY, aimAngle, precisionActive);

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
      const h = Math.max(260, rect.height);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      // Advance live physics simulation if shot is in motion
      if (simPiecesRef.current) {
        const res = stepCarromPhysics(simPiecesRef.current, 1.35);
        if (res.pocketedThisStep.length > 0) {
          sfx.playPocket();
          for (const pk of res.pocketedThisStep) {
            pocketSparksRef.current.push({ x: pk.x, y: pk.y, ts: Date.now() });
          }
        }
        if (!res.moving) {
          simPiecesRef.current = null;
          setIsAnimatingShot(false);
        }
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const half = Math.min(w, h) * 0.455;
      const toScreen = (x: number, y: number) => ({ x: cx + x * half, y: cy + y * half });

      // 1. Rich Mahogany & Brass-Cornered 3D Wood Carrom Board
      drawCarromWoodBoard(ctx, cx, cy, half);

      // 2. Dotted Neon-Green Aim & Rebound Guide (while aiming)
      const piecesToDraw = simPiecesRef.current ?? state.pieces;
      if (!simPiecesRef.current && state.phase === 'aim') {
        const preview = computeCarromAimPreview(piecesToDraw, strikerX, baseY, aimAngle, precisionActive);
        drawAimTrajectory(ctx, preview, toScreen, time);
      }

      // 3. Draw All Coins & Striker
      for (const p of piecesToDraw) {
        if (p.pocketed) continue;
        const px = p.kind === 'striker' && !simPiecesRef.current ? strikerX : p.x;
        const py = p.kind === 'striker' && !simPiecesRef.current ? baseY : p.y;
        const sc = toScreen(px, py);
        const rad = p.radius * half;
        if (p.kind === 'striker') {
          drawGlowingStriker(ctx, sc.x, sc.y, rad, skin, time);
        } else {
          drawCarromCoin(ctx, sc.x, sc.y, rad, p.kind);
        }
      }

      // 4. Fiery Pocket Impact Sparks!
      const now = Date.now();
      pocketSparksRef.current = pocketSparksRef.current.filter((sp) => now - sp.ts < 900);
      for (const sp of pocketSparksRef.current) {
        const sc = toScreen(sp.x, sp.y);
        const age = (now - sp.ts) / 900;
        drawPocketBurst(ctx, sc.x, sc.y, age);
      }

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [state, strikerX, aimAngle, baseY, skin, precisionActive]);

  // Direct board pointer aiming: tap or drag on the board to aim towards any coin/pocket!
  const handleBoardPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isMyTurn || isAnimatingShot || state.phase !== 'aim') return;
    if (e.buttons !== 1 && e.type === 'pointermove') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const half = Math.min(rect.width, rect.height) * 0.455;
    const nx = (e.clientX - rect.left - rect.width / 2) / half;
    const ny = (e.clientY - rect.top - rect.height / 2) / half;
    const angle = Math.atan2(ny - baseY, nx - strikerX);
    setAimAngle(angle);
    emitAimUpdate(strikerX, angle, power);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, justifyContent: 'space-between' }}>
      {/* Board + Right-Side Vertical Power-Up Stack */}
      <div style={{ position: 'relative', width: '100%', maxWidth: 410, aspectRatio: '1 / 1', margin: '0 auto', padding: '0 8px' }}>
        <canvas
          ref={canvasRef}
          onPointerDown={handleBoardPointer}
          onPointerMove={handleBoardPointer}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            touchAction: 'none',
            cursor: isMyTurn ? 'crosshair' : 'default',
            filter: 'drop-shadow(0 16px 28px rgba(0,0,0,0.8))',
          }}
        />

        {/* Floating AIM & STRIKE! Accuracy Pill */}
        {!isAnimatingShot && isMyTurn && (
          <div
            style={{
              position: 'absolute',
              bottom: 14,
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '4px 12px',
              borderRadius: 999,
              background: 'rgba(6, 18, 42, 0.9)',
              border: '1.5px solid #4ade80',
              boxShadow: '0 0 14px rgba(74, 222, 128, 0.4)',
              textAlign: 'center',
              pointerEvents: 'none',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 900, color: '#fff', lineHeight: 1.1 }}>AIM & STRIKE!</div>
            <div style={{ fontSize: 10, fontWeight: 800, color: '#4ade80' }}>
              {aimPreview.accuracy}% ACCURACY 🎯
            </div>
          </div>
        )}

        {/* Right-Side Power-Ups matching Carrom Star mockup */}
        <div
          style={{
            position: 'absolute',
            right: 8,
            bottom: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            zIndex: 18,
          }}
        >
          <button
            type="button"
            className={`powerup-btn ${precisionActive ? 'armed' : ''}`}
            style={{ minWidth: 56, padding: '4px' }}
            disabled={!room.powerUpsEnabled || !isMyTurn || charges.precision_aim <= 0}
            onClick={() => {
              sfx.playClick();
              onAction({ type: 'powerup', key: 'precision_aim' });
            }}
          >
            <div className="powerup-icon-orb" style={{ width: 28, height: 28, fontSize: 14, background: 'radial-gradient(circle, #38bdf8, #1e3a8a)' }}>
              🎯
              <span className="powerup-count">{charges.precision_aim}</span>
            </div>
            <span style={{ fontSize: 8 }}>PRECISION</span>
          </button>

          <button
            type="button"
            className="powerup-btn"
            style={{ minWidth: 56, padding: '4px' }}
            disabled={!isMyTurn}
            onClick={() => {
              sfx.playClick();
              onAction({ type: 'powerup', key: 'striker_skin' });
            }}
          >
            <div className="powerup-icon-orb" style={{ width: 28, height: 28, fontSize: 14, background: 'radial-gradient(circle, #10b981, #065f46)' }}>
              💠
            </div>
            <span style={{ fontSize: 8 }}>SKIN</span>
          </button>

          <button
            type="button"
            className={`powerup-btn ${state.activePowerUp === 'shot_boost' ? 'armed' : ''}`}
            style={{ minWidth: 56, padding: '4px' }}
            disabled={!room.powerUpsEnabled || !isMyTurn || charges.shot_boost <= 0}
            onClick={() => {
              sfx.playClick();
              onAction({ type: 'powerup', key: 'shot_boost' });
            }}
          >
            <div className="powerup-icon-orb" style={{ width: 28, height: 28, fontSize: 14, background: 'radial-gradient(circle, #f97316, #9a3412)' }}>
              🚀
              <span className="powerup-count">{charges.shot_boost}</span>
            </div>
            <span style={{ fontSize: 8 }}>BOOST</span>
          </button>
        </div>
      </div>

      {/* Bottom Curved AIM & POWER Controls + Golden STRIKE Button */}
      <div
        style={{
          width: '100%',
          padding: '4px 12px 6px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div
          className="gold-panel"
          style={{
            flex: 1,
            borderRadius: 18,
            padding: '8px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, fontWeight: 800, color: '#fde68a' }}>
            <span>SLIDE STRIKER</span>
            <span>AIM ON BOARD</span>
          </div>
          <input
            type="range"
            min={-0.56}
            max={0.56}
            step={0.01}
            value={strikerX}
            disabled={!isMyTurn || isAnimatingShot}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setStrikerX(v);
              emitAimUpdate(v, aimAngle, power);
            }}
            aria-label="Striker Baseline Position"
            style={{ width: '100%', accentColor: '#facc15' }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, fontWeight: 800, color: '#fb923c' }}>
            <span>AIM & POWER</span>
            <span>{Math.round(power * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={1.0}
            step={0.02}
            value={power}
            disabled={!isMyTurn || isAnimatingShot}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setPower(v);
              emitAimUpdate(strikerX, aimAngle, v);
            }}
            aria-label="Shot Power"
            style={{ width: '100%', accentColor: '#f97316' }}
          />
        </div>

        <button
          type="button"
          className="gold-cta-btn"
          style={{ minWidth: 88, height: 82, borderRadius: '50%', fontSize: 14 }}
          disabled={!isMyTurn || isAnimatingShot}
          onClick={handleStrike}
        >
          <span style={{ fontSize: 18 }}>💥</span>
          <span>STRIKE</span>
        </button>
      </div>
    </div>
  );
};

// --- Carrom Board Canvas Renderer ---

function drawCarromWoodBoard(ctx: CanvasRenderingContext2D, cx: number, cy: number, half: number) {
  ctx.save();
  const outer = half * 1.07;

  // Mahogany outer frame with 3D slab depth
  ctx.fillStyle = '#2d1106';
  ctx.beginPath();
  ctx.roundRect(cx - outer, cy - outer + 9, outer * 2, outer * 2, 20);
  ctx.fill();

  const frameGrad = ctx.createLinearGradient(cx - outer, cy - outer, cx + outer, cy + outer);
  frameGrad.addColorStop(0, '#7c3214');
  frameGrad.addColorStop(0.5, '#4b1a09');
  frameGrad.addColorStop(1, '#68260e');
  ctx.fillStyle = frameGrad;
  ctx.beginPath();
  ctx.roundRect(cx - outer, cy - outer, outer * 2, outer * 2, 18);
  ctx.fill();

  // Ornate Brass Corner Plates with Rivets!
  const cornerLen = outer * 0.24;
  const corners = [
    [-1, -1], [1, -1], [-1, 1], [1, 1],
  ];
  for (const [sx, sy] of corners) {
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    const x = sx < 0 ? cx - outer : cx + outer - cornerLen;
    const y = sy < 0 ? cy - outer : cy + outer - cornerLen;
    ctx.roundRect(x, y, cornerLen, cornerLen, 10);
    ctx.fill();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Polished Maple Playing Surface with Wood-Grain Lines
  const playHalf = half * BOARD_LIMIT;
  const woodGrad = ctx.createRadialGradient(cx, cy, playHalf * 0.1, cx, cy, playHalf * 1.35);
  woodGrad.addColorStop(0, '#f3d7a8');
  woodGrad.addColorStop(0.6, '#d9aa70');
  woodGrad.addColorStop(1, '#b68049');
  ctx.fillStyle = woodGrad;
  ctx.beginPath();
  ctx.roundRect(cx - playHalf, cy - playHalf, playHalf * 2, playHalf * 2, 10);
  ctx.fill();

  // Subtle wood grain
  ctx.strokeStyle = 'rgba(120, 62, 18, 0.12)';
  ctx.lineWidth = 1;
  for (let i = -14; i <= 14; i++) {
    const gx = cx + (i / 14) * playHalf;
    ctx.beginPath();
    ctx.moveTo(gx, cy - playHalf);
    ctx.lineTo(gx, cy + playHalf);
    ctx.stroke();
  }

  // Center Red Ornate Mandala Rose
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, half * 0.22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, half * 0.19, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * half * 0.19, cy + Math.sin(a) * half * 0.19);
    ctx.stroke();
  }

  // 4 Baselines with Red Anchor Circles
  const baseDist = half * 0.62;
  const baseSpan = half * 0.56;
  const drawBaseline = (horizontal: boolean, sign: number) => {
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 1.5;
    if (horizontal) {
      const y = cy + sign * baseDist;
      ctx.beginPath();
      ctx.moveTo(cx - baseSpan, y - 8);
      ctx.lineTo(cx + baseSpan, y - 8);
      ctx.moveTo(cx - baseSpan, y + 8);
      ctx.lineTo(cx + baseSpan, y + 8);
      ctx.stroke();
      for (const ex of [-baseSpan, baseSpan]) {
        ctx.fillStyle = '#b91c1c';
        ctx.beginPath();
        ctx.arc(cx + ex, y, 8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const x = cx + sign * baseDist;
      ctx.beginPath();
      ctx.moveTo(x - 8, cy - baseSpan);
      ctx.lineTo(x - 8, cy + baseSpan);
      ctx.moveTo(x + 8, cy - baseSpan);
      ctx.lineTo(x + 8, cy + baseSpan);
      ctx.stroke();
      for (const ey of [-baseSpan, baseSpan]) {
        ctx.fillStyle = '#b91c1c';
        ctx.beginPath();
        ctx.arc(x, cy + ey, 8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  drawBaseline(true, -1);
  drawBaseline(true, 1);
  drawBaseline(false, -1);
  drawBaseline(false, 1);

  // Corner Mesh Net Pockets!
  for (const pk of POCKETS) {
    const px = cx + pk.x * half;
    const py = cy + pk.y * half;
    const pr = POCKET_RADIUS * half;

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();

    // Cross-hatched net mesh lines
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, pr - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(217, 179, 120, 0.45)';
    ctx.lineWidth = 1;
    for (let d = -pr; d <= pr; d += 5) {
      ctx.beginPath();
      ctx.moveTo(px + d, py - pr);
      ctx.lineTo(px + d, py + pr);
      ctx.moveTo(px - pr, py + d);
      ctx.lineTo(px + pr, py + d);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawAimTrajectory(
  ctx: CanvasRenderingContext2D,
  preview: ReturnType<typeof computeCarromAimPreview>,
  toScreen: (x: number, y: number) => { x: number; y: number },
  time: number
) {
  ctx.save();
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 3.2;
  ctx.shadowColor = '#22c55e';
  ctx.shadowBlur = 12;
  ctx.setLineDash([7, 7]);
  ctx.lineDashOffset = -time * 0.04;

  ctx.beginPath();
  preview.points.forEach((p, i) => {
    const s = toScreen(p.x, p.y);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.stroke();

  if (preview.targetBounce) {
    ctx.strokeStyle = '#fde047';
    ctx.shadowColor = '#facc15';
    ctx.beginPath();
    preview.targetBounce.forEach((p, i) => {
      const s = toScreen(p.x, p.y);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    ctx.stroke();
  }
  ctx.restore();
}

function drawCarromCoin(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  kind: 'white' | 'black' | 'queen'
) {
  ctx.save();
  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.arc(x + 2, y + 3, r, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  if (kind === 'white') {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.7, '#e2e8f0');
    grad.addColorStop(1, '#94a3b8');
  } else if (kind === 'black') {
    grad.addColorStop(0, '#475569');
    grad.addColorStop(0.65, '#1e293b');
    grad.addColorStop(1, '#020617');
  } else {
    grad.addColorStop(0, '#fda4af');
    grad.addColorStop(0.55, '#e11d48');
    grad.addColorStop(1, '#881337');
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Carved inner concentric rings
  ctx.strokeStyle = kind === 'white' ? 'rgba(100,116,139,0.5)' : 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.68, 0, Math.PI * 2);
  ctx.stroke();

  if (kind === 'queen') {
    ctx.fillStyle = '#fde047';
    ctx.font = `${Math.round(r * 1.1)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('👑', x, y - r * 0.05);
  }
  ctx.restore();
}

function drawGlowingStriker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  skin: 'emerald' | 'solar' | 'cyber',
  time: number
) {
  const colors = {
    emerald: { glow: '#22c55e', core: '#a7f3d0', mid: '#10b981', rim: '#facc15' },
    solar: { glow: '#f97316', core: '#fef08a', mid: '#ea580c', rim: '#fffbeb' },
    cyber: { glow: '#38bdf8', core: '#e0f2fe', mid: '#0284c7', rim: '#e879f9' },
  }[skin];

  ctx.save();
  // Pulsing neon halo
  const aura = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * (1.55 + Math.sin(time * 0.008) * 0.15));
  aura.addColorStop(0, colors.glow);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.7, 0, Math.PI * 2);
  ctx.fill();

  // Striker disc
  const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
  g.addColorStop(0, colors.core);
  g.addColorStop(0.6, colors.mid);
  g.addColorStop(1, '#064e3b');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = colors.rim;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 8-point starburst emblem inside striker
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + time * 0.001;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r * 0.65, y + Math.sin(a) * r * 0.65);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPocketBurst(ctx: CanvasRenderingContext2D, x: number, y: number, age: number) {
  ctx.save();
  const alpha = Math.max(0, 1 - age);
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 + age * 2;
    const dist = age * 38;
    ctx.fillStyle = i % 2 === 0 ? `rgba(254, 240, 138, ${alpha})` : `rgba(249, 115, 22, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * dist, y + Math.sin(a) * dist, 3.5 * (1 - age * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
