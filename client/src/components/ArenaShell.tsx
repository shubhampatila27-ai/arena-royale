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

const GAME_TITLES: Record<RoomState['gameId'], { main: string; sub: string }> = {
  ludo: { main: 'LUDO ROYALE', sub: 'MASTER LEAGUE' },
  snakes: { main: 'SNAKES & LADDERS:', sub: 'WORLD TOUR' },
  carrom: { main: 'CARROM STAR:', sub: 'PRO CHAMPIONS' },
  tictactoe: { main: 'TIC-TAC-TOE BLITZ:', sub: 'GRAND FINALS' },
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

  const title = GAME_TITLES[room.gameId];
  const isMyTurn = room.mode === 'pass_and_play' || room.activeSeat === mySeatIndex;
  const activePlayer = room.players[room.activeSeat];
  const isMatchPoint =
    room.gameState.kind === 'tictactoe' &&
    (room.gameState.roundScores[0] >= room.gameState.targetWins - 1 ||
      room.gameState.roundScores[1] >= room.gameState.targetWins - 1);

  const themeClass =
    room.gameId === 'snakes'
      ? 'theme-snakes'
      : room.gameId === 'tictactoe'
      ? 'theme-tictactoe'
      : '';

  return (
    <div className={`arena-viewport ${themeClass} ${shaking ? 'screen-shake' : ''}`}>
      {/* Stadium Floodlights & Crowd Silhouette */}
      <div className="stadium-lights" aria-hidden="true">
        <div className="floodlight-beam left" />
        <div className="floodlight-beam right" />
        <div className="crowd-bokeh" />
      </div>

      {/* Golden & Stadium Confetti Particles */}
      <div className="confetti-layer" aria-hidden="true">
        {Array.from({ length: 14 }).map((_, i) => (
          <span
            key={i}
            className="confetti-bit"
            style={{
              left: `${(i * 7.3) % 98}%`,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i * 0.55) % 6}s`,
              animationDuration: `${5.5 + (i % 4)}s`,
            }}
          />
        ))}
      </div>

      {/* Unified Top HUD */}
      <header className="arena-top-hud">
        <div className="hud-title-row">
          <button type="button" className="hud-icon-btn" onClick={onExit} aria-label="Back to Arena Hub">
            <ArrowLeft size={18} />
          </button>

          <div style={{ textAlign: 'center', flex: 1, minWidth: 0 }}>
            <div className="gold-title" style={{ fontSize: 15, lineHeight: 1.05 }}>
              {title.main}
            </div>
            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: '0.14em',
                color: '#fde68a',
                textShadow: '0 1px 4px rgba(0,0,0,0.8)',
              }}
            >
              {title.sub}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <div className="pot-badge" title="Prize Pool">
              <span>🪙</span>
              <span>${room.potGold.toLocaleString()}</span>
              <span style={{ fontSize: 11 }}>💎</span>
            </div>
            <button
              type="button"
              className="hud-icon-btn"
              onClick={onOpenInvite}
              title={`Room ${room.roomCode} — Invite Friends`}
              aria-label="Invite Friends"
            >
              <Share2 size={16} />
            </button>
          </div>
        </div>

        {/* Turn Timer Banner */}
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 6 }}>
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
                <Clock size={12} />
                <span>0:{secondsLeft.toString().padStart(2, '0')}</span>
              </>
            )}
          </div>
          {room.mode === 'private_link' && (
            <button
              type="button"
              onClick={onOpenInvite}
              style={{
                padding: '3px 9px',
                borderRadius: 999,
                border: '1px solid #facc15',
                background: 'rgba(180, 83, 9, 0.45)',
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

      {/* Player Cards with Fire-Aura Streaks & Animated Speech Bubbles */}
      <section
        className={`players-strip ${room.players.length > 4 ? 'compact-row' : ''}`}
        aria-label="Players in Match"
      >
        {room.players.map((p) => {
          const isActive = room.status === 'playing' && room.activeSeat === p.seatIndex;
          const hasFireStreak = isActive || p.streak >= 4;
          const activeReaction = reactions.find((r) => r.senderSeat === p.seatIndex);
          const scoreLabel =
            room.gameId === 'carrom'
              ? `${p.seatIndex % 2 === 0 ? '⚪' : '⚫'} ${p.score} / 9`
              : room.gameId === 'tictactoe'
              ? `SCORE: ${p.score}`
              : room.gameId === 'snakes'
              ? `TILE ${p.score || 1}/100`
              : `HOME ${p.score}/4`;

          return (
            <div
              key={p.seatIndex}
              className={`player-card ${isActive ? 'active' : ''} ${hasFireStreak && isActive ? 'fire-streak' : ''}`}
              style={{ borderColor: isActive ? '#facc15' : `${p.color}88` }}
            >
              <AvatarPortrait
                config={p.avatar}
                mood={p.mood}
                size={room.players.length > 4 ? 32 : 38}
                ringColor={p.color}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: room.players.length > 4 ? 10 : 11,
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    color: '#fff',
                  }}
                >
                  {p.seatIndex === mySeatIndex ? `YOU (${p.nickname.replace(/^YOU\s*\(?|\)$/gi, '') || 'ALEX'})` : p.nickname}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                  {p.streak >= 3 ? (
                    <span className="streak-badge">
                      STREAK x{p.streak} <Flame size={9} fill="currentColor" />
                    </span>
                  ) : (
                    <span style={{ fontSize: 9, color: '#94a3b8', fontWeight: 700 }}>
                      {getCountryName(p.avatar.countryCode)}
                    </span>
                  )}
                  <span style={{ fontSize: 9, fontWeight: 800, color: '#fde047', fontFamily: 'var(--font-hud)' }}>
                    {scoreLabel}
                  </span>
                </div>
              </div>

              {/* Speech Bubble for Quick Reactions & Nudges (auto-fades after 2.5s) */}
              {activeReaction && (
                <div className="nudge-bubble" role="status">
                  {activeReaction.text}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Main Game Board + Controls Slot */}
      <main
        style={{
          position: 'relative',
          zIndex: 10,
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '2px 0',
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
              background: 'rgba(4, 12, 30, 0.78)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 48, marginBottom: 4 }}>🏆🎆👑</div>
            <div className="gold-title" style={{ fontSize: 28, lineHeight: 1.1 }}>
              {room.winnerSeat !== null ? `${room.players[room.winnerSeat]?.nickname} WINS!` : 'CHAMPION!'}
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#fde047', margin: '6px 0 18px' }}>
              +5,000 COINS! • STREAK BOOSTED 🔥
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="gold-cta-btn"
                style={{ height: 48, padding: '0 24px' }}
                onClick={onRematch}
              >
                PLAY REMATCH
              </button>
              <button
                type="button"
                className="arena-pill"
                style={{ padding: '0 18px', fontSize: 13 }}
                onClick={onExit}
              >
                ARENA HUB
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Floating Right-Edge Emoji Rail & Preset Nudge Menu */}
      <ReactionRail
        gameId={room.gameId}
        onSend={onSendReaction}
        nudgeMenuOpen={nudgeOpen}
        onToggleNudgeMenu={() => setNudgeOpen((v) => !v)}
      />

      {/* Juicy Floating Popups (+2,500 COINS!, +1,500 PTS!, KNOCKOUT!) */}
      <div className="feedback-overlay" aria-live="polite">
        {feedbacks.map((fb) => (
          <div key={fb.id} className="feedback-toast">
            <div className="gold-title" style={{ fontSize: 20 }}>
              {fb.text}
            </div>
            {fb.subtext && (
              <div style={{ fontSize: 12, fontWeight: 900, color: '#fef08a', letterSpacing: '0.06em' }}>
                {fb.subtext}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Unified Dark-Navy Bottom Bar */}
      <nav className="arena-bottom-nav" aria-label="Arena Navigation">
        <button type="button" className="nav-item-btn" onClick={onOpenLeaderboard}>
          <Trophy size={18} color="#facc15" />
          <span>LEADERBOARD</span>
        </button>

        <button type="button" className="nav-item-btn" onClick={onOpenMissions}>
          <CalendarCheck size={18} color="#38bdf8" />
          <span>{room.gameId === 'ludo' ? 'DAILY CHALLENGES' : room.gameId === 'carrom' ? 'DAILY REWARDS' : 'DAILY MISSIONS'}</span>
        </button>

        <button
          type="button"
          className="chest-progress-wrap"
          onClick={onOpenMissions}
          title="Daily Reward Progress"
          style={{ cursor: 'pointer' }}
        >
          <span style={{ fontSize: 14 }}>🏆</span>
          <div className="chest-bar-track">
            <div className="chest-bar-fill" style={{ width: `${missionProgressPct}%` }} />
          </div>
          <span style={{ fontSize: 15 }}>🧰</span>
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
          <MessageSquareMore size={18} />
        </button>
      </nav>
    </div>
  );
};
