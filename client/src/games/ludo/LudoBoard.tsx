import React, { useEffect, useRef, useState } from 'react';
import { LudoState, RoomState, SEAT_PALETTE } from '@shared/types';
import {
  getLudoHomeColPoint,
  getLudoTrackPoint,
  getLudoYardPoint,
  getSafeTrackIndices,
  getStartIndexForSeat,
} from '@shared/engines/ludoEngine';
import { sfx } from '../../audio/sfx';

interface LudoBoardProps {
  room: RoomState;
  state: LudoState;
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
      <linearGradient id="cupLeather" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#c27438" />
        <stop offset="55%" stopColor="#7c3a14" />
        <stop offset="100%" stopColor="#431c06" />
      </linearGradient>
    </defs>
    <path d="M 6 6 L 26 6 L 23 24 C 22.5 26, 9.5 26, 9 24 Z" fill="url(#cupLeather)" stroke="#fef08a" strokeWidth="1.4" />
    <ellipse cx="16" cy="6" rx="10" ry="3.2" fill="#2e1104" stroke="#facc15" strokeWidth="1.4" />
    <path d="M 9 11 L 23 11" stroke="#fde047" strokeWidth="1" strokeDasharray="2 2" opacity="0.8" />
  </svg>
);

export const LudoBoard: React.FC<LudoBoardProps> = ({ room, state, mySeatIndex, onAction }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rollingAnim, setRollingAnim] = useState(false);
  const [hoveredTokenId, setHoveredTokenId] = useState<number | null>(null);
  const tokenScreenCoordsRef = useRef<{ seat: number; id: number; x: number; y: number; r: number }[]>([]);

  const isMyTurn = room.status === 'playing' && (room.mode === 'pass_and_play' || room.activeSeat === mySeatIndex);
  const activeSeat = room.activeSeat;
  const charges = state.powerUpCharges[activeSeat] ?? { lucky_dice: 0, shield: 0, speed_x2: 0 };

  const handleRoll = () => {
    if (!isMyTurn || state.phase !== 'roll') return;
    sfx.playDiceRoll();
    setRollingAnim(true);
    setTimeout(() => setRollingAnim(false), 380);
    onAction({ type: 'roll' });
  };

  const handleTokenClick = (tokenId: number) => {
    if (!isMyTurn || state.phase !== 'select_token') return;
    if (!state.validTokenIds.includes(tokenId)) return;
    sfx.playHop();
    onAction({ type: 'move', tokenId });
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
      const w = Math.max(240, rect.width);
      const h = Math.max(240, rect.height);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const boardR = Math.min(w, h) * 0.445;
      const toScreen = (pt: { x: number; y: number }) => ({
        x: cx + pt.x * boardR,
        y: cy + pt.y * boardR,
      });

      const safeSet = getSafeTrackIndices(state.armCount);

      // 1. Gold-Beveled 3D Board Base
      drawBoardFrame(ctx, cx, cy, boardR, state.armCount);

      // 2. Classic 4-Arm OR Pentagonal 5-Arm / Hexagonal 6-Arm Track & Castles
      if (state.armCount === 4) {
        drawClassic4ArmBoard(ctx, cx, cy, boardR, safeSet, time);
      } else {
        drawPolygonBoard(ctx, cx, cy, boardR, state.armCount, safeSet, time);
      }

      // 3. Central 4-Color Home Triangles + Glowing Golden 3D Pyramid HOME + Fireworks
      drawCenterPyramid(ctx, cx, cy, boardR * (state.armCount === 4 ? 0.2 : 0.175), state.armCount, time);

      // 4. Glowing Move-Path Preview Arrow for Valid Tokens
      if (isMyTurn && state.phase === 'select_token' && state.diceValue !== null) {
        const previewId = hoveredTokenId ?? state.validTokenIds[0];
        const previewTok = state.tokens.find((t) => t.seatIndex === activeSeat && t.id === previewId);
        if (previewTok) {
          drawMovePreviewPath(ctx, state, previewTok, room.players.length, toScreen, time);
        }
      }

      // 5. Fiery Knockout Arc Animation (recent within 1.8s)
      if (state.lastKnockout && Date.now() - state.lastKnockout.ts < 1800) {
        const elapsed = (Date.now() - state.lastKnockout.ts) / 1800;
        const fromPt = toScreen(getLudoTrackPoint(state.lastKnockout.trackPos, state.armCount));
        const toPt = toScreen(getLudoYardPoint(state.lastKnockout.victimSeat, 0, state.armCount, room.players.length));
        drawKnockoutArc(ctx, fromPt, toPt, elapsed, SEAT_PALETTE[state.lastKnockout.victimSeat].hex);
      }

      // 6. Glossy 3D Pawns with Shield Aura & Tap Targets
      const hitList: { seat: number; id: number; x: number; y: number; r: number }[] = [];
      const stackCounter = new Map<string, number>();

      for (const tok of state.tokens) {
        if (tok.state === 'home') continue;
        let normPt: { x: number; y: number };
        if (tok.state === 'yard') {
          normPt = getLudoYardPoint(tok.seatIndex, tok.id, state.armCount, room.players.length);
        } else if (tok.state === 'home_col') {
          normPt = getLudoHomeColPoint(tok.seatIndex, tok.trackPos, state.armCount, room.players.length);
        } else {
          normPt = getLudoTrackPoint(tok.trackPos, state.armCount);
        }

        const key = `${tok.state}_${tok.trackPos}_${tok.state === 'yard' ? tok.id : 0}`;
        const stackIdx = stackCounter.get(key) ?? 0;
        stackCounter.set(key, stackIdx + 1);

        const pt = toScreen(normPt);
        const offsetX = stackIdx === 0 ? 0 : (stackIdx % 2 === 1 ? 1 : -1) * 4.5;
        const offsetY = stackIdx === 0 ? 0 : -3.5 * Math.floor(stackIdx / 2);
        const px = pt.x + offsetX;
        const py = pt.y + offsetY;

        const isSelectable =
          isMyTurn && state.phase === 'select_token' && tok.seatIndex === activeSeat && state.validTokenIds.includes(tok.id);
        const pawnR = state.armCount === 4 ? boardR * 0.064 : boardR * 0.052;
        const color = SEAT_PALETTE[tok.seatIndex % SEAT_PALETTE.length].hex;

        draw3DPawn(ctx, px, py, pawnR, color, tok.shielded, isSelectable, time);
        hitList.push({ seat: tok.seatIndex, id: tok.id, x: px, y: py - pawnR * 0.4, r: pawnR * 1.6 });
      }
      tokenScreenCoordsRef.current = hitList;

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [state, room.players.length, isMyTurn, activeSeat, hoveredTokenId]);

  const onCanvasPointer = (e: React.MouseEvent<HTMLCanvasElement>, isClick: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    let hitToken: number | null = null;
    for (const item of tokenScreenCoordsRef.current) {
      if (item.seat !== activeSeat) continue;
      if (!state.validTokenIds.includes(item.id)) continue;
      if (Math.hypot(x - item.x, y - item.y) <= item.r * 1.35) {
        hitToken = item.id;
        break;
      }
    }
    setHoveredTokenId(hitToken);
    if (isClick && hitToken !== null) {
      handleTokenClick(hitToken);
    }
  };

  const effectiveSteps = state.diceValue !== null ? (state.activePowerUp === 'speed_x2' ? state.diceValue * 2 : state.diceValue) : null;
  const activeName = room.players[activeSeat]?.nickname ?? 'OPPONENT';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, minHeight: 0, justifyContent: 'space-between', padding: '2px 0' }}>
      {/* Dynamic 3D Perspective Board Canvas (cleanly centered inside guttered area — zero overlap with Emoji Rail!) */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 350,
          aspectRatio: '1 / 1',
          margin: '0 auto',
          padding: '0 4px',
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerMove={(e) => onCanvasPointer(e, false)}
          onClick={(e) => onCanvasPointer(e, true)}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            cursor: isMyTurn && state.phase === 'select_token' ? 'pointer' : 'default',
            filter: 'drop-shadow(0 14px 24px rgba(0,0,0,0.8))',
          }}
        />
      </div>

      {/* Golden Dice Tray & TAP TO MOVE Prompt */}
      <div
        className="gold-panel"
        style={{
          width: 'calc(100% - 16px)',
          maxWidth: 344,
          borderRadius: 13,
          padding: '6px 11px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11.5, fontWeight: 900, color: '#fff', letterSpacing: '0.03em' }}>
            {state.phase === 'select_token' && isMyTurn
              ? 'TAP A GLOWING PAWN TO MOVE'
              : state.phase === 'select_token'
              ? `${activeName} MOVING...`
              : isMyTurn
              ? 'TAP TO ROLL THE GOLDEN DICE'
              : `${activeName} ROLLING...`}
          </div>
          <div style={{ fontSize: 10.5, fontWeight: 800, color: SEAT_PALETTE[activeSeat].hex }}>
            {effectiveSteps !== null
              ? `${SEAT_PALETTE[activeSeat].name} Token: ${effectiveSteps} ${effectiveSteps === 1 ? 'step' : 'steps'}`
              : state.activePowerUp
              ? `Power-Up Armed: ${state.activePowerUp.replace('_', ' ').toUpperCase()}`
              : `${state.armCount}-Arm ${state.rulesMode === 'royale' ? 'Royale' : 'Classic'} Board`}
          </div>
        </div>

        {/* 3D Golden Die */}
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            background: 'linear-gradient(145deg, #fff6b8 0%, #facc15 48%, #c27803 100%)',
            border: '2px solid #fef9c3',
            boxShadow:
              state.diceValue === 6
                ? '0 0 18px rgba(251, 146, 60, 0.95), inset 0 2px 4px rgba(255,255,255,0.85)'
                : '0 4px 10px rgba(0,0,0,0.55), inset 0 2px 4px rgba(255,255,255,0.75)',
            position: 'relative',
            transform: rollingAnim ? 'rotate(24deg) scale(1.12)' : 'rotate(-6deg)',
            transition: 'transform 0.16s ease',
            flexShrink: 0,
          }}
        >
          {(DIE_PIPS[state.diceValue ?? 6] ?? DIE_PIPS[6]).map(([px, py], i) => (
            <span
              key={i}
              style={{
                position: 'absolute',
                left: `${px * 100}%`,
                top: `${py * 100}%`,
                width: 6.5,
                height: 6.5,
                borderRadius: '50%',
                background: '#271202',
                transform: 'translate(-50%, -50%)',
              }}
            />
          ))}
        </div>

        {state.extraTurnBanner && <div className="extra-turn-banner">🔥 {state.extraTurnBanner}</div>}
      </div>

      {/* Bottom Controls Dock: LUCKY DICE | TAP TO ROLL (Leather Dice Cup) | SHIELD | SPEED x2 */}
      <div className="controls-dock">
        <button
          type="button"
          className={`powerup-btn ${state.activePowerUp === 'lucky_dice' ? 'armed' : ''}`}
          disabled={!room.powerUpsEnabled || !isMyTurn || state.phase !== 'roll' || charges.lucky_dice <= 0}
          onClick={() => {
            sfx.playClick();
            onAction({ type: 'powerup', key: 'lucky_dice' });
          }}
        >
          <div className="powerup-icon-orb" style={{ background: 'radial-gradient(circle, #a855f7, #581c87)' }}>
            🎲
            <span className="powerup-count">{charges.lucky_dice}</span>
          </div>
          <span>LUCKY DICE</span>
        </button>

        <button
          type="button"
          className="gold-cta-btn"
          disabled={!isMyTurn || (state.phase === 'select_token' && state.validTokenIds.length === 0)}
          onClick={() => {
            if (state.phase === 'roll') handleRoll();
            else if (state.phase === 'select_token' && state.validTokenIds.length > 0) {
              handleTokenClick(state.validTokenIds[0]);
            }
          }}
        >
          {state.phase === 'select_token' ? <span style={{ fontSize: 17 }}>⚡</span> : <LeatherDiceCupIcon />}
          <span>{state.phase === 'select_token' ? 'MOVE PAWN' : 'TAP TO ROLL'}</span>
        </button>

        <button
          type="button"
          className={`powerup-btn ${state.activePowerUp === 'shield' ? 'armed' : ''}`}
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
            ⚡
            <span className="powerup-count">{charges.speed_x2}</span>
          </div>
          <span>SPEED x2</span>
        </button>
      </div>
    </div>
  );
};

