import React, { useEffect, useMemo, useState } from 'react';
import { Settings, Trophy, CalendarCheck, Sparkles, Link2, Users, Bot, Smartphone, Zap } from 'lucide-react';
import {
  AvatarConfig,
  DailyMission,
  DEFAULT_AVATARS,
  FloatingFeedback,
  GameId,
  LeaderboardEntry,
  ReactionEvent,
  RoomMode,
  RoomState,
} from '@shared/types';
import { arenaNet } from './net/arenaClient';
import { AvatarPortrait, AvatarStudioModal } from './components/AvatarPortrait';
import { ArenaShell } from './components/ArenaShell';
import { InviteModal } from './components/InviteModal';
import { LeaderboardModal, MissionsModal, SettingsModal } from './components/ArenaOverlays';
import { LudoBoard } from './games/ludo/LudoBoard';
import { SnakesBoard } from './games/snakes/SnakesBoard';
import { CarromBoard, CarromShotFx } from './games/carrom/CarromBoard';
import { TicTacToeBoard } from './games/tictactoe/TicTacToeBoard';
import { sfx } from './audio/sfx';

const PROFILE_KEY = 'arena_royale_player_v1';

interface StoredProfile {
  playerId: string;
  nickname: string;
  avatar: AvatarConfig;
  streak: number;
  coins: number;
}

function loadOrCreateProfile(): StoredProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return JSON.parse(raw) as StoredProfile;
  } catch {
    // ignore
  }
  const fresh: StoredProfile = {
    playerId: `p_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`,
    nickname: 'ALEX',
    avatar: DEFAULT_AVATARS[0],
    streak: 4,
    coins: 250000,
  };
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(fresh));
  } catch {
    // ignore
  }
  return fresh;
}

const INITIAL_MISSIONS: DailyMission[] = [
  { id: 'm1', title: 'Play 1 Arena Match', progress: 0, target: 1, rewardCoins: 2500, claimed: false },
  { id: 'm2', title: 'Send 2 Quick Nudges / Emojis', progress: 0, target: 2, rewardCoins: 1500, claimed: false },
  { id: 'm3', title: 'Activate a Power-Up in Combat', progress: 0, target: 1, rewardCoins: 3000, claimed: false },
];

const GAME_CARDS: {
  id: GameId;
  title: string;
  subtitle: string;
  pot: string;
  players: string;
  badge: string;
  accent: string;
  emoji: string;
}[] = [
  {
    id: 'ludo',
    title: 'LUDO ROYALE',
    subtitle: 'Master League • 4 / 5 / 6-Arm 3D Boards',
    pot: '$5,000,000 GOLD',
    players: '2–6 Players',
    badge: 'CASTLE ROYALE',
    accent: '#ef4444',
    emoji: '🏰',
  },
  {
    id: 'snakes',
    title: 'SNAKES & LADDERS',
    subtitle: 'World Tour • 3D Stepped Temple Mountain',
    pot: '$3,500,000 GOLD',
    players: '2–6 Players',
    badge: 'WORLD TOUR',
    accent: '#22c55e',
    emoji: '🐍',
  },
  {
    id: 'carrom',
    title: 'CARROM STAR',
    subtitle: 'Pro Champions • Rigid-Body Physics & Aim Guide',
    pot: '$4,500,000 GOLD',
    players: '2P & 2v2 (4P)',
    badge: 'PRO PHYSICS',
    accent: '#eab308',
    emoji: '🎯',
  },
  {
    id: 'tictactoe',
    title: 'TIC-TAC-TOE BLITZ',
    subtitle: 'Grand Finals • Best-of-3 Neon Lightning Arena',
    pot: '$1,500,000 GOLD',
    players: '2 Players',
    badge: 'BLITZ FINALS',
    accent: '#38bdf8',
    emoji: '⚡',
  },
];

