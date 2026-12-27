import React, { useEffect, useRef, useState } from 'react';
import { Copy, Check, Share2, Play, Users } from 'lucide-react';
import { RoomState, getCountryName } from '@shared/types';
import { getInviteLink } from '../net/arenaClient';
import { AvatarPortrait } from './AvatarPortrait';
import { sfx } from '../audio/sfx';

const GAME_NAMES: Record<RoomState['gameId'], string> = {
  ludo: 'Ludo Royale',
  snakes: 'Snakes & Ladders: World Tour',
  carrom: 'Carrom Star: Pro Champions',
  tictactoe: 'Tic-Tac-Toe Blitz',
};

interface InviteModalProps {
  open: boolean;
  room: RoomState;
  isHost: boolean;
  onStartNow: () => void;
  onClose: () => void;
}

export const InviteModal: React.FC<InviteModalProps> = ({
  open,
  room,
  isHost,
  onStartNow,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  const inviteUrl = getInviteLink(room.roomCode);
  const inviteText = `🏆 Join my ${GAME_NAMES[room.gameId]} match in Arena Royale!\nRoom Code: ${room.roomCode}\nPlay instantly (no signup): ${inviteUrl}`;

  const copyInvite = async () => {
    sfx.playClick();
    try {
      await navigator.clipboard.writeText(inviteText);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = inviteText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const shareNativeOrWhatsApp = async () => {
    sfx.playClick();
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Join ${GAME_NAMES[room.gameId]} — Room ${room.roomCode}`,
          text: inviteText,
          url: inviteUrl,
        });
        return;
      } catch {
        // user cancelled or unavailable -> fallback to WhatsApp
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(inviteText)}`, '_blank', 'noopener,noreferrer');
  };

  const openWhatsApp = () => {
    sfx.playClick();
    window.open(`https://wa.me/?text=${encodeURIComponent(inviteText)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <dialog
      ref={dialogRef}
      className="arena-dialog"
      aria-labelledby="invite-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h1 id="invite-modal-title" className="gold-title" style={{ margin: 0, fontSize: 18 }}>
            INVITE FRIENDS
          </h1>
          <button type="button" className="hud-icon-btn" onClick={onClose} aria-label="Close Invite Dialog">
            ✕
          </button>
        </div>

        <div
          style={{
            textAlign: 'center',
            padding: '12px 14px',
            borderRadius: 14,
            background: 'rgba(5, 14, 34, 0.9)',
            border: '2px dashed #facc15',
            marginBottom: 12,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 800, color: '#94a3b8', letterSpacing: '0.1em' }}>
            6-CHARACTER ROOM CODE
          </div>
          <div
            className="gold-title"
            style={{ fontSize: 34, letterSpacing: '0.2em', lineHeight: 1.2, marginTop: 2 }}
          >
            {room.roomCode}
          </div>
          <div
            style={{
              fontSize: 11,
              color: '#7dd3fc',
              wordBreak: 'break-all',
              marginTop: 4,
              userSelect: 'text',
            }}
          >
            {inviteUrl}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
          <button
            type="button"
            onClick={copyInvite}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '10px 12px',
              borderRadius: 12,
              border: '1.5px solid #facc15',
              background: 'linear-gradient(180deg, #1d4ed8 0%, #1e3a8a 100%)',
              color: '#fff',
              fontWeight: 800,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'COPIED!' : 'COPY INVITE'}
          </button>
          <button
            type="button"
            onClick={openWhatsApp}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '10px 12px',
              borderRadius: 12,
              border: '1.5px solid #4ade80',
              background: 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)',
              color: '#fff',
              fontWeight: 800,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            <Share2 size={15} />
            WHATSAPP
          </button>
        </div>

        <button
          type="button"
          onClick={shareNativeOrWhatsApp}
          style={{
            width: '100%',
            padding: '9px 12px',
            borderRadius: 12,
            border: '1px solid rgba(148,163,184,0.4)',
            background: 'rgba(255,255,255,0.06)',
            color: '#e2e8f0',
            fontWeight: 700,
            fontSize: 12,
            cursor: 'pointer',
            marginBottom: 14,
          }}
        >
          SHARE VIA TELEGRAM / SMS / SYSTEM SHEET
        </button>

        {/* Seated Players in Lobby */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 800, color: '#fde047', marginBottom: 8 }}>
            <Users size={14} />
            SEATED PLAYERS ({room.players.length} / {room.maxPlayers})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {room.players.map((p) => (
              <div
                key={p.seatIndex}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 10px',
                  borderRadius: 12,
                  background: 'rgba(15, 34, 72, 0.85)',
                  border: `1.5px solid ${p.color}`,
                }}
              >
                <AvatarPortrait config={p.avatar} size={34} ringColor={p.color} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{p.nickname}</div>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>
                    {getCountryName(p.avatar.countryCode)} • {p.isBot ? 'AI BOT' : 'ONLINE'}
                  </div>
                </div>
                <span style={{ fontSize: 11, fontWeight: 800, color: p.color }}>{p.colorName.toUpperCase()}</span>
              </div>
            ))}
            {Array.from({ length: Math.max(0, room.maxPlayers - room.players.length) }).map((_, i) => (
              <div
                key={`empty_${i}`}
                style={{
                  padding: '9px 12px',
                  borderRadius: 12,
                  border: '1px dashed rgba(148,163,184,0.35)',
                  color: '#64748b',
                  fontSize: 11,
                  fontWeight: 700,
                  textAlign: 'center',
                }}
              >
                Waiting for friend via link (or AI Bot on start)...
              </div>
            ))}
          </div>
        </div>

        {room.status === 'lobby' && isHost && (
          <button
            type="button"
            className="gold-cta-btn"
            style={{ width: '100%', height: 48, borderRadius: 14, flexDirection: 'row', gap: 8 }}
            onClick={() => {
              sfx.playClick();
              onStartNow();
              onClose();
            }}
          >
            <Play size={18} fill="currentColor" />
            START MATCH NOW
          </button>
        )}
      </div>
    </dialog>
  );
};
