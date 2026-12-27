import React, { useRef, useEffect } from 'react';
import {
  AvatarConfig,
  AvatarMood,
  COUNTRIES,
  DEFAULT_AVATARS,
  getCountryFlag,
} from '@shared/types';

const SKIN_TONES = ['#fde2c4', '#f1c29b', '#d99b6c', '#b87649', '#8d5524', '#5c3416'];
const HAIR_COLORS = ['#1a1412', '#3b2416', '#7c4a1d', '#d99b26', '#991b1b', '#2563eb', '#e2e8f0'];
const OUTFIT_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#ca8a04', '#9333ea', '#0891b2', '#ea580c'];

interface AvatarPortraitProps {
  config: AvatarConfig;
  mood?: AvatarMood;
  size?: number;
  showFlag?: boolean;
  ringColor?: string;
}

export const AvatarPortrait: React.FC<AvatarPortraitProps> = ({
  config,
  mood = 'idle',
  size = 44,
  showFlag = true,
  ringColor = '#facc15',
}) => {
  const skin = SKIN_TONES[config.skinTone % SKIN_TONES.length];
  const isFire = mood === 'active' || mood === 'streak' || mood === 'cheer';
  const isShocked = mood === 'shocked';
  const isCheer = mood === 'cheer';
  const uid = `av_${config.skinTone}_${config.hairStyle}_${config.facialHair}_${config.accessory}_${config.outfitColor.replace('#', '')}`;

  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size,
        flexShrink: 0,
      }}
    >
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        style={{
          borderRadius: 12,
          border: `2px solid ${isFire ? '#facc15' : ringColor}`,
          boxShadow: isFire
            ? '0 0 14px rgba(249, 115, 22, 0.85), inset 0 0 8px rgba(250, 204, 21, 0.4)'
            : '0 3px 8px rgba(0, 0, 0, 0.5)',
          background: 'linear-gradient(180deg, #1e3a6e 0%, #0d1f42 100%)',
          display: 'block',
        }}
        aria-label="Stylized Player Avatar"
      >
        <defs>
          <radialGradient id={`${uid}_bg`} cx="50%" cy="30%" r="70%">
            <stop offset="0%" stopColor={isFire ? '#fb923c' : '#38bdf8'} stopOpacity="0.38" />
            <stop offset="100%" stopColor="#091633" stopOpacity="0.95" />
          </radialGradient>
          <linearGradient id={`${uid}_skin`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={skin} />
            <stop offset="100%" stopColor={skin} stopOpacity="0.88" />
          </linearGradient>
        </defs>

        {/* Backdrop glow */}
        <rect x="0" y="0" width="100" height="100" fill={`url(#${uid}_bg)`} />

        {/* Back hair for longer styles */}
        {(config.genderStyle === 'feminine' || config.hairStyle >= 4) && (
          <path
            d="M 20 45 C 16 74, 22 92, 32 95 L 68 95 C 78 92, 84 74, 80 45 C 78 18, 22 18, 20 45 Z"
            fill={config.hairColor}
          />
        )}

        {/* Shoulders / Esports Jersey */}
        <path
          d="M 14 100 C 16 78, 32 72, 50 72 C 68 72, 84 78, 86 100 Z"
          fill={config.outfitColor}
        />
        <path d="M 38 73 L 50 86 L 62 73" fill="none" stroke="#fef08a" strokeWidth="3" strokeLinecap="round" />

        {/* Neck */}
        <rect x="42" y="61" width="16" height="16" rx="6" fill={skin} />

        {/* Ears */}
        <circle cx="26" cy="49" r="6" fill={skin} />
        <circle cx="74" cy="49" r="6" fill={skin} />

        {/* Head */}
        <ellipse cx="50" cy="46" rx="23" ry="26" fill={`url(#${uid}_skin)`} />
        {/* Cheek highlights */}
        <ellipse cx="36" cy="52" rx="4.5" ry="2.5" fill="#fb7185" opacity="0.25" />
        <ellipse cx="64" cy="52" rx="4.5" ry="2.5" fill="#fb7185" opacity="0.25" />

        {/* Eyes & Eyebrows */}
        {isShocked ? (
          <>
            <circle cx="40" cy="45" r="5" fill="#fff" />
            <circle cx="60" cy="45" r="5" fill="#fff" />
            <circle cx="40" cy="45" r="2.2" fill="#0f172a" />
            <circle cx="60" cy="45" r="2.2" fill="#0f172a" />
            <path d="M 33 36 Q 40 31 46 36" fill="none" stroke={config.hairColor} strokeWidth="2.5" strokeLinecap="round" />
            <path d="M 54 36 Q 60 31 67 36" fill="none" stroke={config.hairColor} strokeWidth="2.5" strokeLinecap="round" />
          </>
        ) : (
          <>
            <ellipse cx="40" cy="45" rx="4.2" ry={isCheer ? 3.2 : 4.2} fill="#fff" />
            <ellipse cx="60" cy="45" rx="4.2" ry={isCheer ? 3.2 : 4.2} fill="#fff" />
            <circle cx="40.5" cy="45" r="2.3" fill="#1e1b4b" />
            <circle cx="60.5" cy="45" r="2.3" fill="#1e1b4b" />
            <circle cx="41.5" cy="43.8" r="0.9" fill="#fff" />
            <circle cx="61.5" cy="43.8" r="0.9" fill="#fff" />
            <path d="M 34 38 Q 40 35 46 38" fill="none" stroke={config.hairColor} strokeWidth="2.6" strokeLinecap="round" />
            <path d="M 54 38 Q 60 35 66 38" fill="none" stroke={config.hairColor} strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}

        {/* Nose */}
        <path d="M 50 47 L 48 53 L 52 54" fill="none" stroke="rgba(60, 25, 10, 0.35)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

        {/* Facial Hair */}
        {config.facialHair === 1 && (
          <path d="M 32 56 Q 50 75 68 56 Q 66 68 50 71 Q 34 68 32 56 Z" fill={config.hairColor} opacity="0.28" />
        )}
        {config.facialHair === 2 && (
          <path d="M 29 53 Q 50 82 71 53 Q 70 71 50 75 Q 30 71 29 53 Z" fill={config.hairColor} opacity="0.9" />
        )}
        {config.facialHair === 3 && (
          <path d="M 39 56 Q 50 52 61 56 Q 50 59 39 56 Z" fill={config.hairColor} />
        )}
        {config.facialHair === 4 && (
          <path d="M 41 62 Q 50 75 59 62 Q 50 67 41 62 Z" fill={config.hairColor} />
        )}

        {/* Mouth expression */}
        {isShocked ? (
          <ellipse cx="50" cy="61" rx="4.5" ry="5.5" fill="#7f1d1d" stroke="#fff" strokeWidth="1" />
        ) : isCheer ? (
          <path d="M 40 57 Q 50 68 60 57 Z" fill="#ffffff" stroke="#7f1d1d" strokeWidth="1.5" />
        ) : (
          <path d="M 42 58 Q 50 64 58 58" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
        )}

        {/* Top Hair Styles */}
        {config.hairStyle === 0 && (
          <path d="M 27 40 C 26 20, 74 20, 73 40 C 66 30, 34 30, 27 40 Z" fill={config.hairColor} />
        )}
        {config.hairStyle === 1 && (
          <path d="M 25 43 C 23 18, 52 12, 74 25 C 77 33, 75 41, 72 43 C 66 29, 44 26, 29 38 Z" fill={config.hairColor} />
        )}
        {config.hairStyle === 2 && (
          <path d="M 26 42 C 25 22, 37 15, 50 15 C 63 15, 75 22, 74 42 C 67 31, 33 31, 26 42 Z" fill={config.hairColor} />
        )}
        {config.hairStyle === 3 && (
          <path d="M 26 42 L 32 16 L 44 24 L 52 12 L 62 24 L 72 17 L 74 42 C 65 30, 35 30, 26 42 Z" fill={config.hairColor} />
        )}
        {config.hairStyle >= 4 && (
          <path d="M 24 44 C 24 16, 76 16, 76 44 C 66 27, 46 28, 36 33 C 30 36, 26 40, 24 44 Z" fill={config.hairColor} />
        )}

        {/* Accessories */}
        {config.accessory === 1 && (
          /* Pro Shades */
          <g>
            <rect x="30" y="40" width="17" height="10" rx="3" fill="#0f172a" stroke="#facc15" strokeWidth="1.5" />
            <rect x="53" y="40" width="17" height="10" rx="3" fill="#0f172a" stroke="#facc15" strokeWidth="1.5" />
            <line x1="47" y1="44" x2="53" y2="44" stroke="#facc15" strokeWidth="2" />
          </g>
        )}
        {config.accessory === 2 && (
          /* Arena Headband */
          <rect x="25" y="29" width="50" height="7" rx="3" fill="#ef4444" stroke="#fde047" strokeWidth="1.2" />
        )}
        {config.accessory === 3 && (
          /* Royale Gold Crown */
          <path d="M 33 24 L 36 10 L 45 18 L 50 7 L 55 18 L 64 10 L 67 24 Z" fill="#facc15" stroke="#b45309" strokeWidth="1.5" />
        )}
        {config.accessory === 4 && (
          /* Esports Headphones */
          <g>
            <path d="M 22 46 C 22 14, 78 14, 78 46" fill="none" stroke="#38bdf8" strokeWidth="4" />
            <rect x="17" y="40" width="8" height="18" rx="4" fill="#0ea5e9" stroke="#e0f2fe" strokeWidth="1.2" />
            <rect x="75" y="40" width="8" height="18" rx="4" fill="#0ea5e9" stroke="#e0f2fe" strokeWidth="1.2" />
          </g>
        )}
        {config.accessory === 5 && (
          /* Glasses */
          <g fill="none" stroke="#fde047" strokeWidth="2">
            <circle cx="40" cy="45" r="7" />
            <circle cx="60" cy="45" r="7" />
            <line x1="47" y1="45" x2="53" y2="45" />
          </g>
        )}

        {/* Cheer Sparkles */}
        {isCheer && (
          <g fill="#fde047">
            <circle cx="15" cy="18" r="3" />
            <circle cx="85" cy="18" r="3" />
            <circle cx="82" cy="30" r="2" />
          </g>
        )}
      </svg>

      {showFlag && (
        <span
          style={{
            position: 'absolute',
            bottom: -4,
            right: -4,
            fontSize: Math.max(12, Math.round(size * 0.34)),
            lineHeight: 1,
            filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.9))',
          }}
          aria-hidden="true"
        >
          {getCountryFlag(config.countryCode)}
        </span>
      )}
    </div>
  );
};