// --- Canvas 3D Illustrated Rendering Helpers ---

function drawBoardFrame(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, armCount: 4 | 5 | 6) {
  ctx.save();
  const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  grad.addColorStop(0, '#fff6c2');
  grad.addColorStop(0.28, '#eab308');
  grad.addColorStop(0.68, '#92400e');
  grad.addColorStop(1, '#facc15');

  if (armCount === 4) {
    const pad = r * 1.07;
    // 3D metallic depth base
    ctx.fillStyle = '#4e2903';
    roundRect(ctx, cx - pad, cy - pad + 8, pad * 2, pad * 2, 18);
    ctx.fill();
    // Cyan neon under-glow bar matching mockup
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - pad + 18, cy + pad + 7);
    ctx.lineTo(cx + pad - 18, cy + pad + 7);
    ctx.stroke();

    ctx.fillStyle = grad;
    roundRect(ctx, cx - pad, cy - pad, pad * 2, pad * 2, 16);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    roundRect(ctx, cx - r, cy - r, r * 2, r * 2, 8);
    ctx.fill();
  } else {
    const drawPoly = (radius: number, offsetY = 0) => {
      ctx.beginPath();
      for (let i = 0; i < armCount; i++) {
        const a = -Math.PI / 2 + ((i + 0.5) * Math.PI * 2) / armCount;
        const x = cx + Math.cos(a) * radius;
        const y = cy + Math.sin(a) * radius + offsetY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    ctx.fillStyle = '#4e2903';
    drawPoly(r * 1.1, 8);
    ctx.fill();

    ctx.fillStyle = grad;
    drawPoly(r * 1.08, 0);
    ctx.fill();

    ctx.fillStyle = '#0d2147';
    drawPoly(r * 1.01, 0);
    ctx.fill();
  }
  ctx.restore();
}

function drawClassic4ArmBoard(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  safeSet: Set<number>,
  time: number
) {
  const cell = (r * 2) / 15;
  const x0 = cx - r;
  const y0 = cy - r;

  for (let gx = 0; gx < 15; gx++) {
    for (let gy = 0; gy < 15; gy++) {
      const inYard = (gx < 6 || gx >= 9) && (gy < 6 || gy >= 9);
      const inCenter = gx >= 6 && gx < 9 && gy >= 6 && gy < 9;
      if (inYard || inCenter) continue;

      let fill = '#f8fafc';
      if (gy === 7 && gx >= 1 && gx <= 5) fill = SEAT_PALETTE[0].hex;
      if (gx === 7 && gy >= 1 && gy <= 5) fill = SEAT_PALETTE[1].hex;
      if (gy === 7 && gx >= 9 && gx <= 13) fill = SEAT_PALETTE[2].hex;
      if (gx === 7 && gy >= 9 && gy <= 13) fill = SEAT_PALETTE[3].hex;
      if (gx === 1 && gy === 6) fill = SEAT_PALETTE[0].hex;
      if (gx === 8 && gy === 1) fill = SEAT_PALETTE[1].hex;
      if (gx === 13 && gy === 8) fill = SEAT_PALETTE[2].hex;
      if (gx === 6 && gy === 13) fill = SEAT_PALETTE[3].hex;

      ctx.fillStyle = fill;
      ctx.fillRect(x0 + gx * cell, y0 + gy * cell, cell, cell);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 + gx * cell, y0 + gy * cell, cell, cell);
    }
  }

  for (const idx of safeSet) {
    const pt = getLudoTrackPoint(idx, 4);
    drawStar(ctx, cx + pt.x * r, cy + pt.y * r, cell * 0.34, '#facc15', '#92400e');
  }

  const yards = [
    { gx: 0, gy: 0, color: SEAT_PALETTE[0].hex, castleX: 0.75, castleY: 0.55 },
    { gx: 9, gy: 0, color: SEAT_PALETTE[1].hex, castleX: 14.25, castleY: 0.55 },
    { gx: 9, gy: 9, color: SEAT_PALETTE[2].hex, castleX: 14.25, castleY: 14.2 },
    { gx: 0, gy: 9, color: SEAT_PALETTE[3].hex, castleX: 0.75, castleY: 14.2 },
  ];

  yards.forEach((yd) => {
    const bx = x0 + yd.gx * cell;
    const by = y0 + yd.gy * cell;
    const bw = cell * 6;
    ctx.fillStyle = yd.color;
    ctx.fillRect(bx, by, bw, bw);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + 1, by + 1, bw - 2, bw - 2);

    ctx.fillStyle = 'rgba(255, 251, 235, 0.94)';
    roundRect(ctx, bx + cell * 0.9, by + cell * 0.9, bw - cell * 1.8, bw - cell * 1.8, 10);
    ctx.fill();

    const padOffsets = [[1.95, 1.95], [4.05, 1.95], [1.95, 4.05], [4.05, 4.05]];
    for (const [ox, oy] of padOffsets) {
      ctx.beginPath();
      ctx.arc(bx + ox * cell, by + oy * cell, cell * 0.58, 0, Math.PI * 2);
      ctx.fillStyle = `${yd.color}2e`;
      ctx.fill();
      ctx.strokeStyle = yd.color;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    drawMiniCastle(ctx, x0 + yd.castleX * cell, y0 + yd.castleY * cell, cell * 0.85, yd.color, time);
  });
}

