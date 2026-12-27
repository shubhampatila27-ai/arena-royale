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
      const w = Math.max(260, rect.width);
      const h = Math.max(260, rect.height);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const boardR = Math.min(w, h) * 0.455;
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

      // 3. Central Glowing Golden Pyramid HOME + Fireworks
      drawCenterPyramid(ctx, cx, cy, boardR * (state.armCount === 4 ? 0.21 : 0.18), time);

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
        const offsetX = stackIdx === 0 ? 0 : (stackIdx % 2 === 1 ? 1 : -1) * 5;
        const offsetY = stackIdx === 0 ? 0 : -4 * Math.floor(stackIdx / 2);
        const px = pt.x + offsetX;
        const py = pt.y + offsetY;

        const isSelectable =
          isMyTurn && state.phase === 'select_token' && tok.seatIndex === activeSeat && state.validTokenIds.includes(tok.id);
        const pawnR = state.armCount === 4 ? boardR * 0.068 : boardR * 0.056;
        const color = SEAT_PALETTE[tok.seatIndex % SEAT_PALETTE.length].hex;

        draw3DPawn(ctx, px, py, pawnR, color, tok.shielded, isSelectable, time);
        hitList.push({ seat: tok.seatIndex, id: tok.id, x: px, y: py - pawnR * 0.4, r: pawnR * 1.55 });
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, justifyContent: 'space-between' }}>
      {/* Dynamic 3D Perspective Board Canvas */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 400,
          aspectRatio: '1 / 1',
          margin: '0 auto',
          padding: '2px 8px',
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
            filter: 'drop-shadow(0 16px 26px rgba(0,0,0,0.75))',
          }}
        />
        {/* Board Topology Badge */}
        <div
          style={{
            position: 'absolute',
            top: 6,
            left: 14,
            padding: '2px 8px',
            borderRadius: 999,
            background: 'rgba(8, 22, 48, 0.82)',
            border: '1px solid rgba(250, 204, 21, 0.5)',
            fontSize: 9,
            fontWeight: 800,
            color: '#fde047',
          }}
        >
          {state.armCount === 4 ? '4-ARM CLASSIC' : state.armCount === 5 ? '5-ARM PENTAGON' : '6-ARM HEXAGON'} • {state.rulesMode.toUpperCase()}
        </div>
      </div>

      {/* Golden Dice Tray & TAP TO MOVE Prompt (matches mockup!) */}
      <div
        className="gold-panel"
        style={{
          width: 'calc(100% - 28px)',
          maxWidth: 375,
          borderRadius: 14,
          padding: '7px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 4,
        }}
      >
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, fontWeight: 900, color: '#fff', letterSpacing: '0.04em' }}>
            {state.phase === 'select_token' && isMyTurn
              ? 'TAP A GLOWING PAWN TO MOVE'
              : isMyTurn
              ? 'TAP GOLDEN CUP TO ROLL'
              : `${room.players[activeSeat]?.nickname ?? 'OPPONENT'} ROLLING...`}
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: SEAT_PALETTE[activeSeat].hex }}>
            {state.diceValue !== null
              ? `${SEAT_PALETTE[activeSeat].name} Token: ${state.activePowerUp === 'speed_x2' ? state.diceValue * 2 : state.diceValue} steps`
              : state.activePowerUp
              ? `Power-Up Armed: ${state.activePowerUp.replace('_', ' ').toUpperCase()}`
              : `${room.players.length}-Player Master Board`}
          </div>
        </div>

        {/* 3D Golden Die with Lightning Glow */}
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 11,
            background: 'linear-gradient(145deg, #fff6b8 0%, #facc15 48%, #c27803 100%)',
            border: '2px solid #fef9c3',
            boxShadow:
              state.diceValue === 6
                ? '0 0 20px rgba(251, 146, 60, 0.95), inset 0 2px 4px rgba(255,255,255,0.85)'
                : '0 4px 12px rgba(0,0,0,0.55), inset 0 2px 4px rgba(255,255,255,0.75)',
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
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: '#271202',
                transform: 'translate(-50%, -50%)',
                boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.25)',
              }}
            />
          ))}
        </div>

        {state.extraTurnBanner && <div className="extra-turn-banner">🔥 {state.extraTurnBanner}</div>}
      </div>

      {/* Bottom Controls Dock: LUCKY DICE | TAP TO ROLL (Leather Cup) | SHIELD | SPEED x2 */}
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
          <span style={{ fontSize: 18, lineHeight: 1 }}>{state.phase === 'select_token' ? '⚡' : '🥃'}</span>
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
  // Outer extruded metallic gold rim
  const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  grad.addColorStop(0, '#fff4b8');
  grad.addColorStop(0.3, '#eab308');
  grad.addColorStop(0.7, '#92400e');
  grad.addColorStop(1, '#facc15');

  if (armCount === 4) {
    const pad = r * 1.07;
    // 3D base depth slab
    ctx.fillStyle = '#5c3104';
    roundRect(ctx, cx - pad, cy - pad + 9, pad * 2, pad * 2, 18);
    ctx.fill();
    // Glowing cyan bottom strip accent (from mockup!)
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - pad + 18, cy + pad + 8);
    ctx.lineTo(cx + pad - 18, cy + pad + 8);
    ctx.stroke();

    ctx.fillStyle = grad;
    roundRect(ctx, cx - pad, cy - pad, pad * 2, pad * 2, 16);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    roundRect(ctx, cx - r, cy - r, r * 2, r * 2, 8);
    ctx.fill();
  } else {
    // Pentagonal or Hexagonal gold-trimmed board!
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
    ctx.fillStyle = '#5c3104';
    drawPoly(r * 1.11, 8);
    ctx.fill();

    ctx.fillStyle = grad;
    drawPoly(r * 1.09, 0);
    ctx.fill();

    ctx.fillStyle = '#0f254d';
    drawPoly(r * 1.02, 0);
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

  // Draw 15x15 cells
  for (let gx = 0; gx < 15; gx++) {
    for (let gy = 0; gy < 15; gy++) {
      // Skip 4 corner yards & 3x3 center
      const inYard = (gx < 6 || gx >= 9) && (gy < 6 || gy >= 9);
      const inCenter = gx >= 6 && gx < 9 && gy >= 6 && gy < 9;
      if (inYard || inCenter) continue;

      let fill = '#f8fafc';
      // Colored private home columns
      if (gy === 7 && gx >= 1 && gx <= 5) fill = SEAT_PALETTE[0].hex;
      if (gx === 7 && gy >= 1 && gy <= 5) fill = SEAT_PALETTE[1].hex;
      if (gy === 7 && gx >= 9 && gx <= 13) fill = SEAT_PALETTE[2].hex;
      if (gx === 7 && gy >= 9 && gy <= 13) fill = SEAT_PALETTE[3].hex;
      // Start squares
      if (gx === 1 && gy === 6) fill = SEAT_PALETTE[0].hex;
      if (gx === 8 && gy === 1) fill = SEAT_PALETTE[1].hex;
      if (gx === 13 && gy === 8) fill = SEAT_PALETTE[2].hex;
      if (gx === 6 && gy === 13) fill = SEAT_PALETTE[3].hex;

      ctx.fillStyle = fill;
      ctx.fillRect(x0 + gx * cell, y0 + gy * cell, cell, cell);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 + gx * cell, y0 + gy * cell, cell, cell);
    }
  }

  // Draw Star Safe Tiles
  for (const idx of safeSet) {
    const pt = getLudoTrackPoint(idx, 4);
    drawStar(ctx, cx + pt.x * r, cy + pt.y * r, cell * 0.34, '#facc15', '#92400e');
  }

  // Draw 4 Colored Corner Yards + Miniature 3D Castles!
  const yards = [
    { gx: 0, gy: 0, color: SEAT_PALETTE[0].hex, castleX: 0.4, castleY: 0.2 },
    { gx: 9, gy: 0, color: SEAT_PALETTE[1].hex, castleX: 14.6, castleY: 0.2 },
    { gx: 9, gy: 9, color: SEAT_PALETTE[2].hex, castleX: 14.6, castleY: 14.5 },
    { gx: 0, gy: 9, color: SEAT_PALETTE[3].hex, castleX: 0.4, castleY: 14.5 },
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

    // Cream inner courtyard
    ctx.fillStyle = 'rgba(255, 251, 235, 0.9)';
    roundRect(ctx, bx + cell * 0.85, by + cell * 0.85, bw - cell * 1.7, bw - cell * 1.7, 10);
    ctx.fill();

    // 4 circular token pads
    const padOffsets = [
      [1.95, 1.95], [4.05, 1.95], [1.95, 4.05], [4.05, 4.05],
    ];
    for (const [ox, oy] of padOffsets) {
      ctx.beginPath();
      ctx.arc(bx + ox * cell, by + oy * cell, cell * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = `${yd.color}33`;
      ctx.fill();
      ctx.strokeStyle = yd.color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Miniature Corner Castle Turret!
    drawMiniCastle(ctx, x0 + yd.castleX * cell, y0 + yd.castleY * cell, cell * 0.95, yd.color, time);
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

  // Draw outer track tiles as gold-rimmed rounded tiles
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
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (safeSet.has(i)) {
      drawStar(ctx, sx, sy, tileR * 0.65, '#facc15', '#92400e');
    }
  }

  // Draw private home columns & corner castles for each arm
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
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Corner castle base between arms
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

    drawMiniCastle(ctx, bx, by - r * 0.12, r * 0.09, color, time);
  }
}

