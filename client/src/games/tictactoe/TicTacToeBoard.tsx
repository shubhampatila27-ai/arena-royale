import React, { useEffect, useState } from 'react';
import { RoomState, TicTacToeState } from '@shared/types';
import { sfx } from '../../audio/sfx';

interface TicTacToeBoardProps {
  room: RoomState;
  state: TicTacToeState;
  mySeatIndex: number;
  onAction: (action: Record<string, unknown>) => void;
}

const CELL_CENTERS: [number, number][] = [
  [16.66, 16.66], [50, 16.66], [83.33, 16.66],
  [16.66, 50], [50, 50], [83.33, 50],
  [16.66, 83.33], [50, 83.33], [83.33, 83.33],
];

export const TicTacToeBoard: React.FC<TicTacToeBoardProps> = ({ room, state, mySeatIndex, onAction }) => {
  const [stagedCell, setStagedCell] = useState<number | null>(null);

  const isMyTurn =
    room.status === 'playing' &&
    state.phase === 'playing' &&
    (room.mode === 'pass_and_play' || room.activeSeat === mySeatIndex);
  const activeSeat = room.activeSeat;
  const charges = state.powerUpCharges[activeSeat] ?? { extra_turn: 0, freeze_move: 0, double_score: 0 };

  // Clear local staged cell whenever turn, board, or round updates
  useEffect(() => {
    setStagedCell(null);
  }, [room.activeSeat, state.roundNumber, state.board.join(',')]);

  useEffect(() => {
    if (state.winningLine) {
      sfx.playVictory();
    }
  }, [state.winningLine]);

  const handleCellTap = (cellIdx: number) => {
    if (!isMyTurn) return;
    if (state.board[cellIdx] !== null) return;
    if (state.activePowerUp !== 'freeze_move' && state.frozenCells.includes(cellIdx)) return;

    sfx.playClick();
    // Tap once to stage a glowing hologram preview; tap again (or tap CONFIRM) to lock in!
    if (stagedCell === cellIdx) {
      sfx.playHop();
      setStagedCell(null);
      onAction({ type: 'confirm', cell: cellIdx });
    } else {
      setStagedCell(cellIdx);
    }
  };

  const handleConfirm = () => {
    if (!isMyTurn) return;
    const targetCell =
      stagedCell !== null
        ? stagedCell
        : state.board.findIndex((v, i) => v === null && !state.frozenCells.includes(i));
    if (targetCell === -1) return;
    sfx.playHop();
    setStagedCell(null);
    onAction({ type: 'confirm', cell: targetCell });
  };

  const winStart = state.winningLine ? CELL_CENTERS[state.winningLine[0]] : null;
  const winEnd = state.winningLine ? CELL_CENTERS[state.winningLine[2]] : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, minHeight: 0, justifyContent: 'space-evenly', padding: '4px 0' }}>
      {/* Round / Winner Headline Banner */}
      <div style={{ textAlign: 'center', padding: '0 8px' }}>
        {state.winningLine ? (
          <>
            <div className="gold-title" style={{ fontSize: 22, lineHeight: 1.05 }}>
              WINNER! 3-IN-A-ROW! 🏆🔥
            </div>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#fde047', marginTop: 2 }}>
              ROUND {state.roundNumber} COMPLETE • FIRST TO {state.targetWins} WINS
            </div>
          </>
        ) : (
          <div
            style={{
              display: 'inline-block',
              padding: '4px 14px',
              borderRadius: 999,
              background: 'rgba(8, 20, 46, 0.85)',
              border: '1px solid rgba(56, 232, 255, 0.45)',
              fontSize: 11,
              fontWeight: 800,
              color: '#bae6fd',
              letterSpacing: '0.07em',
            }}
          >
            ROUND {state.roundNumber} • BEST OF 3
            {state.activePowerUp
              ? ` • ${state.activePowerUp.replace('_', ' ').toUpperCase()} ARMED`
              : stagedCell !== null
              ? ' • TAP CONFIRM TO LOCK IN'
              : ' • TAP A TILE'}
          </div>
        )}
      </div>

      {/* Neon-Lit Metallic Futuristic 3x3 Board (perfectly sized with zero emoji rail overlap!) */}
      <div
        style={{
          position: 'relative',
          width: 'calc(100% - 22px)',
          maxWidth: 328,
          aspectRatio: '1 / 1',
          padding: 12,
          borderRadius: 22,
          background: 'linear-gradient(145deg, #1b2f5e 0%, #09132c 100%)',
          border: '3px solid #eab308',
          boxShadow:
            '0 18px 36px rgba(0,0,0,0.85), -4px 0 24px rgba(56, 232, 255, 0.45), 4px 0 24px rgba(236, 72, 153, 0.45), inset 0 2px 4px rgba(255,255,255,0.28)',
          transform: 'perspective(820px) rotateX(6deg)',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gridTemplateRows: 'repeat(3, 1fr)',
            gap: 9,
            width: '100%',
            height: '100%',
          }}
        >
          {state.board.map((owner, idx) => {
            const isSelected = stagedCell === idx;
            const isFrozen = state.frozenCells.includes(idx);
            const isWinCell = state.winningLine?.includes(idx) ?? false;

            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleCellTap(idx)}
                disabled={!isMyTurn || owner !== null || (isFrozen && state.activePowerUp !== 'freeze_move')}
                aria-label={`Grid cell ${idx + 1}${owner === 0 ? ' X' : owner === 1 ? ' O' : isFrozen ? ' Frozen Shield' : ' Empty'}`}
                style={{
                  position: 'relative',
                  borderRadius: 14,
                  border: isWinCell
                    ? '2.5px solid #fde047'
                    : isSelected
                    ? '2.5px solid #38e8ff'
                    : isFrozen
                    ? '2px solid #38bdf8'
                    : '1.5px solid rgba(148, 163, 184, 0.48)',
                  background: isWinCell
                    ? 'radial-gradient(circle, rgba(251, 146, 60, 0.48), rgba(30, 41, 59, 0.95))'
                    : isSelected
                    ? 'radial-gradient(circle, rgba(56, 232, 255, 0.35), rgba(15, 23, 42, 0.95))'
                    : 'linear-gradient(145deg, rgba(32, 52, 92, 0.94), rgba(11, 20, 42, 0.98))',
                  boxShadow: isWinCell
                    ? '0 0 22px rgba(250, 204, 21, 0.85), inset 0 0 12px rgba(254, 240, 138, 0.45)'
                    : isSelected
                    ? '0 0 16px rgba(56, 232, 255, 0.7)'
                    : 'inset 0 2px 6px rgba(0,0,0,0.65), 0 3px 8px rgba(0,0,0,0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: isMyTurn && owner === null ? 'pointer' : 'default',
                  padding: 0,
                  overflow: 'hidden',
                }}
              >
                {/* Glossy Beveled Ruby-Gold X Piece */}
                {owner === 0 && (
                  <svg viewBox="0 0 100 100" width="76%" height="76%" style={{ filter: 'drop-shadow(0 0 12px rgba(255, 59, 92, 0.85))' }}>
                    <defs>
                      <linearGradient id={`rubyX_${idx}`} x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#fda4af" />
                        <stop offset="35%" stopColor="#ef4444" />
                        <stop offset="75%" stopColor="#b91c1c" />
                        <stop offset="100%" stopColor="#7f1d1d" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M 22 14 L 50 42 L 78 14 L 86 22 L 58 50 L 86 78 L 78 86 L 50 58 L 22 86 L 14 78 L 42 50 L 14 22 Z"
                      fill={`url(#rubyX_${idx})`}
                      stroke="#fde047"
                      strokeWidth="4.5"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}

                {/* Glowing Electric-Blue Neon Ring O Piece */}
                {owner === 1 && (
                  <svg viewBox="0 0 100 100" width="76%" height="76%" style={{ filter: 'drop-shadow(0 0 14px rgba(56, 232, 255, 0.9))' }}>
                    <circle cx="50" cy="50" r="32" fill="none" stroke="#facc15" strokeWidth="14" />
                    <circle cx="50" cy="50" r="32" fill="none" stroke="#0284c7" strokeWidth="9" />
                    <circle cx="50" cy="50" r="32" fill="none" stroke="#7dd3fc" strokeWidth="3.5" />
                    <circle cx="50" cy="50" r="24" fill="none" stroke="#e0f2fe" strokeWidth="1.5" strokeDasharray="8 6" />
                  </svg>
                )}

                {/* Translucent Blue Protective Shield Aura on Frozen/Locked Tile */}
                {isFrozen && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 5,
                      borderRadius: 11,
                      background: 'radial-gradient(circle, rgba(56, 189, 248, 0.35), rgba(14, 165, 233, 0.12))',
                      border: '2px solid #7dd3fc',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 22,
                      boxShadow: 'inset 0 0 14px rgba(125, 211, 252, 0.7)',
                    }}
                  >
                    <span>🛡️</span>
                    <span style={{ fontSize: 8, fontWeight: 900, color: '#e0f2fe' }}>FROZEN</span>
                  </div>
                )}

                {/* Hologram Preview for Staged Cell */}
                {isSelected && owner === null && (
                  <span
                    style={{
                      fontSize: 34,
                      fontWeight: 900,
                      color: activeSeat === 0 ? '#fda4af' : '#7dd3fc',
                      textShadow: activeSeat === 0 ? '0 0 12px #ef4444' : '0 0 12px #38bdf8',
                    }}
                  >
                    {state.activePowerUp === 'freeze_move' ? '❄️' : activeSeat === 0 ? 'X' : 'O'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Fiery Lightning Beam Connecting Winning 3-in-a-Row */}
        {winStart && winEnd && (
          <svg
            viewBox="0 0 100 100"
            style={{
              position: 'absolute',
              inset: 12,
              width: 'calc(100% - 24px)',
              height: 'calc(100% - 24px)',
              pointerEvents: 'none',
            }}
          >
            <line x1={winStart[0]} y1={winStart[1]} x2={winEnd[0]} y2={winEnd[1]} stroke="#f97316" strokeWidth="6" strokeLinecap="round" opacity="0.78" />
            <line x1={winStart[0]} y1={winStart[1]} x2={winEnd[0]} y2={winEnd[1]} stroke="#fef08a" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        )}
      </div>

      {/* Bottom Controls Dock: EXTRA TURN | CONFIRM MOVE | FREEZE MOVE | DOUBLE SCORE */}
      <div className="controls-dock">
        <button
          type="button"
          className={`powerup-btn ${state.activePowerUp === 'extra_turn' ? 'armed' : ''}`}
          disabled={!room.powerUpsEnabled || !isMyTurn || charges.extra_turn <= 0}
          onClick={() => {
            sfx.playClick();
            onAction({ type: 'powerup', key: 'extra_turn' });
          }}
        >
          <div className="powerup-icon-orb" style={{ background: 'radial-gradient(circle, #f59e0b, #92400e)' }}>
            ⏱️
            <span className="powerup-count">{charges.extra_turn}</span>
          </div>
          <span>EXTRA TURN</span>
        </button>

        <button
          type="button"
          className="gold-cta-btn"
          style={{ minWidth: 122 }}
          disabled={!isMyTurn}
          onClick={handleConfirm}
        >
          <span style={{ fontSize: 10, whiteSpace: 'nowrap' }}>{stagedCell !== null ? 'CONFIRM' : 'TAP TO PLACE'}</span>
          <span style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{stagedCell !== null ? `CELL #${stagedCell + 1}` : 'CONFIRM'}</span>
        </button>

        <button
          type="button"
          className={`powerup-btn ${state.activePowerUp === 'freeze_move' ? 'armed' : ''}`}
          disabled={!room.powerUpsEnabled || !isMyTurn || charges.freeze_move <= 0}
          onClick={() => {
            sfx.playClick();
            onAction({ type: 'powerup', key: 'freeze_move' });
          }}
        >
          <div className="powerup-icon-orb" style={{ background: 'radial-gradient(circle, #38bdf8, #0369a1)' }}>
            ❄️
            <span className="powerup-count">{charges.freeze_move}</span>
          </div>
          <span>FREEZE</span>
        </button>

        <button
          type="button"
          className={`powerup-btn ${state.activePowerUp === 'double_score' || state.doubleScoreActive ? 'armed' : ''}`}
          disabled={!room.powerUpsEnabled || !isMyTurn || charges.double_score <= 0}
          onClick={() => {
            sfx.playClick();
            onAction({ type: 'powerup', key: 'double_score' });
          }}
        >
          <div className="powerup-icon-orb" style={{ background: 'radial-gradient(circle, #eab308, #854d0e)' }}>
            📈
            <span className="powerup-count">{charges.double_score}</span>
          </div>
          <span>2X SCORE</span>
        </button>
      </div>
    </div>
  );
};