export const App: React.FC = () => {
  const [profile, setProfile] = useState<StoredProfile>(loadOrCreateProfile);
  const [selectedGame, setSelectedGame] = useState<GameId>('ludo');
  const [selectedMode, setSelectedMode] = useState<RoomMode>('vs_bots');
  const [playerCount, setPlayerCount] = useState<number>(4);
  const [ludoRules, setLudoRules] = useState<'royale' | 'classic'>('royale');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const [room, setRoom] = useState<RoomState | null>(null);
  const [mySeatIndex, setMySeatIndex] = useState<number>(0);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [feedbacks, setFeedbacks] = useState<FloatingFeedback[]>([]);
  const [shaking, setShaking] = useState(false);
  const [carromShotFx, setCarromShotFx] = useState<CarromShotFx | null>(null);
  const [carromLiveAim, setCarromLiveAim] = useState<{ seatIndex: number; strikerX: number; aimAngle: number; power: number } | null>(null);

  // Modals
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [missionsOpen, setMissionsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [muted, setMuted] = useState(false);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [missions, setMissions] = useState<DailyMission[]>(INITIAL_MISSIONS);

  const saveProfile = (next: StoredProfile) => {
    setProfile(next);
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // Update player counts automatically when switching selected game
  useEffect(() => {
    if (selectedGame === 'tictactoe') setPlayerCount(2);
    else if (selectedGame === 'carrom') setPlayerCount((c) => (c >= 4 ? 4 : 2));
    else setPlayerCount((c) => Math.max(2, Math.min(6, c)));
  }, [selectedGame]);

  // Wire up Socket.IO event listeners
  useEffect(() => {
    const sock = arenaNet.connect();

    const onRoomState = (nextState: RoomState) => {
      setRoom(nextState);
      if (nextState.status === 'finished' && nextState.winnerSeat !== null) {
        sfx.playVictory();
      }
    };

    const onReaction = (ev: ReactionEvent) => {
      sfx.playNudge();
      setReactions((prev) => [...prev.filter((r) => r.senderSeat !== ev.senderSeat), ev]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== ev.id));
      }, 2500);
    };

    const onFeedback = (fb: FloatingFeedback) => {
      setFeedbacks((prev) => [...prev, fb]);
      if (fb.variant === 'knockout' || fb.variant === 'winner' || fb.variant === 'pts') {
        setShaking(true);
        setTimeout(() => setShaking(false), 380);
      }
      if (fb.variant === 'knockout') sfx.playKnockout();
      setTimeout(() => {
        setFeedbacks((prev) => prev.filter((f) => f.id !== fb.id));
      }, 2200);
    };

    const onGameFx = (fx: Record<string, unknown>) => {
      if (fx.kind === 'carrom_shot') {
        setCarromShotFx({
          seatIndex: Number(fx.seatIndex),
          strikerX: Number(fx.strikerX),
          aimAngle: Number(fx.aimAngle),
          power: Number(fx.power),
          shotBoost: Boolean(fx.shotBoost),
          preShotPieces: (fx.preShotPieces as CarromShotFx['preShotPieces']) ?? [],
          ts: Date.now(),
        });
      }
    };

    const onCarromAim = (aim: { seatIndex: number; strikerX: number; aimAngle: number; power: number }) => {
      setCarromLiveAim(aim);
    };

    sock.on('room:state', onRoomState);
    sock.on('reaction:event', onReaction);
    sock.on('arena:feedback', onFeedback);
    sock.on('game:fx', onGameFx);
    sock.on('carrom:aim', onCarromAim);

    return () => {
      sock.off('room:state', onRoomState);
      sock.off('reaction:event', onReaction);
      sock.off('arena:feedback', onFeedback);
      sock.off('game:fx', onGameFx);
      sock.off('carrom:aim', onCarromAim);
    };
  }, []);

  // Frictionless deep-link join for /play/:roomCode (no mandatory signup wall!)
  useEffect(() => {
    const match = window.location.pathname.match(/\/play\/([A-Za-z0-9]{6})/i);
    if (match) {
      const code = match[1].toUpperCase();
      handleJoinRoom(code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bumpMission = (id: string) => {
    setMissions((prev) =>
      prev.map((m) => (m.id === id ? { ...m, progress: Math.min(m.target, m.progress + 1) } : m))
    );
  };

  const handleLaunchMatch = async () => {
    sfx.playClick();
    setStatusError(null);
    setConnecting(true);
    const res = await arenaNet.createRoom({
      gameId: selectedGame,
      mode: selectedMode,
      maxPlayers: selectedMode === 'quick_2p' ? 2 : playerCount,
      profile,
      powerUpsEnabled: selectedGame === 'ludo' ? ludoRules === 'royale' : true,
      ludoRulesMode: ludoRules,
    });
    setConnecting(false);
    if (!res.ok || !res.state) {
      setStatusError(res.error ?? 'Could not connect to multiplayer server.');
      return;
    }
    setRoom(res.state);
    setMySeatIndex(res.seatIndex ?? 0);
    bumpMission('m1');
    if (res.state.mode === 'private_link') {
      setInviteOpen(true);
    }
    try {
      window.history.replaceState({}, '', `/play/${res.state.roomCode}`);
    } catch {
      // ignore in file:// Android WebView
    }
  };

  const handleJoinRoom = async (codeRaw: string) => {
    const code = codeRaw.trim().toUpperCase();
    if (code.length < 4) {
      setStatusError('Enter a valid 6-character room code.');
      return;
    }
    sfx.playClick();
    setStatusError(null);
    setConnecting(true);
    const res = await arenaNet.joinRoom(code, profile);
    setConnecting(false);
    if (!res.ok || !res.state) {
      setStatusError(res.error ?? 'Room not found.');
      return;
    }
    setRoom(res.state);
    setMySeatIndex(res.seatIndex ?? 0);
    bumpMission('m1');
  };

  const openLeaderboard = async () => {
    sfx.playClick();
    setLeaderboardOpen(true);
    const entries = await arenaNet.fetchLeaderboard();
    setLeaderboard(entries);
  };

  const missionProgressPct = useMemo(() => {
    const done = missions.reduce((sum, m) => sum + Math.min(m.progress, m.target), 0);
    const total = missions.reduce((sum, m) => sum + m.target, 0);
    return Math.round((done / Math.max(1, total)) * 100);
  }, [missions]);

  const handleAction = (action: Record<string, unknown>) => {
    if (action.type === 'powerup') bumpMission('m3');
    arenaNet.sendAction(action);
  };

  const handleSendReaction = (kind: 'emoji' | 'nudge', text: string) => {
    bumpMission('m2');
    arenaNet.sendReaction(kind, text);
  };

  const handleExitRoom = () => {
    sfx.playClick();
    setRoom(null);
    setInviteOpen(false);
    try {
      window.history.replaceState({}, '', '/');
    } catch {
      // ignore
    }
  };

  // --- ACTIVE MATCH SCREEN ---
  if (room) {
    return (
      <>
        <ArenaShell
          room={room}
          mySeatIndex={mySeatIndex}
          reactions={reactions}
          feedbacks={feedbacks}
          shaking={shaking}
          missionProgressPct={missionProgressPct}
          onExit={handleExitRoom}
          onOpenInvite={() => setInviteOpen(true)}
          onOpenLeaderboard={openLeaderboard}
          onOpenMissions={() => {
            sfx.playClick();
            setMissionsOpen(true);
          }}
          onSendReaction={handleSendReaction}
          onRematch={() => {
            sfx.playClick();
            arenaNet.rematch(room.roomCode);
          }}
        >
          {room.status === 'lobby' ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 20,
                textAlign: 'center',
                gap: 12,
              }}
            >
              <div className="gold-title" style={{ fontSize: 22 }}>
                PRIVATE ARENA LOBBY
              </div>
              <div style={{ fontSize: 13, color: '#cbd5e1', maxWidth: 320 }}>
                Share room code <strong style={{ color: '#fde047' }}>{room.roomCode}</strong> with friends on WhatsApp or start now with AI Bots filling empty seats.
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="gold-cta-btn"
                  style={{ height: 48, padding: '0 22px' }}
                  onClick={() => setInviteOpen(true)}
                >
                  INVITE / START
                </button>
              </div>
            </div>
          ) : room.gameState.kind === 'ludo' ? (
            <LudoBoard room={room} state={room.gameState} mySeatIndex={mySeatIndex} onAction={handleAction} />
          ) : room.gameState.kind === 'snakes' ? (
            <SnakesBoard room={room} state={room.gameState} mySeatIndex={mySeatIndex} onAction={handleAction} />
          ) : room.gameState.kind === 'carrom' ? (
            <CarromBoard
              room={room}
              state={room.gameState}
              mySeatIndex={mySeatIndex}
              latestShotFx={carromShotFx}
              liveAim={carromLiveAim}
              onAction={handleAction}
            />
          ) : (
            <TicTacToeBoard room={room} state={room.gameState} mySeatIndex={mySeatIndex} onAction={handleAction} />
          )}
        </ArenaShell>

        <InviteModal
          open={inviteOpen}
          room={room}
          isHost={mySeatIndex === 0}
          onStartNow={() => arenaNet.startRoom(room.roomCode)}
          onClose={() => setInviteOpen(false)}
        />
        <LeaderboardModal open={leaderboardOpen} entries={leaderboard} onClose={() => setLeaderboardOpen(false)} />
        <MissionsModal
          open={missionsOpen}
          missions={missions}
          onClaim={(id) => {
            const target = missions.find((m) => m.id === id);
            if (!target || target.claimed) return;
            setMissions((prev) => prev.map((m) => (m.id === id ? { ...m, claimed: true } : m)));
            saveProfile({ ...profile, coins: profile.coins + target.rewardCoins });
          }}
          onClose={() => setMissionsOpen(false)}
        />
      </>
    );
  }

  // --- UNIFIED STADIUM ARENA HUB ---
  return (
    <div className="arena-viewport">
      <div className="stadium-lights" aria-hidden="true">
        <div className="floodlight-beam left" />
        <div className="floodlight-beam right" />
        <div className="crowd-bokeh" />
      </div>

      {/* Top Champion Profile Header */}
      <header className="arena-top-hud" style={{ padding: '12px 14px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <button
            type="button"
            onClick={() => {
              sfx.playClick();
              setAvatarOpen(true);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              background: 'rgba(16, 40, 82, 0.9)',
              border: '1.5px solid #facc15',
              borderRadius: 14,
              padding: '5px 10px 5px 6px',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            <AvatarPortrait config={profile.avatar} mood="streak" size={40} />
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontSize: 13, fontWeight: 900 }}>YOU ({profile.nickname})</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                <span className="streak-badge">STREAK x{profile.streak} 🔥</span>
                <span style={{ fontSize: 10, color: '#7dd3fc', fontWeight: 700 }}>EDIT AVATAR</span>
              </div>
            </div>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div className="pot-badge">
              🪙 ${profile.coins.toLocaleString()}
            </div>
            <button
              type="button"
              className="hud-icon-btn"
              onClick={() => {
                sfx.playClick();
                setSettingsOpen(true);
              }}
              aria-label="Arena Settings"
            >
              <Settings size={17} />
            </button>
          </div>
        </div>

        <div style={{ textAlign: 'center', marginTop: 10 }}>
          <h1 className="gold-title" style={{ margin: 0, fontSize: 24, lineHeight: 1.05 }}>
            ARENA ROYALE
          </h1>
          <div style={{ fontSize: 11, fontWeight: 800, color: '#bae6fd', letterSpacing: '0.14em' }}>
            UNIFIED MULTI-GAME ESPORTS STADIUM
          </div>
        </div>
      </header>

      {/* Main Scrollable Arena Selector */}
      <main style={{ position: 'relative', zIndex: 10, flex: 1, overflowY: 'auto', padding: '10px 14px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* 4 Glossy Game Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {GAME_CARDS.map((card) => {
            const active = selectedGame === card.id;
            return (
              <button
                key={card.id}
                type="button"
                className="game-hub-card"
                onClick={() => {
                  sfx.playClick();
                  setSelectedGame(card.id);
                }}
                style={{
                  borderColor: active ? '#fde047' : 'rgba(250, 204, 21, 0.3)',
                  boxShadow: active
                    ? `0 0 22px ${card.accent}88, inset 0 0 18px ${card.accent}33`
                    : undefined,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 26 }}>{card.emoji}</span>
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 900,
                      padding: '2px 7px',
                      borderRadius: 999,
                      background: `${card.accent}33`,
                      border: `1px solid ${card.accent}`,
                      color: '#fff',
                    }}
                  >
                    {card.players}
                  </span>
                </div>
                <div className="gold-title" style={{ fontSize: 14, lineHeight: 1.15 }}>
                  {card.title}
                </div>
                <div style={{ fontSize: 10, color: '#cbd5e1', marginTop: 3, lineHeight: 1.25 }}>
                  {card.subtitle}
                </div>
                <div style={{ fontSize: 10, fontWeight: 800, color: '#fde047', marginTop: 7, fontFamily: 'var(--font-hud)' }}>
                  🏆 {card.pot}
                </div>
              </button>
            );
          })}
        </div>

        {/* Match Setup Panel */}
        <section className="gold-panel" style={{ borderRadius: 18, padding: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: '#fde047', letterSpacing: '0.08em', marginBottom: 8 }}>
            CHOOSE MODE
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7, marginBottom: 12 }}>
            {(
              [
                { id: 'private_link', label: 'Private Link Room', icon: <Link2 size={14} /> },
                { id: 'quick_2p', label: 'Quick 2P Match', icon: <Zap size={14} /> },
                { id: 'vs_bots', label: 'vs AI Champions', icon: <Bot size={14} /> },
                { id: 'pass_and_play', label: 'Pass & Play', icon: <Smartphone size={14} /> },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`arena-pill ${selectedMode === m.id ? 'selected' : ''}`}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '8px 8px' }}
                onClick={() => {
                  sfx.playClick();
                  setSelectedMode(m.id);
                }}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          {/* Player Seat Count Selector */}
          {selectedGame !== 'tictactoe' && selectedMode !== 'quick_2p' && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 800, color: '#cbd5e1', marginBottom: 6 }}>
                <Users size={13} color="#facc15" />
                PLAYERS {selectedGame === 'ludo' ? '(4 / 5 / 6-ARM DYNAMIC BOARD)' : ''}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {(selectedGame === 'carrom' ? [2, 4] : [2, 3, 4, 5, 6]).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`arena-pill ${playerCount === n ? 'selected' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => {
                      sfx.playClick();
                      setPlayerCount(n);
                    }}
                  >
                    {selectedGame === 'carrom' && n === 4 ? '2v2 (4P)' : `${n}P`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Ludo Classic vs Royale Power-Ups Toggle */}
          {selectedGame === 'ludo' && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#cbd5e1', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Sparkles size={13} color="#facc15" /> LUDO RULESET
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`arena-pill ${ludoRules === 'royale' ? 'selected' : ''}`}
                  style={{ padding: '5px 10px' }}
                  onClick={() => setLudoRules('royale')}
                >
                  ROYALE (POWER-UPS)
                </button>
                <button
                  type="button"
                  className={`arena-pill ${ludoRules === 'classic' ? 'selected' : ''}`}
                  style={{ padding: '5px 10px' }}
                  onClick={() => setLudoRules('classic')}
                >
                  CLASSIC
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            className="gold-cta-btn"
            style={{ width: '100%', height: 54, borderRadius: 16, fontSize: 16 }}
            disabled={connecting}
            onClick={handleLaunchMatch}
          >
            {connecting
              ? 'ENTERING STADIUM...'
              : selectedMode === 'private_link'
              ? 'CREATE INVITE ROOM LINK'
              : `PLAY ${GAME_CARDS.find((g) => g.id === selectedGame)?.title}`}
          </button>
        </section>

        {/* Instant 6-Char Room Code Joiner */}
        <section
          style={{
            padding: 12,
            borderRadius: 16,
            background: 'rgba(10, 26, 56, 0.88)',
            border: '1.5px solid rgba(56, 189, 248, 0.45)',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 800, color: '#7dd3fc', marginBottom: 7 }}>
            HAVE A FRIEND&apos;S ROOM CODE? JOIN INSTANTLY
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="arena-input"
              maxLength={6}
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              placeholder="6-CHAR CODE (e.g. A7K9M2)"
              style={{ textTransform: 'uppercase', letterSpacing: '0.14em' }}
            />
            <button
              type="button"
              className="arena-pill selected"
              style={{ padding: '0 18px', fontSize: 13 }}
              disabled={connecting}
              onClick={() => handleJoinRoom(joinCodeInput)}
            >
              JOIN
            </button>
          </div>
          {statusError && (
            <div role="alert" style={{ marginTop: 8, fontSize: 12, fontWeight: 700, color: '#fda4af' }}>
              {statusError}
            </div>
          )}
        </section>
      </main>

      {/* Bottom Bar */}
      <nav className="arena-bottom-nav" aria-label="Hub Navigation">
        <button type="button" className="nav-item-btn" onClick={openLeaderboard}>
          <Trophy size={18} color="#facc15" />
          <span>LEADERBOARD</span>
        </button>

        <button
          type="button"
          className="nav-item-btn"
          onClick={() => {
            sfx.playClick();
            setMissionsOpen(true);
          }}
        >
          <CalendarCheck size={18} color="#38bdf8" />
          <span>DAILY MISSIONS</span>
        </button>

        <button
          type="button"
          className="chest-progress-wrap"
          onClick={() => setMissionsOpen(true)}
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
          onClick={() => {
            sfx.playClick();
            setAvatarOpen(true);
          }}
          aria-label="Open Avatar Studio"
        >
          🎨
        </button>
      </nav>

      {/* Modals */}
      <AvatarStudioModal
        open={avatarOpen}
        nickname={profile.nickname}
        avatar={profile.avatar}
        onSave={(nickname, avatar) => saveProfile({ ...profile, nickname, avatar })}
        onClose={() => setAvatarOpen(false)}
      />
      <LeaderboardModal open={leaderboardOpen} entries={leaderboard} onClose={() => setLeaderboardOpen(false)} />
      <MissionsModal
        open={missionsOpen}
        missions={missions}
        onClaim={(id) => {
          const target = missions.find((m) => m.id === id);
          if (!target || target.claimed) return;
          setMissions((prev) => prev.map((m) => (m.id === id ? { ...m, claimed: true } : m)));
          saveProfile({ ...profile, coins: profile.coins + target.rewardCoins });
        }}
        onClose={() => setMissionsOpen(false)}
      />
      <SettingsModal
        open={settingsOpen}
        muted={muted}
        onToggleMute={() => {
          const next = !muted;
          setMuted(next);
          sfx.muted = next;
        }}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
};
