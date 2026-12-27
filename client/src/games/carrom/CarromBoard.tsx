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
  const [power, setPower] = useState(0.76);
  const [isAnimatingShot, setIsAnimatingShot] = useState(false);

  const simPiecesRef = useRef<CarromPiece[] | null>(null);
  const pocketSparksRef = useRef<{ x: number; y: number; ts: number }[]>([]);
  const lastShotTsRef = useRef<number>(0);
  const aimEmitThrottleRef = useRef<number>(0);

  useEffect(() => {
    setStrikerX(0);
    setAimAngle(baseY > 0 ? -Math.PI / 2 : Math.PI / 2);
  }, [activeSeat, baseY]);

  useEffect(() => {
    if (!isMyTurn && liveAim && liveAim.seatIndex === activeSeat) {
      setStrikerX(liveAim.strikerX);
      setAimAngle(liveAim.aimAngle);
      setPower(liveAim.power);
    }
  }, [liveAim, isMyTurn, activeSeat]);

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
      const w = Math.max(240, rect.width);
      const h = Math.max(240, rect.height);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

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

      // 1. Seamless Mahogany & Ornate Brass-Bracketed 3D Wood Carrom Board
      drawCarromWoodBoard(ctx, cx, cy, half);

      // 2. Dotted Neon-Green Aim & Rebound Guide
      const piecesToDraw = simPiecesRef.current ?? state.pieces;
      if (!simPiecesRef.current && state.phase === 'aim') {
        const preview = computeCarromAimPreview(piecesToDraw, strikerX, baseY, aimAngle, precisionActive);
        drawAimTrajectory(ctx, preview, toScreen, time);
      }

      // 3. Draw All Coins & Glowing Striker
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
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, minHeight: 0, justifyContent: 'space-between', padding: '2px 0' }}>
      {/* Dedicated Side-by-Side Row: Board on Left + 3 Unobstructed Power-Ups on Right (ZERO OVERLAP!) */}
      <div
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          padding: '0 8px',
          flex: 1,
          minHeight: 0,
        }}
      >
        <div style={{ flex: 1, maxWidth: 326, aspectRatio: '1 / 1' }}>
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
              filter: 'drop-shadow(0 14px 26px rgba(0,0,0,0.85))',
            }}
          />
        </div>

        {/* Unobstructed Right-Side Power-Ups matching Carrom Star Mockup */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, flexShrink: 0 }}>
          <button
            type="button"
            className={`powerup-btn ${precisionActive ? 'armed' : ''}`}
            style={{ minWidth: 58, padding: '5px 4px' }}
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
            <span style={{ fontSize: 7.5 }}>PRECISION</span>
          </button>

          <button
            type="button"
            className="powerup-btn"
            style={{ minWidth: 58, padding: '5px 4px' }}
            disabled={!isMyTurn}
            onClick={() => {
              sfx.playClick();
              onAction({ type: 'powerup', key: 'striker_skin' });
            }}
          >
            <div className="powerup-icon-orb" style={{ width: 28, height: 28, fontSize: 14, background: 'radial-gradient(circle, #10b981, #065f46)' }}>
              💠
            </div>
            <span style={{ fontSize: 7.5 }}>STRIKER</span>
          </button>

          <button
            type="button"
            className={`powerup-btn ${state.activePowerUp === 'shot_boost' ? 'armed' : ''}`}
            style={{ minWidth: 58, padding: '5px 4px' }}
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
            <span style={{ fontSize: 7.5 }}>BOOST</span>
          </button>
        </div>
      </div>

      {/* Crisp Accuracy Pill sitting neatly BELOW the board (never covering the frame!) */}
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '4px 14px',
          borderRadius: 999,
          background: 'rgba(6, 18, 42, 0.92)',
          border: '1.5px solid #4ade80',
          boxShadow: '0 0 14px rgba(74, 222, 128, 0.35)',
          marginBottom: 4,
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 900, color: '#fff' }}>
          {isAnimatingShot ? 'SHOT IN MOTION...' : isMyTurn ? 'AIM ON BOARD & STRIKE!' : `${room.players[activeSeat]?.nickname ?? 'PRO'} AIMING...`}
        </span>
        <span style={{ fontSize: 11, fontWeight: 900, color: '#4ade80' }}>
          {aimPreview.accuracy}% ACCURACY 🎯
        </span>
      </div>

      {/* Bottom Controls Dock: Striker Position + Shot Power + Golden STRIKE Button */}
      <div
        style={{
          width: '100%',
          padding: '2px 10px 6px',
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          flexShrink: 0,
        }}
      >
        <div
          className="gold-panel"
          style={{
            flex: 1,
            borderRadius: 16,
            padding: '7px 11px',
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, fontWeight: 800, color: '#fde68a' }}>
            <span>STRIKER POSITION</span>
            <span>DRAG BOARD TO AIM</span>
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
            style={{ width: '100%', accentColor: '#facc15', margin: 0 }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, fontWeight: 800, color: '#fb923c' }}>
            <span>SHOT POWER</span>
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
            style={{ width: '100%', accentColor: '#f97316', margin: 0 }}
          />
        </div>

        <button
          type="button"
          className="gold-cta-btn"
          style={{ minWidth: 80, height: 76, borderRadius: '50%', fontSize: 13 }}
          disabled={!isMyTurn || isAnimatingShot}
          onClick={handleStrike}
        >
          <span style={{ fontSize: 17 }}>💥</span>
          <span>STRIKE</span>
        </button>
      </div>
    </div>
  );
};

