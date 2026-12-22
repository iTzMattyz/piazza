import { useEffect, useRef, useState } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import { t } from './i18n.ts';

/**
 * Table talk, under the players. Deliberately not part of the game log: a
 * chatty room would otherwise push the moves that actually happened off the
 * end of it. Spectators have no seat, so they read without writing.
 */
export function Chat(
  { room, seat, onSay }: { room: RoomView; seat: number | null; onSay: (text: string) => void },
) {
  const [draft, setDraft] = useState('');
  const list = useRef<HTMLOListElement>(null);

  // Pin to the newest line, the way every chat anyone has used behaves.
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [room.chat.length]);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    onSay(text);
    setDraft('');
  };

  return (
    <div className="card chat">
      <h3>{t('Table talk')}</h3>
      <ol className="chat-lines" ref={list}>
        {room.chat.length === 0 && <li className="empty">{t('Nothing said yet.')}</li>}
        {room.chat.map((c, i) => (
          <li key={`${c.at}-${i}`}>
            <b style={{ color: room.seats[c.seat]?.color }}>{c.name}</b>
            <span>{c.text}</span>
          </li>
        ))}
      </ol>
      {seat !== null && (
        <form className="chat-say" onSubmit={e => { e.preventDefault(); send(); }}>
          <input value={draft} maxLength={200} placeholder={t('Say something…')}
                 aria-label={t('Table talk')}
                 onChange={e => setDraft(e.target.value)} />
          <button className="ghost sm" type="submit" disabled={!draft.trim()}>{t('Send')}</button>
        </form>
      )}
    </div>
  );
}
