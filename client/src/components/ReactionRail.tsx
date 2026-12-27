import React, { useState } from 'react';
import { GameId, PRESET_NUDGES, QUICK_EMOJIS } from '@shared/types';
import { sfx } from '../audio/sfx';

interface ReactionRailProps {
  gameId: GameId;
  layout?: 'edge' | 'inline';
  onSend: (kind: 'emoji' | 'nudge', text: string) => void;
  nudgeMenuOpen: boolean;
  onToggleNudgeMenu: () => void;
}

export const ReactionRail: React.FC<ReactionRailProps> = ({
  gameId,
  layout = 'edge',
  onSend,
  nudgeMenuOpen,
  onToggleNudgeMenu,
}) => {
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const isCooling = Date.now() < cooldownUntil;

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
      {layout === 'edge' ? (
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
      ) : (
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            padding: '2px 10px 0',
            position: 'relative',
            zIndex: 14,
            flexShrink: 0,
          }}
        >
          <div className="emoji-bar-inline" role="toolbar" aria-label="Quick Emoji Reactions">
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
          </div>
        </div>
      )}

      {/* Compact One-Tap Preset Nudge Menu (NO free-text chat!) */}
      {nudgeMenuOpen && (
        <div
          role="region"
          aria-label="Preset Quick Nudges"
          style={{
            position: 'absolute',
            right: 8,
            bottom: 58,
            zIndex: 45,
            width: 232,
            padding: 9,
            borderRadius: 15,
            background: 'linear-gradient(180deg, rgba(16, 39, 82, 0.98) 0%, rgba(8, 20, 46, 0.99) 100%)',
            border: '2px solid #facc15',
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.85), 0 0 18px rgba(250, 204, 21, 0.35)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 }}>
            <span style={{ fontSize: 10, fontWeight: 800, color: '#fde047', letterSpacing: '0.05em' }}>
              ONE-TAP QUICK NUDGES
            </span>
            <button
              type="button"
              onClick={onToggleNudgeMenu}
              style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 13, fontWeight: 800 }}
              aria-label="Close Quick Nudges"
            >
              ✕
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {PRESET_NUDGES[gameId].map((nudge) => (
              <button
                key={nudge}
                type="button"
                disabled={isCooling}
                onClick={() => fire('nudge', nudge)}
                style={{
                  textAlign: 'left',
                  padding: '7px 9px',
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