// --- Carrom Board Canvas Renderer (seamless mahogany + brass L-brackets, zero protruding yellow boxes!) ---

function drawCarromWoodBoard(ctx: CanvasRenderingContext2D, cx: number, cy: number, half: number) {
  ctx.save();
  const outer = half * 1.07;

  // 3D Dark Mahogany Base Depth
  ctx.fillStyle = '#240c03';
  ctx.beginPath();
  ctx.roundRect(cx - outer, cy - outer + 8, outer * 2, outer * 2, 22);
  ctx.fill();

  // Rich Beveled Mahogany Outer Frame
  const frameGrad = ctx.createLinearGradient(cx - outer, cy - outer, cx + outer, cy + outer);
  frameGrad.addColorStop(0, '#823415');
  frameGrad.addColorStop(0.5, '#4c1b09');
  frameGrad.addColorStop(1, '#6e280e');
  ctx.fillStyle = frameGrad;
  ctx.beginPath();
  ctx.roundRect(cx - outer, cy - outer, outer * 2, outer * 2, 20);
  ctx.fill();

  // Clipped Ornate Metallic Brass Corner Brackets (perfectly flush with rounded frame corners!)
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - outer, cy - outer, outer * 2, outer * 2, 20);
  ctx.clip();

  const bSize = outer * 0.24;
  const brassGrad = ctx.createLinearGradient(cx - outer, cy - outer, cx + outer, cy + outer);
  brassGrad.addColorStop(0, '#fef08a');
  brassGrad.addColorStop(0.5, '#d97706');
  brassGrad.addColorStop(1, '#facc15');
  ctx.fillStyle = brassGrad;

  // 4 Flush Corner Caps
  ctx.fillRect(cx - outer, cy - outer, bSize, bSize);
  ctx.fillRect(cx + outer - bSize, cy - outer, bSize, bSize);
  ctx.fillRect(cx - outer, cy + outer - bSize, bSize, bSize);
  ctx.fillRect(cx + outer - bSize, cy + outer - bSize, bSize, bSize);

  // Brass Gold Trim Line around Rails
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(cx - outer + 6, cy - outer + 6, (outer - 6) * 2, (outer - 6) * 2);
  ctx.restore();

  // Outer Frame Border Stroke
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - outer, cy - outer, outer * 2, outer * 2, 20);
  ctx.stroke();

  // Polished Maple Playing Surface
  const playHalf = half * BOARD_LIMIT;
  const woodGrad = ctx.createRadialGradient(cx, cy, playHalf * 0.08, cx, cy, playHalf * 1.38);
  woodGrad.addColorStop(0, '#f6dcb0');
  woodGrad.addColorStop(0.62, '#d8a96f');
  woodGrad.addColorStop(1, '#b57e46');
  ctx.fillStyle = woodGrad;
  ctx.beginPath();
  ctx.roundRect(cx - playHalf, cy - playHalf, playHalf * 2, playHalf * 2, 12);
  ctx.fill();
  ctx.strokeStyle = '#5c260d';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subtle Maple Grain
  ctx.strokeStyle = 'rgba(120, 62, 18, 0.1)';
  ctx.lineWidth = 1;
  for (let i = -13; i <= 13; i++) {
    const gx = cx + (i / 13) * playHalf;
    ctx.beginPath();
    ctx.moveTo(gx, cy - playHalf + 4);
    ctx.lineTo(gx, cy + playHalf - 4);
    ctx.stroke();
  }

  // Ornate Red Center Mandala Rose
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, half * 0.22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, half * 0.18, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * half * 0.18, cy + Math.sin(a) * half * 0.18);
    ctx.stroke();
  }

  // 4 Diagonal Foul Arrows pointing to Corner Pockets
  ctx.strokeStyle = 'rgba(127, 29, 29, 0.65)';
  ctx.lineWidth = 1.4;
  for (const pk of POCKETS) {
    const sx = cx + pk.x * half * 0.34;
    const sy = cy + pk.y * half * 0.34;
    const ex = cx + pk.x * half * 0.78;
    const ey = cy + pk.y * half * 0.78;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }

  // 4 Baselines with Red Anchor Circles
  const baseDist = half * 0.62;
  const baseSpan = half * 0.54;
  const drawBaseline = (horizontal: boolean, sign: number) => {
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 1.4;
    if (horizontal) {
      const y = cy + sign * baseDist;
      ctx.beginPath();
      ctx.moveTo(cx - baseSpan, y - 7);
      ctx.lineTo(cx + baseSpan, y - 7);
      ctx.moveTo(cx - baseSpan, y + 7);
      ctx.lineTo(cx + baseSpan, y + 7);
      ctx.stroke();
      for (const ex of [-baseSpan, baseSpan]) {
        ctx.fillStyle = '#b91c1c';
        ctx.beginPath();
        ctx.arc(cx + ex, y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else {
      const x = cx + sign * baseDist;
      ctx.beginPath();
      ctx.moveTo(x - 7, cy - baseSpan);
      ctx.lineTo(x - 7, cy + baseSpan);
      ctx.moveTo(x + 7, cy - baseSpan);
      ctx.lineTo(x + 7, cy + baseSpan);
      ctx.stroke();
      for (const ey of [-baseSpan, baseSpan]) {
        ctx.fillStyle = '#b91c1c';
        ctx.beginPath();
        ctx.arc(x, cy + ey, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  };
  drawBaseline(true, -1);
  drawBaseline(true, 1);
  drawBaseline(false, -1);
  drawBaseline(false, 1);

  // Corner Mesh Net Pockets cleanly inset inside the playing corners!
  for (const pk of POCKETS) {
    const px = cx + pk.x * half * 0.94;
    const py = cy + pk.y * half * 0.94;
    const pr = POCKET_RADIUS * half;

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, pr - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(217, 179, 120, 0.48)';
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
    ctx.lineWidth = 1.8;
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
  ctx.lineWidth = 3;
  ctx.shadowColor = '#22c55e';
  ctx.shadowBlur = 10;
  ctx.setLineDash([6, 6]);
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

function drawCarromCoin(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, kind: 'white' | 'black' | 'queen') {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.arc(x + 1.5, y + 2.5, r, 0, Math.PI * 2);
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

  ctx.strokeStyle = kind === 'white' ? 'rgba(100,116,139,0.5)' : 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.68, 0, Math.PI * 2);
  ctx.stroke();

  if (kind === 'queen') {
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
  const aura = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * (1.5 + Math.sin(time * 0.008) * 0.14));
  aura.addColorStop(0, colors.glow);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.65, 0, Math.PI * 2);
  ctx.fill();

  const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
  g.addColorStop(0, colors.core);
  g.addColorStop(0.6, colors.mid);
  g.addColorStop(1, '#064e3b');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = colors.rim;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + time * 0.001;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPocketBurst(ctx: CanvasRenderingContext2D, x: number, y: number, age: number) {
  ctx.save();
  const alpha = Math.max(0, 1 - age);
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 + age * 2;
    const dist = age * 36;
    ctx.fillStyle = i % 2 === 0 ? `rgba(254, 240, 138, ${alpha})` : `rgba(249, 115, 22, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * dist, y + Math.sin(a) * dist, 3.2 * (1 - age * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
