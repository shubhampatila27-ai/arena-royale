import React, { useEffect, useState } from 'react';
import { ArrowLeft, Share2, Trophy, CalendarCheck, MessageSquareMore, Flame, Clock } from 'lucide-react';
import {
  FloatingFeedback,
  ReactionEvent,
  RoomState,
  getCountryName,
} from '@shared/types';
import { AvatarPortrait } from './AvatarPortrait';
import { ReactionRail } from './ReactionRail';

const CONFETTI_COLORS = ['#facc15', '#38bdf8', '#f43f5e', '#4ade80', '#fb923c', '#e879f9'];

const GAME_TITLES: Record<RoomState['gameId'], { main: string; sub: string; bg: string }> = {
  ludo: { main: 'LUDO ROYALE', sub: 'MASTER LEAGUE', bg: '/bg/ludo.jpg' },
  snakes: { main: 'SNAKES & LADDERS', sub: 'WORLD TOUR', bg: '/bg/snakes.jpg' },
  carrom: { main: 'CARROM STAR', sub: 'PRO CHAMPIONS', bg: '/bg/carrom.jpg' },
  tictactoe: { main: 'TIC-TAC-TOE BLITZ', sub: 'GRAND FINALS', bg: '/bg/tictactoe.jpg' },
};

interface ArenaShellProps {
  room: RoomState;
  mySeatIndex: number;
  reactions: ReactionEvent[];
  feedbacks: FloatingFeedback[];
  shaking: boolean;
  missionProgressPct: number;
  onExit: () => void;
  onOpenInvite: () => void;
  onOpenLeaderboard: () => void;
  onOpenMissions: () => void;
  onSendReaction: (kind: 'emoji' | 'nudge', text: string) => void;
  onRematch: () => void;
  children: React.ReactNode;
}