function drawMiniCastle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  time: number
) {
  ctx.save();
  ctx.translate(x, y);
  // Tower body
  ctx.fillStyle = color;
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1.2;
  ctx.fillRect(-size * 0.55, -size * 0.5, size * 1.1, size * 0.95);
  ctx.strokeRect(-size * 0.55, -size * 0.5, size * 1.1, size * 0.95);
  // Battlements
  for (let i = -1; i <= 1; i++) {
    ctx.fillRect(i * size * 0.36 - size * 0.14, -size * 0.72, size * 0.28, size * 0.24);
  }
  // Tiny waving flag
  const wave = Math.sin(time * 0.006) * 2;
  ctx.strokeStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.72);
  ctx.lineTo(0, -size * 1.25);
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(0, -size * 1.25);
  ctx.lineTo(size * 0.45, -size * 1.1 + wave);
  ctx.lineTo(0, -size * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCenterPyramid(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, time: number) {
  ctx.save();
  // Ambient golden aura
  const glow = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 1.45);
  glow.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
  glow.addColorStop(0.55, 'rgba(245, 158, 11, 0.35)');
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
  ctx.fill();

  // Base square / diamond
  const s = r * 0.95;
  ctx.fillStyle = '#1e3a8a';
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2;
  ctx.fillRect(cx - s, cy - s, s * 2, s * 2);
  ctx.strokeRect(cx - s, cy - s, s * 2, s * 2);

  // 4 Pyramid faces meeting at glowing apex
  const apexY = cy - s * 0.55;
  // Left lit face
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(cx, apexY);
  ctx.lineTo(cx - s * 0.78, cy + s * 0.45);
  ctx.lineTo(cx, cy + s * 0.78);
  ctx.closePath();
  ctx.fill();
  // Right shaded face
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.moveTo(cx, apexY);
  ctx.lineTo(cx + s * 0.78, cy + s * 0.45);
  ctx.lineTo(cx, cy + s * 0.78);
  ctx.closePath();
  ctx.fill();

  // Fireworks sparkles above pyramid
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + time * 0.0015;
    const dist = s * 0.3 + ((time * 0.03 + i * 7) % (s * 0.65));
    const fx = cx + Math.cos(a) * dist;
    const fy = apexY - s * 0.25 + Math.sin(a) * dist * 0.6;
    ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#4ade80';
    ctx.beginPath();
    ctx.arc(fx, fy, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // HOME plaque
  ctx.fillStyle = '#0f172a';
  roundRect(ctx, cx - s * 0.62, cy + s * 0.46, s * 1.24, s * 0.46, 5);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.font = `900 ${Math.round(r * 0.32)}px Outfit, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HOME', cx, cy + s * 0.7);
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
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = '#fde047';
  ctx.shadowBlur = 12;
  ctx.setLineDash([8, 6]);
  ctx.lineDashOffset = -time * 0.04;
  ctx.beginPath();
  pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  // Glowing target destination ring
  const end = pts[pts.length - 1];
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(end.x, end.y, 10 + Math.sin(time * 0.008) * 3, 0, Math.PI * 2);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 3;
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
  const midY = Math.min(from.y, to.y) - 90;

  // Fiery arc trail
  const grad = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
  grad.addColorStop(0, 'rgba(251, 146, 60, 0)');
  grad.addColorStop(0.5, '#f97316');
  grad.addColorStop(1, '#fde047');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 6 * (1 - t * 0.5);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo(midX, midY, to.x, to.y);
  ctx.stroke();

  // Flying knocked-out pawn along curve
  const u = Math.min(1, t * 1.4);
  const bx = (1 - u) * (1 - u) * from.x + 2 * (1 - u) * u * midX + u * u * to.x;
  const by = (1 - u) * (1 - u) * from.y + 2 * (1 - u) * u * midY + u * u * to.y;
  draw3DPawn(ctx, bx, by, 12, color, false, false, 0);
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
  const bounce = selectable ? Math.abs(Math.sin(time * 0.009)) * 6 : 0;
  const py = y - bounce;

  // Pulsing selectable golden ring
  if (selectable) {
    ctx.beginPath();
    ctx.arc(x, y + 2, r * (1.35 + Math.sin(time * 0.01) * 0.2), 0, Math.PI * 2);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.25, r * 0.92, r * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glossy 3D pawn body cone
  const bodyGrad = ctx.createLinearGradient(x - r, py - r * 1.5, x + r, py + r * 0.3);
  bodyGrad.addColorStop(0, '#ffffff');
  bodyGrad.addColorStop(0.22, color);
  bodyGrad.addColorStop(0.85, color);
  bodyGrad.addColorStop(1, '#0f172a');

  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.78, py + r * 0.15);
  ctx.quadraticCurveTo(x - r * 0.4, py - r * 0.75, x, py - r * 1.25);
  ctx.quadraticCurveTo(x + r * 0.4, py - r * 0.75, x + r * 0.78, py + r * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Pawn head sphere
  const headGrad = ctx.createRadialGradient(x - r * 0.25, py - r * 1.45, r * 0.08, x, py - r * 1.25, r * 0.65);
  headGrad.addColorStop(0, '#ffffff');
  headGrad.addColorStop(0.35, color);
  headGrad.addColorStop(1, '#090d1a');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(x, py - r * 1.25, r * 0.56, 0, Math.PI * 2);
  ctx.fill();

  // Translucent Glowing Blue Shield Dome Aura!
  if (shielded) {
    const shGrad = ctx.createRadialGradient(x, py - r * 0.6, r * 0.3, x, py - r * 0.6, r * 1.55);
    shGrad.addColorStop(0, 'rgba(56, 189, 248, 0.15)');
    shGrad.addColorStop(0.75, 'rgba(56, 189, 248, 0.45)');
    shGrad.addColorStop(1, 'rgba(186, 230, 253, 0.85)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.arc(x, py - r * 0.6, r * 1.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.restore();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  stroke: string
) {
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