function drawPolygonBoard(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  armCount: 5 | 6,
  safeSet: Set<number>,
  time: number
) {
  const totalTrack = armCount * 13;

  for (let i = 0; i < totalTrack; i++) {
    const pt = getLudoTrackPoint(i, armCount);
    const sx = cx + pt.x * r;
    const sy = cy + pt.y * r;
    const tileR = armCount === 5 ? r * 0.056 : r * 0.048;
    const isStart = i % 13 === 0;
    const armOwner = Math.floor(i / 13) % armCount;

    ctx.beginPath();
    ctx.arc(sx, sy, tileR, 0, Math.PI * 2);
    ctx.fillStyle = isStart ? SEAT_PALETTE[armOwner].hex : '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    if (safeSet.has(i)) {
      drawStar(ctx, sx, sy, tileR * 0.65, '#facc15', '#92400e');
    }
  }

  for (let arm = 0; arm < armCount; arm++) {
    const color = SEAT_PALETTE[arm].hex;
    for (let s = 0; s < 5; s++) {
      const pt = getLudoHomeColPoint(arm, s, armCount, armCount);
      const sx = cx + pt.x * r;
      const sy = cy + pt.y * r;
      const tileR = armCount === 5 ? r * 0.052 : r * 0.044;
      ctx.beginPath();
      ctx.arc(sx, sy, tileR, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    const angle = -Math.PI / 2 + ((arm + 0.5) * Math.PI * 2) / armCount;
    const bx = cx + Math.cos(angle) * r * 0.84;
    const by = cy + Math.sin(angle) * r * 0.84;

    ctx.beginPath();
    ctx.arc(bx, by, r * 0.14, 0, Math.PI * 2);
    ctx.fillStyle = `${color}dd`;
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawMiniCastle(ctx, bx, by - r * 0.12, r * 0.085, color, time);
  }
}

function drawMiniCastle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, time: number) {
  ctx.save();
  ctx.translate(x, y);
  // Shaded 3D tower
  ctx.fillStyle = color;
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1.2;
  ctx.fillRect(-size * 0.52, -size * 0.48, size * 1.04, size * 0.92);
  ctx.strokeRect(-size * 0.52, -size * 0.48, size * 1.04, size * 0.92);
  // Dark arched castle door
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, size * 0.2, size * 0.2, Math.PI, 0);
  ctx.lineTo(size * 0.2, size * 0.44);
  ctx.lineTo(-size * 0.2, size * 0.44);
  ctx.closePath();
  ctx.fill();
  // Battlements
  ctx.fillStyle = color;
  for (let i = -1; i <= 1; i++) {
    ctx.fillRect(i * size * 0.34 - size * 0.13, -size * 0.68, size * 0.26, size * 0.22);
    ctx.strokeRect(i * size * 0.34 - size * 0.13, -size * 0.68, size * 0.26, size * 0.22);
  }
  const wave = Math.sin(time * 0.006) * 2;
  ctx.strokeStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.68);
  ctx.lineTo(0, -size * 1.15);
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(0, -size * 1.15);
  ctx.lineTo(size * 0.42, -size * 1.0 + wave);
  ctx.lineTo(0, -size * 0.88);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCenterPyramid(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  armCount: 4 | 5 | 6,
  time: number
) {
  ctx.save();
  const s = r;

  // Classic 4 Colored Home Triangles converging on the Golden Pyramid!
  if (armCount === 4) {
    const tris: { pts: [number, number][]; color: string }[] = [
      { pts: [[cx - s, cy - s], [cx, cy], [cx - s, cy + s]], color: SEAT_PALETTE[0].hex }, // Red Left
      { pts: [[cx - s, cy - s], [cx + s, cy - s], [cx, cy]], color: SEAT_PALETTE[1].hex }, // Green Top
      { pts: [[cx + s, cy - s], [cx + s, cy + s], [cx, cy]], color: SEAT_PALETTE[2].hex }, // Gold Right
      { pts: [[cx - s, cy + s], [cx + s, cy + s], [cx, cy]], color: SEAT_PALETTE[3].hex }, // Blue Bottom
    ];
    for (const tri of tris) {
      ctx.fillStyle = tri.color;
      ctx.beginPath();
      ctx.moveTo(tri.pts[0][0], tri.pts[0][1]);
      ctx.lineTo(tri.pts[1][0], tri.pts[1][1]);
      ctx.lineTo(tri.pts[2][0], tri.pts[2][1]);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath();
    ctx.arc(cx, cy, s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Golden 3D Pyramid sitting on top of the center
  const ps = s * 0.62;
  const apexY = cy - ps * 0.72;
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(cx, apexY);
  ctx.lineTo(cx - ps * 0.85, cy + ps * 0.35);
  ctx.lineTo(cx, cy + ps * 0.65);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.moveTo(cx, apexY);
  ctx.lineTo(cx + ps * 0.85, cy + ps * 0.35);
  ctx.lineTo(cx, cy + ps * 0.65);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Fireworks sparkles above pyramid
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + time * 0.0018;
    const dist = ps * 0.25 + ((time * 0.028 + i * 7) % (ps * 0.72));
    ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#4ade80';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * dist, apexY - 4 + Math.sin(a) * dist * 0.55, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // HOME plaque
  ctx.fillStyle = '#091633';
  roundRect(ctx, cx - s * 0.54, cy + s * 0.44, s * 1.08, s * 0.42, 4);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.font = `900 ${Math.round(r * 0.28)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HOME', cx, cy + s * 0.66);
  ctx.restore();
}

function drawMovePreviewPath(
  ctx: CanvasRenderingContext2D,
  state: LudoState,
  tok: LudoState['tokens'][number],
  totalPlayers: number,
  toScreen: (p: { x: number; y: number }) => { x: number; y: number },
  time: number
) {
  const startIdx = getStartIndexForSeat(tok.seatIndex, state.armCount, totalPlayers);
  const steps = state.activePowerUp === 'speed_x2' ? (state.diceValue ?? 1) * 2 : (state.diceValue ?? 1);
  const pts: { x: number; y: number }[] = [];

  if (tok.state === 'yard') {
    pts.push(toScreen(getLudoYardPoint(tok.seatIndex, tok.id, state.armCount, totalPlayers)));
    pts.push(toScreen(getLudoTrackPoint(startIdx, state.armCount)));
  } else {
    for (let s = 0; s <= steps; s++) {
      const targetSteps = tok.stepsMoved + s;
      if (targetSteps > state.ringLength - 2 + state.homeColumnLength) {
        pts.push(toScreen({ x: 0, y: 0 }));
      } else if (targetSteps > state.ringLength - 2) {
        pts.push(toScreen(getLudoHomeColPoint(tok.seatIndex, targetSteps - (state.ringLength - 1), state.armCount, totalPlayers)));
      } else {
        pts.push(toScreen(getLudoTrackPoint((startIdx + targetSteps) % state.ringLength, state.armCount)));
      }
    }
  }

  if (pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = SEAT_PALETTE[tok.seatIndex].hex;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = '#fde047';
  ctx.shadowBlur = 10;
  ctx.setLineDash([7, 6]);
  ctx.lineDashOffset = -time * 0.04;
  ctx.beginPath();
  pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  const end = pts[pts.length - 1];
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(end.x, end.y, 9 + Math.sin(time * 0.008) * 2.5, 0, Math.PI * 2);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.8;
  ctx.stroke();
  ctx.restore();
}

function drawKnockoutArc(
  ctx: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
  t: number,
  color: string
) {
  ctx.save();
  const midX = (from.x + to.x) / 2;
  const midY = Math.min(from.y, to.y) - 80;

  const grad = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
  grad.addColorStop(0, 'rgba(251, 146, 60, 0)');
  grad.addColorStop(0.5, '#f97316');
  grad.addColorStop(1, '#fde047');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 5.5 * (1 - t * 0.5);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo(midX, midY, to.x, to.y);
  ctx.stroke();

  const u = Math.min(1, t * 1.4);
  const bx = (1 - u) * (1 - u) * from.x + 2 * (1 - u) * u * midX + u * u * to.x;
  const by = (1 - u) * (1 - u) * from.y + 2 * (1 - u) * u * midY + u * u * to.y;
  draw3DPawn(ctx, bx, by, 11, color, false, false, 0);
  ctx.restore();
}

function draw3DPawn(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  shielded: boolean,
  selectable: boolean,
  time: number
) {
  ctx.save();
  const bounce = selectable ? Math.abs(Math.sin(time * 0.009)) * 5 : 0;
  const py = y - bounce;

  if (selectable) {
    ctx.beginPath();
    ctx.arc(x, y + 2, r * (1.3 + Math.sin(time * 0.01) * 0.18), 0, Math.PI * 2);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.8;
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  ctx.fillStyle = 'rgba(0,0,0,0.44)';
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.24, r * 0.88, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  const bodyGrad = ctx.createLinearGradient(x - r, py - r * 1.4, x + r, py + r * 0.3);
  bodyGrad.addColorStop(0, '#ffffff');
  bodyGrad.addColorStop(0.24, color);
  bodyGrad.addColorStop(0.85, color);
  bodyGrad.addColorStop(1, '#0f172a');

  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.74, py + r * 0.14);
  ctx.quadraticCurveTo(x - r * 0.36, py - r * 0.72, x, py - r * 1.2);
  ctx.quadraticCurveTo(x + r * 0.36, py - r * 0.72, x + r * 0.74, py + r * 0.14);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const headGrad = ctx.createRadialGradient(x - r * 0.24, py - r * 1.4, r * 0.08, x, py - r * 1.2, r * 0.6);
  headGrad.addColorStop(0, '#ffffff');
  headGrad.addColorStop(0.35, color);
  headGrad.addColorStop(1, '#090d1a');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(x, py - r * 1.2, r * 0.54, 0, Math.PI * 2);
  ctx.fill();

  if (shielded) {
    const shGrad = ctx.createRadialGradient(x, py - r * 0.55, r * 0.25, x, py - r * 0.55, r * 1.48);
    shGrad.addColorStop(0, 'rgba(56, 189, 248, 0.12)');
    shGrad.addColorStop(0.75, 'rgba(56, 189, 248, 0.45)');
    shGrad.addColorStop(1, 'rgba(186, 230, 253, 0.85)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.arc(x, py - r * 0.55, r * 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string, stroke: string) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