export const ArenaShell: React.FC<ArenaShellProps> = ({
  room,
  mySeatIndex,
  reactions,
  feedbacks,
  shaking,
  missionProgressPct,
  onExit,
  onOpenInvite,
  onOpenLeaderboard,
  onOpenMissions,
  onSendReaction,
  onRematch,
  children,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(12);
  const [nudgeOpen, setNudgeOpen] = useState(false);

  useEffect(() => {
    const tick = () => {
      const rem = Math.max(0, Math.ceil((room.turnEndsAt - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [room.turnEndsAt]);

  const meta = GAME_TITLES[room.gameId];
  const isMyTurn = room.mode === 'pass_and_play' || room.activeSeat === mySeatIndex;
  const activePlayer = room.players[room.activeSeat];
  const isMatchPoint =
    room.gameState.kind === 'tictactoe' &&
    (room.gameState.roundScores[0] >= room.gameState.targetWins - 1 ||
      room.gameState.roundScores[1] >= room.gameState.targetWins - 1);

  const useInlineEmojiBar = room.gameId === 'carrom';

  return (
    <div
      className={`arena-viewport ${room.gameId === 'snakes' ? 'theme-snakes' : ''} ${shaking ? 'screen-shake' : ''}`}
      style={{ backgroundImage: `url('${meta.bg}')` }}
    >
      {/* Subtle Golden & Stadium Confetti Particles */}
      <div className="confetti-layer" aria-hidden="true">
        {Array.from({ length: 10 }).map((_, i) => (
          <span
            key={i}
            className="confetti-bit"
            style={{
              left: `${(i * 9.7 + 4) % 96}%`,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i * 0.7) % 6}s`,
              animationDuration: `${6 + (i % 3)}s`,
            }}
          />
        ))}
      </div>

      {/* Unified Top HUD */}
      <header className="arena-top-hud">
        <div className="hud-title-row">
          <button type="button" className="hud-icon-btn" onClick={onExit} aria-label="Back to Arena Hub">
            <ArrowLeft size={17} />
          </button>

          <div style={{ textAlign: 'center', flex: 1, minWidth: 0 }}>
            <div
              className="gold-title"
              style={{
                fontSize: meta.main.length > 13 ? 11.5 : 13.5,
                lineHeight: 1.08,
                letterSpacing: '0.01em',
                whiteSpace: 'nowrap',
              }}
            >
              {meta.main}
            </div>
            <div
              style={{
                fontSize: 9.5,
                fontWeight: 800,
                letterSpacing: '0.14em',
                color: '#fde68a',
                textShadow: '0 1px 4px rgba(0,0,0,0.9)',
                whiteSpace: 'nowrap',
              }}
            >
              {meta.sub}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
            <div className="pot-badge" title="Prize Pool">
              <span>🪙</span>
              <span>${room.potGold.toLocaleString()}</span>
              <span style={{ fontSize: 10 }}>💎</span>
            </div>
            <button
              type="button"
              className="hud-icon-btn"
              onClick={onOpenInvite}
              title={`Room ${room.roomCode} — Invite Friends`}
              aria-label="Invite Friends"
            >
              <Share2 size={15} />
            </button>
          </div>
        </div>

        {/* Turn Timer Banner */}
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <div className={`turn-pill ${secondsLeft <= 5 ? 'urgent' : ''}`}>
            <span>
              {room.status === 'finished'
                ? 'MATCH COMPLETE 🏆'
                : isMatchPoint
                ? 'MATCH POINT!'
                : isMyTurn
                ? 'YOUR TURN!'
                : `${activePlayer?.nickname ?? 'PLAYER'}'S TURN`}
            </span>
            {room.status === 'playing' && (
              <>
                <Clock size={11} />
                <span>0:{secondsLeft.toString().padStart(2, '0')}</span>
              </>
            )}
          </div>
          {room.mode === 'private_link' && (
            <button
              type="button"
              onClick={onOpenInvite}
              style={{
                padding: '2px 8px',
                borderRadius: 999,
                border: '1px solid #facc15',
                background: 'rgba(180, 83, 9, 0.5)',
                color: '#fef08a',
                fontSize: 10,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              CODE: {room.roomCode}
            </button>
          )}
        </div>
      </header>

      {/* Player Cards with Explicit Color/Piece Indicators, Fire-Aura Streaks & Speech Bubbles */}
      <section
        className={`players-strip ${room.players.length > 4 ? 'compact-row' : ''}`}
        aria-label="Players in Match"
      >
        {room.players.map((p) => {
          const isActive = room.status === 'playing' && room.activeSeat === p.seatIndex;
          const activeReaction = reactions.find((r) => r.senderSeat === p.seatIndex);

          return (
            <div
              key={p.seatIndex}
              className={`player-card ${isActive ? 'active' : ''} ${isActive && p.streak >= 3 ? 'fire-streak' : ''}`}
              style={{
                borderColor: isActive ? '#fde047' : `${p.color}cc`,
                background: isActive
                  ? `linear-gradient(135deg, ${p.color}44 0%, rgba(16, 39, 82, 0.95) 65%)`
                  : undefined,
              }}
            >
              <AvatarPortrait
                config={p.avatar}
                mood={p.mood}
                size={room.players.length > 4 ? 30 : 34}
                ringColor={p.color}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {/* Clear Player Piece / Color Badge */}
                  {room.gameId === 'tictactoe' ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 15,
                        height: 15,
                        borderRadius: 4,
                        fontSize: 10,
                        fontWeight: 900,
                        background: p.seatIndex === 0 ? '#dc2626' : '#0284c7',
                        border: '1px solid #fde047',
                        color: '#fff',
                        flexShrink: 0,
                      }}
                    >
                      {p.seatIndex === 0 ? 'X' : 'O'}
                    </span>
                  ) : room.gameId === 'carrom' ? (
                    <span
                      style={{
                        display: 'inline-block',
                        width: 11,
                        height: 11,
                        borderRadius: '50%',
                        background: p.seatIndex % 2 === 0 ? '#f8fafc' : '#1e293b',
                        border: p.seatIndex % 2 === 0 ? '1.5px solid #94a3b8' : '1.5px solid #e2e8f0',
                        flexShrink: 0,
                      }}
                      title={p.seatIndex % 2 === 0 ? 'White Coins' : 'Black Coins'}
                    />
                  ) : (
                    <span
                      style={{
                        display: 'inline-block',
                        width: 9,
                        height: 9,
                        borderRadius: '50%',
                        background: p.color,
                        border: '1.5px solid #fff',
                        boxShadow: `0 0 6px ${p.color}`,
                        flexShrink: 0,
                      }}
                      title={p.colorName}
                    />
                  )}
                  <span
                    style={{
                      fontSize: room.players.length > 4 ? 9.5 : 10.5,
                      fontWeight: 800,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      color: '#fff',
                    }}
                  >
                    {p.seatIndex === mySeatIndex
                      ? `YOU (${p.nickname.replace(/^YOU\s*\(?|\)$/gi, '') || 'ALEX'})`
                      : p.nickname}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2, flexWrap: 'nowrap' }}>
                  {p.streak >= 3 ? (
                    <span className="streak-badge">
                      x{p.streak} <Flame size={8} fill="currentColor" />
                    </span>
                  ) : (
                    <span style={{ fontSize: 8.5, color: '#94a3b8', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {getCountryName(p.avatar.countryCode)}
                    </span>
                  )}
                  <span
                    style={{
                      fontSize: 9.5,
                      fontWeight: 800,
                      color: '#fde047',
                      fontFamily: 'var(--font-hud)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {room.gameId === 'carrom'
                      ? `${p.score} / 9`
                      : room.gameId === 'tictactoe'
                      ? `SCORE: ${p.score}`
                      : room.gameId === 'snakes'
                      ? `TILE ${p.score || 1}/100`
                      : `HOME ${p.score}/4`}
                  </span>
                </div>
              </div>

              {/* Speech Bubble for Quick Reactions & Nudges */}
              {activeReaction && (
                <div className="nudge-bubble" role="status">
                  {activeReaction.text}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Carrom uses the exact horizontal emoji bar under the opponent card so right power-ups stay 100% clear */}
      {useInlineEmojiBar && (
        <ReactionRail
          gameId={room.gameId}
          layout="inline"
          onSend={onSendReaction}
          nudgeMenuOpen={nudgeOpen}
          onToggleNudgeMenu={() => setNudgeOpen((v) => !v)}
        />
      )}

      {/* Main Game Board + Controls Slot (reserves 34px right gutter when right-edge emoji rail is active!) */}
      <main
        style={{
          position: 'relative',
          zIndex: 10,
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          paddingRight: useInlineEmojiBar ? 0 : 34,
        }}
      >
        {children}

        {/* Victory Overlay Banner */}
        {room.status === 'finished' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 42,
              background: 'rgba(4, 12, 30, 0.82)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 44, marginBottom: 4 }}>🏆🎆👑</div>
            <div className="gold-title" style={{ fontSize: 26, lineHeight: 1.1 }}>
              {room.winnerSeat !== null ? `${room.players[room.winnerSeat]?.nickname} WINS!` : 'CHAMPION!'}
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#fde047', margin: '6px 0 16px' }}>
              +5,000 COINS! • STREAK BOOSTED 🔥
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="gold-cta-btn"
                style={{ height: 46, padding: '0 22px' }}
                onClick={onRematch}
              >
                PLAY REMATCH
              </button>
              <button
                type="button"
                className="arena-pill"
                style={{ padding: '0 16px', fontSize: 13 }}
                onClick={onExit}
              >
                ARENA HUB
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Non-overlapping Edge Emoji Rail for Ludo, Snakes & TTT */}
      {!useInlineEmojiBar && (
        <ReactionRail
          gameId={room.gameId}
          layout="edge"
          onSend={onSendReaction}
          nudgeMenuOpen={nudgeOpen}
          onToggleNudgeMenu={() => setNudgeOpen((v) => !v)}
        />
      )}

      {/* Juicy Floating Popups */}
      <div className="feedback-overlay" aria-live="polite">
        {feedbacks.map((fb) => (
          <div key={fb.id} className="feedback-toast">
            <div className="gold-title" style={{ fontSize: 19 }}>
              {fb.text}
            </div>
            {fb.subtext && (
              <div style={{ fontSize: 11, fontWeight: 900, color: '#fef08a', letterSpacing: '0.06em' }}>
                {fb.subtext}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Unified Dark-Navy Bottom Bar */}
      <nav className="arena-bottom-nav" aria-label="Arena Navigation">
        <button type="button" className="nav-item-btn" onClick={onOpenLeaderboard}>
          <Trophy size={16} color="#facc15" />
          <span>LEADERBOARD</span>
        </button>

        <button type="button" className="nav-item-btn" onClick={onOpenMissions}>
          <CalendarCheck size={16} color="#38bdf8" />
          <span>DAILY MISSIONS</span>
        </button>

        <button
          type="button"
          className="chest-progress-wrap"
          onClick={onOpenMissions}
          title="Daily Chest Rewards Progress"
          style={{ cursor: 'pointer' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 8.5, fontWeight: 800, color: '#fde68a' }}>
            <span>🏆 REWARDS</span>
            <span>{missionProgressPct}% 🧰</span>
          </div>
          <div className="chest-bar-track">
            <div className="chest-bar-fill" style={{ width: `${missionProgressPct}%` }} />
          </div>
        </button>

        <button
          type="button"
          className="hud-icon-btn"
          style={{
            borderColor: nudgeOpen ? '#4ade80' : '#facc15',
            background: nudgeOpen ? 'linear-gradient(180deg, #15803d, #14532d)' : undefined,
          }}
          onClick={() => setNudgeOpen((v) => !v)}
          aria-label="Open Quick Preset Nudges"
        >
          <MessageSquareMore size={16} />
        </button>
      </nav>
    </div>
  );
};
