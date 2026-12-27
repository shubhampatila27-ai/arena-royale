import React, { useState } from 'react';
import { GameId, PRESET_NUDGES, QUICK_EMOJIS } from '@shared/types';
import { sfx } from '../audio/sfx';

interface ReactionRailProps {
  gameId: GameId;
  onSend: (kind: 'emoji' | 'nudge', text: string) => void;
  nudgeMenuOpen: boolean;
  onToggleNudgeMenu: () => void;
}

export const ReactionRail: React.FC<ReactionRailProps> = ({
  gameId,
  onSend,
  nudgeMenuOpen,
  onToggleNudgeMenu,
}) => {
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const now = Date.now();
  const isCooling = now < cooldownUntil;

  const fire = (kind: 'emoji' | 'nudge', text: string) => {
    if (Date.now() < cooldownUntil) return;
    sfx.playNudge();
    onSend(kind, text);
    setCooldownUntil(Date.now() + 1850);
    if (kind === 'nudge' && nudgeMenuOpen) {
      onToggleNudgeMenu();
    }
    setTimeout(() => setCooldownUntil(0), 1900);
  };

  return (
    <>
      {/* Floating Edge Quick-Emoji Rail */}
      <aside className="emoji-rail" aria-label="Quick Emoji Reactions">
        {QUICK_EMOJIS.map((em) => (
          <button
            key={em}
            type="button"
            className="emoji-btn"
            disabled={isCooling}
            style={{ opacity: isCooling ? 0.45 : 1 }}
            onClick={() => fire('emoji', em)}
            aria-label={`Send ${em} reaction`}
          >
            {em}
          </button>
        ))}
      </aside>

      {/* Compact One-Tap Preset Nudge Menu (NO free-text chat!) */}
      {nudgeMenuOpen && (
        <div
          role="region"
          aria-label="Preset Quick Nudges"
          style={{
            position: 'absolute',
            right: 10,
            bottom: 64,
            zIndex: 45,
            width: 245,
            padding: 10,
            borderRadius: 16,
            background: 'linear-gradient(180deg, rgba(16, 39, 82, 0.97) 0%, rgba(8, 20, 46, 0.98) 100%)',
            border: '2px solid #facc15',
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.8), 0 0 18px rgba(250, 204, 21, 0.35)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: '#fde047', letterSpacing: '0.05em' }}>
              QUICK NUDGES (ONE-TAP)
            </span>
            <button
              type="button"
              onClick={onToggleNudgeMenu}
              style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 14, fontWeight: 800 }}
              aria-label="Close Quick Nudges"
            >
              ✕
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {PRESET_NUDGES[gameId].map((nudge) => (
              <button
                key={nudge}
                type="button"
                disabled={isCooling}
                onClick={() => fire('nudge', nudge)}
                style={{
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(250, 204, 21, 0.4)',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: isCooling ? 'not-allowed' : 'pointer',
                  opacity: isCooling ? 0.5 : 1,
                }}
              >
                {nudge}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