interface AvatarStudioModalProps {
  open: boolean;
  nickname: string;
  avatar: AvatarConfig;
  onSave: (nickname: string, avatar: AvatarConfig) => void;
  onClose: () => void;
}

export const AvatarStudioModal: React.FC<AvatarStudioModalProps> = ({
  open,
  nickname,
  avatar,
  onSave,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draftName, setDraftName] = React.useState(nickname);
  const [draft, setDraft] = React.useState<AvatarConfig>(avatar);
  const [previewMood, setPreviewMood] = React.useState<AvatarMood>('streak');

  useEffect(() => {
    setDraftName(nickname);
    setDraft(avatar);
  }, [nickname, avatar, open]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const randomize = () => {
    setDraft({
      skinTone: Math.floor(Math.random() * SKIN_TONES.length),
      hairStyle: Math.floor(Math.random() * 7),
      hairColor: HAIR_COLORS[Math.floor(Math.random() * HAIR_COLORS.length)],
      facialHair: Math.random() < 0.45 ? Math.floor(Math.random() * 5) : 0,
      accessory: Math.floor(Math.random() * 6),
      outfitColor: OUTFIT_COLORS[Math.floor(Math.random() * OUTFIT_COLORS.length)],
      countryCode: COUNTRIES[Math.floor(Math.random() * COUNTRIES.length)].code,
      genderStyle: Math.random() < 0.5 ? 'masculine' : 'feminine',
    });
  };

  return (
    <dialog
      ref={dialogRef}
      className="arena-dialog"
      aria-labelledby="avatar-studio-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h1 id="avatar-studio-title" className="gold-title" style={{ margin: 0, fontSize: 18 }}>
            AVATAR STUDIO
          </h1>
          <button type="button" className="hud-icon-btn" onClick={onClose} aria-label="Close Avatar Studio">
            ✕
          </button>
        </div>

        <p style={{ margin: '0 0 12px', fontSize: 11, color: '#94a3b8' }}>
          Generated animated cartoon avatars only (no real photo uploads).
        </p>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
          <AvatarPortrait config={draft} mood={previewMood} size={84} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              className="arena-input"
              maxLength={16}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="Your Arena Name"
              aria-label="Player Nickname"
            />
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {(['idle', 'streak', 'cheer', 'shocked'] as AvatarMood[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`arena-pill ${previewMood === m ? 'selected' : ''}`}
                  style={{ padding: '4px 8px', fontSize: 10 }}
                  onClick={() => setPreviewMood(m)}
                >
                  {m.toUpperCase()}
                </button>
              ))}
              <button
                type="button"
                className="arena-pill"
                style={{ padding: '4px 8px', fontSize: 10, borderColor: '#38bdf8' }}
                onClick={randomize}
              >
                🎲 RANDOM
              </button>
            </div>
          </div>
        </div>

        {/* Preset Quick Picks */}
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#fde047', marginBottom: 5 }}>PRO PRESETS</div>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
            {DEFAULT_AVATARS.map((av, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setDraft({ ...av })}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
              >
                <AvatarPortrait config={av} size={46} showFlag={false} />
              </button>
            ))}
          </div>
        </div>

        {/* Skin Tone */}
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>SKIN TONE</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {SKIN_TONES.map((hex, i) => (
              <button
                key={hex}
                type="button"
                onClick={() => setDraft((d) => ({ ...d, skinTone: i }))}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: hex,
                  border: draft.skinTone === i ? '3px solid #facc15' : '2px solid rgba(255,255,255,0.25)',
                  cursor: 'pointer',
                }}
                aria-label={`Skin tone ${i + 1}`}
              />
            ))}
          </div>
        </div>

        {/* Hair Style & Color */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>HAIR & STYLE</div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {[0, 1, 2, 3, 4, 5].map((h) => (
                <button
                  key={h}
                  type="button"
                  className={`arena-pill ${draft.hairStyle === h ? 'selected' : ''}`}
                  style={{ padding: '4px 8px', fontSize: 11 }}
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      hairStyle: h,
                      genderStyle: h >= 4 ? 'feminine' : 'masculine',
                    }))
                  }
                >
                  #{h + 1}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>FACIAL HAIR</div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {['None', 'Stubble', 'Beard', 'Stache', 'Goatee'].map((lbl, i) => (
                <button
                  key={lbl}
                  type="button"
                  className={`arena-pill ${draft.facialHair === i ? 'selected' : ''}`}
                  style={{ padding: '4px 7px', fontSize: 10 }}
                  onClick={() => setDraft((d) => ({ ...d, facialHair: i }))}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Hair Color & Outfit */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>HAIR COLOR</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {HAIR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, hairColor: c }))}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: c,
                    border: draft.hairColor === c ? '2.5px solid #facc15' : '1.5px solid rgba(255,255,255,0.3)',
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>JERSEY COLOR</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {OUTFIT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, outfitColor: c }))}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: c,
                    border: draft.outfitColor === c ? '2.5px solid #facc15' : '1.5px solid rgba(255,255,255,0.3)',
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Accessories */}
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>ACCESSORIES</div>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {['None', 'Shades', 'Headband', 'Crown', 'Headset', 'Glasses'].map((acc, i) => (
              <button
                key={acc}
                type="button"
                className={`arena-pill ${draft.accessory === i ? 'selected' : ''}`}
                style={{ padding: '4px 8px', fontSize: 11 }}
                onClick={() => setDraft((d) => ({ ...d, accessory: i }))}
              >
                {acc}
              </button>
            ))}
          </div>
        </div>

        {/* Country Flag */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#cbd5e1', marginBottom: 4 }}>COUNTRY FLAG</div>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {COUNTRIES.map((c) => (
              <button
                key={c.code}
                type="button"
                className={`arena-pill ${draft.countryCode === c.code ? 'selected' : ''}`}
                style={{ padding: '4px 8px', fontSize: 11 }}
                onClick={() => setDraft((d) => ({ ...d, countryCode: c.code }))}
              >
                {c.flag} {c.code}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className="gold-cta-btn"
          style={{ width: '100%', height: 48, borderRadius: 14, fontSize: 15 }}
          onClick={() => {
            onSave(draftName.trim() || 'YOU (ALEX)', draft);
            onClose();
          }}
        >
          SAVE CHAMPION AVATAR
        </button>
      </div>
    </dialog>
  );
};
