import React, { useEffect, useRef, useState } from 'react';
import { Trophy, Gift, Settings, Volume2, VolumeX, Server } from 'lucide-react';
import { DailyMission, LeaderboardEntry, getCountryFlag } from '@shared/types';
import { getConfiguredServerUrl, setConfiguredServerUrl } from '../net/arenaClient';
import { AvatarPortrait } from './AvatarPortrait';
import { sfx } from '../audio/sfx';

interface LeaderboardModalProps {
  open: boolean;
  entries: LeaderboardEntry[];
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({ open, entries, onClose }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="arena-dialog"
      aria-labelledby="lb-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h1 id="lb-title" className="gold-title" style={{ margin: 0, fontSize: 18, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Trophy size={18} color="#facc15" /> MASTER LEADERBOARD
          </h1>
          <button type="button" className="hud-icon-btn" onClick={onClose} aria-label="Close Leaderboard">
            ✕
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {entries.map((entry) => (
            <div
              key={`${entry.rank}_${entry.nickname}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 10px',
                borderRadius: 12,
                background:
                  entry.rank === 1
                    ? 'linear-gradient(90deg, rgba(161, 98, 7, 0.5) 0%, rgba(15, 33, 70, 0.9) 100%)'
                    : 'rgba(15, 33, 70, 0.78)',
                border: entry.rank <= 3 ? '1.5px solid #facc15' : '1px solid rgba(148,163,184,0.25)',
              }}
            >
              <div
                style={{
                  width: 26,
                  textAlign: 'center',
                  fontWeight: 900,
                  fontSize: 15,
                  color: entry.rank === 1 ? '#fde047' : entry.rank === 2 ? '#e2e8f0' : entry.rank === 3 ? '#fb923c' : '#94a3b8',
                }}
              >
                #{entry.rank}
              </div>
              <AvatarPortrait config={entry.avatar} size={38} showFlag={false} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 800 }}>
                  {entry.nickname} <span>{getCountryFlag(entry.countryCode)}</span>
                </div>
                <div style={{ fontSize: 10, color: '#94a3b8' }}>
                  {entry.wins} WINS • STREAK x{entry.streak} 🔥
                </div>
              </div>
              <div style={{ fontFamily: 'var(--font-hud)', fontWeight: 700, fontSize: 13, color: '#fde047' }}>
                ${entry.coins.toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </dialog>
  );
};

interface MissionsModalProps {
  open: boolean;
  missions: DailyMission[];
  onClaim: (id: string) => void;
  onClose: () => void;
}

export const MissionsModal: React.FC<MissionsModalProps> = ({ open, missions, onClaim, onClose }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="arena-dialog"
      aria-labelledby="missions-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h1 id="missions-title" className="gold-title" style={{ margin: 0, fontSize: 18, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Gift size={18} color="#facc15" /> DAILY MISSIONS & CHESTS
          </h1>
          <button type="button" className="hud-icon-btn" onClick={onClose} aria-label="Close Daily Missions">
            ✕
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {missions.map((m) => {
            const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
            const ready = m.progress >= m.target && !m.claimed;
            return (
              <div
                key={m.id}
                style={{
                  padding: 12,
                  borderRadius: 14,
                  background: 'rgba(13, 30, 66, 0.88)',
                  border: ready ? '1.5px solid #facc15' : '1px solid rgba(148,163,184,0.3)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 800 }}>{m.title}</span>
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#fde047' }}>
                    +{m.rewardCoins.toLocaleString()} GOLD
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="chest-bar-track" style={{ flex: 1 }}>
                    <div className="chest-bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1' }}>
                    {Math.min(m.progress, m.target)}/{m.target}
                  </span>
                  {ready ? (
                    <button
                      type="button"
                      className="arena-pill selected"
                      style={{ padding: '4px 10px' }}
                      onClick={() => {
                        sfx.playVictory();
                        onClaim(m.id);
                      }}
                    >
                      CLAIM 🎁
                    </button>
                  ) : m.claimed ? (
                    <span style={{ fontSize: 11, fontWeight: 800, color: '#4ade80' }}>CLAIMED ✓</span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </dialog>
  );
};

interface SettingsModalProps {
  open: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, muted, onToggleMute, onClose }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [serverUrl, setServerUrl] = useState(getConfiguredServerUrl());
  const [savedNote, setSavedNote] = useState('');

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setServerUrl(getConfiguredServerUrl());
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="arena-dialog"
      aria-labelledby="settings-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h1 id="settings-title" className="gold-title" style={{ margin: 0, fontSize: 18, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Settings size={18} color="#facc15" /> ARENA SETTINGS
          </h1>
          <button type="button" className="hud-icon-btn" onClick={onClose} aria-label="Close Settings">
            ✕
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 12, background: 'rgba(13,30,66,0.85)', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
            {muted ? <VolumeX size={18} color="#f87171" /> : <Volume2 size={18} color="#4ade80" />}
            Stadium Sound Effects
          </div>
          <button type="button" className={`arena-pill ${!muted ? 'selected' : ''}`} onClick={onToggleMute}>
            {muted ? 'MUTED' : 'ON'}
          </button>
        </div>

        <div style={{ padding: 12, borderRadius: 12, background: 'rgba(13,30,66,0.85)', border: '1px solid rgba(250,204,21,0.35)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#fde047', marginBottom: 6 }}>
            <Server size={15} /> MULTIPLAYER SERVER URL (PORTABLE)
          </div>
          <p style={{ margin: '0 0 8px', fontSize: 11, color: '#94a3b8' }}>
            Switch anytime to any host (Render, VPS, or self-hosted Node.js) with zero lock-in.
          </p>
          <input
            className="arena-input"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            placeholder="https://your-arena-server.example.com"
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button
              type="button"
              className="arena-pill selected"
              style={{ flex: 1 }}
              onClick={() => {
                setConfiguredServerUrl(serverUrl);
                setSavedNote('Server URL updated! Reconnecting on next match.');
                setTimeout(() => setSavedNote(''), 2500);
              }}
            >
              SAVE SERVER URL
            </button>
            <button
              type="button"
              className="arena-pill"
              onClick={() => {
                setConfiguredServerUrl('');
                setServerUrl(getConfiguredServerUrl());
                setSavedNote('Reset to default.');
              }}
            >
              RESET
            </button>
          </div>
          {savedNote && <div style={{ marginTop: 6, fontSize: 11, color: '#4ade80', fontWeight: 700 }}>{savedNote}</div>}
        </div>
      </div>
    </dialog>
  );
};
