import { useEffect, useState } from 'react';
import { SEAT_COLORS, SETTABLE_RULES, type RoomView } from '../../src/server/protocol.ts';
import { pieceGlyph } from './pieces.ts';
import { getLang, LANGS, setLang, t } from './i18n.ts';
import { sound } from './three/sound.ts';
import type { ViewId } from './view.ts';

/**
 * Inline SVG, not the regional-indicator emoji: Windows ships no glyph for
 * those and renders an empty box where the flag should be.
 */
function Flag({ id }: { id: string }) {
  if (id === 'it') {
    return (
      <svg className="flag" viewBox="0 0 9 6" aria-hidden="true">
        <rect width="3" height="6" fill="#009246" />
        <rect x="3" width="3" height="6" fill="#f1f2f1" />
        <rect x="6" width="3" height="6" fill="#ce2b37" />
      </svg>
    );
  }
  return (
    <svg className="flag" viewBox="0 0 60 30" aria-hidden="true">
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 60,30 M60,0 0,30" stroke="#fff" strokeWidth="6" />
      <path d="M0,0 60,30 M60,0 0,30" stroke="#c8102e" strokeWidth="4" />
      <path d="M30,0 V30 M0,15 H60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 V30 M0,15 H60" stroke="#c8102e" strokeWidth="6" />
    </svg>
  );
}

/**
 * The three local tastes: which language, which board, and whether the table
 * makes any noise. All of them live in this browser only — none of them goes
 * anywhere near the room, so nobody else at the table sees your choice.
 */
export function Prefs({ view, onView }: { view?: ViewId; onView?: (v: ViewId) => void }) {
  const lang = getLang();
  const [muted, setMuted] = useState(sound.muted);
  return (
    <div className="lang-pick" role="group" aria-label={t('Preferences')}>
      {LANGS.map(l => (
        <button key={l.id} aria-pressed={lang === l.id} title={l.label}
                aria-label={l.label} onClick={() => setLang(l.id)}>
          <Flag id={l.id} />
        </button>
      ))}

      {view && onView && (
        // The label is which board you are on; the title says where the button
        // takes you, because a two-state toggle that shows only one word is
        // otherwise a coin flip.
        <button className="pref-glyph"
                title={view === '3d' ? t('Switch to the flat board') : t('Switch to the 3D table')}
                aria-label={view === '3d' ? t('Switch to the flat board') : t('Switch to the 3D table')}
                onClick={() => onView(view === '3d' ? 'flat' : '3d')}>
          {view === '3d' ? '3D' : '2D'}
        </button>
      )}

      <button className="pref-glyph" aria-pressed={!muted}
              title={muted ? t('Sound on') : t('Sound off')}
              aria-label={muted ? t('Sound on') : t('Sound off')}
              onClick={() => { sound.setMuted(!muted); setMuted(!muted); }}>
        {muted ? '\u{1F507}' : '\u{1F50A}'}
      </button>
    </div>
  );
}

type Preset = { name: string; board_title: string; min_players: number; max_players: number };

/** First screen: pick a name, then either open a table or join one. */
export function Entry({ onEnter }: { onEnter: (code: string, name: string) => void }) {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [preset, setPreset] = useState('');
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room') ?? '');
  const [name, setName] = useState(localStorage.getItem('piazza:name') ?? '');

  useEffect(() => {
    fetch('/api/presets').then(r => r.json()).then((p: Preset[]) => {
      setPresets(p);
      setPreset(p[0]?.name ?? '');
    }).catch(() => setPresets([]));
  }, []);

  const remember = (n: string) => { localStorage.setItem('piazza:name', n); setName(n); };

  const create = async (solo: boolean) => {
    const res = await fetch('/api/rooms', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ preset, solo }),
    });
    const { code: made } = await res.json() as { code: string };
    onEnter(made, name.trim() || t('Player'));
  };

  return (
    <div className="entry">
      <h1>Piazza</h1>
      <p>{t('Buy the streets of the city, against two bots or with friends.')}</p>

      <div className="field">
        <label htmlFor="name">{t('What should we call you?')}</label>
        <input id="name" value={name} maxLength={20} onChange={e => remember(e.target.value)} />
      </div>

      <div className="field">
        <label htmlFor="preset">{t('Board')}</label>
        <div className="row">
          <select id="preset" value={preset} onChange={e => setPreset(e.target.value)}>
            {presets.map(p => (
              <option key={p.name} value={p.name}>
                {t('{title} · {min}–{max} players', {
                  title: p.board_title, min: p.min_players, max: p.max_players,
                })}
              </option>
            ))}
          </select>
          <button className="primary" onClick={() => void create(true)} disabled={!preset}>
            {t('Play against bots')}
          </button>
        </div>
      </div>

      <div className="field">
        <label htmlFor="open">{t('Open a table and send the link to whoever is playing.')}</label>
        <div className="row">
          <button id="open" className="ghost" onClick={() => void create(false)} disabled={!name.trim() || !preset}>
            {t('Play with friends')}
          </button>
        </div>
      </div>

      <hr />

      <div className="field">
        <label htmlFor="code">{t('Joining someone else?')}</label>
        <div className="row">
          <input id="code" value={code} maxLength={6} placeholder={t('Room code')}
                 onChange={e => setCode(e.target.value.toUpperCase())} />
          <button className="ghost" onClick={() => onEnter(code, name)}
                  disabled={!name.trim() || !code}>{t('Join')}</button>
        </div>
      </div>

      <a className="privacy-link" href={`https://mjp-three.vercel.app${getLang() === 'en' ? '/en' : ''}/privacy/`}>Privacy</a>
    </div>
  );
}

/**
 * The house rules the host can set, grouped the way people argue about them.
 * `percent` fields are stored as a fraction and shown as a whole number, since
 * nobody sets a mortgage rate of "0.5".
 */
type Field = {
  key: (typeof SETTABLE_RULES)[number];
  label: string;
  kind: 'int' | 'percent' | 'bool';
  hint?: string;
};

const SECTIONS: { title: string; fields: Field[] }[] = [
  {
    title: 'Money',
    fields: [
      { key: 'starting_money', kind: 'int', label: 'Starting cash' },
      { key: 'go_payout', kind: 'int', label: 'Passing GO pays' },
      {
        key: 'go_exact_bonus', kind: 'int', label: 'Bonus for landing on GO',
        hint: 'On top of the usual salary. Set it to the GO payout for the classic "double on GO".',
      },
      {
        key: 'snake_eyes_bonus', kind: 'int', label: 'Snake eyes pays',
        hint: 'Collected for rolling a double one. 0 turns it off.',
      },
      {
        key: 'free_parking_pot', kind: 'bool', label: 'Fees pile up on Free Parking',
        hint: 'Taxes and fines go to the middle; whoever lands on Free Parking takes the lot.',
      },
      {
        key: 'free_parking_seed', kind: 'int', label: 'Free Parking starts at',
        hint: 'Seed money in the pot at the start. Needs the rule above.',
      },
    ],
  },
  {
    title: 'Property and building',
    fields: [
      {
        key: 'auctions_enabled', kind: 'bool', label: 'Auction anything declined',
        hint: 'Off is the single most common house rule: declined property just stays on the market.',
      },
      {
        key: 'lap_before_buying', kind: 'bool', label: 'One lap before buying',
        hint: 'Nobody can buy until they have been past GO once.',
      },
      { key: 'double_rent_full_set', kind: 'bool', label: 'Double rent on a full set' },
      { key: 'even_build_rule', kind: 'bool', label: 'Build houses evenly' },
      {
        key: 'build_without_full_set', kind: 'bool', label: 'Free build',
        hint: 'Put houses up without holding the whole colour group.',
      },
      {
        key: 'build_before_roll', kind: 'bool', label: 'Build before rolling',
        hint: 'Anyone can put up houses at the start of a turn, before the dice are thrown.',
      },
      {
        key: 'house_supply', kind: 'int', label: 'Houses in the bank',
        hint: 'The classic shortage is 32. Raise it to take the squeeze out.',
      },
      { key: 'hotel_supply', kind: 'int', label: 'Hotels in the bank' },
      { key: 'mortgage_rate', kind: 'percent', label: 'Mortgage pays (% of price)' },
      { key: 'unmortgage_interest', kind: 'percent', label: 'Interest to lift a mortgage (%)' },
    ],
  },
  {
    title: 'Jail',
    fields: [
      { key: 'jail_fine', kind: 'int', label: 'Jail fine' },
      { key: 'jail_max_turns', kind: 'int', label: 'Turns before the fine is forced' },
      {
        key: 'rent_while_in_jail', kind: 'bool', label: 'Collect rent while in jail',
        hint: 'Off makes jail a real cost instead of a late-game hiding place.',
      },
    ],
  },
  {
    title: 'Pace',
    fields: [
      { key: 'turn_timer_seconds', kind: 'int', label: 'Turn timer (seconds)' },
      { key: 'auction_timer_seconds', kind: 'int', label: 'Auction timer (seconds)' },
    ],
  },
];

/** Second screen: claim a colour and piece, set house rules, start. */
export function Room(
  { room, seat, onClaim, onSettings, onStart }: {
    room: RoomView;
    seat: number | null;
    onClaim: (want: { color?: string; piece?: string }) => void;
    onSettings: (overrides: Record<string, unknown>) => void;
    onStart: () => void;
  },
) {
  const [copied, setCopied] = useState(false);
  const isHost = seat === room.host;
  const rules = room.config.rules;
  const mine = room.seats.find(s => s.seat === seat);
  const takenColor = new Set(room.seats.filter(s => s.seat !== seat).map(s => s.color));
  const takenPiece = new Set(room.seats.filter(s => s.seat !== seat).map(s => s.piece));
  const short = room.seats.length < rules.min_players;

  const copy = () => {
    void navigator.clipboard?.writeText(`${location.origin}/?room=${room.code}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="room">
      <div className="room-head">
        <h2>{rules.board_title}</h2>
        <span className="code">{room.code}</span>
        <button className="ghost" style={{ marginLeft: 'auto' }} onClick={copy}>
          {copied ? t('Link copied') : t('Copy invite link')}
        </button>
      </div>

      <div className="room-cols">
        <div className="card">
          <h3>{t('At the table')}</h3>
          {room.seats.map(s => (
            <div key={s.seat} className="seat-row">
              <span className="dot" style={{ background: s.color }} />
              <span className="name">{s.name}</span>
              <span className="tag">
                <span title={s.piece}>{pieceGlyph(s.piece)}</span>{' '}
                {s.seat === room.host ? t(' · host') : ''}
                {s.seat === seat ? t(' · you') : ''}
                {s.online ? '' : t(' · away')}
              </span>
            </div>
          ))}
          {room.seats.length < rules.max_players && (
            <div className="seat-row">
              <span className="dot" style={{ background: 'transparent', border: '1px dashed #ffffff40' }} />
              <span className="name" style={{ opacity: 0.5 }}>{t('Waiting for players')}</span>
            </div>
          )}

          <h3 style={{ marginTop: '1rem' }}>{t('Your colour')}</h3>
          <div className="picker">
            {SEAT_COLORS.map(c => (
              <button key={c} className="swatch" style={{ background: c }}
                      aria-label={t('Colour {c}', { c })}
                      aria-pressed={mine?.color === c}
                      disabled={takenColor.has(c)}
                      onClick={() => onClaim({ color: c })} />
            ))}
          </div>

          <h3 style={{ marginTop: '1rem' }}>{t('Your piece')}</h3>
          <div className="picker">
            {rules.tokens.map(tok => (
              <button key={tok} className="piece"
                      aria-pressed={mine?.piece === tok}
                      aria-label={tok}
                      disabled={takenPiece.has(tok)}
                      onClick={() => onClaim({ piece: tok })}>
                <span className="piece-glyph">{pieceGlyph(tok)}</span>
                <span className="piece-label">{tok}</span>
              </button>
            ))}
          </div>
          </div>

        <div className="card">
          <h3>{t('House rules')}</h3>
          {!isHost && <p style={{ color: 'var(--chalk-dim)', fontSize: '0.85rem', margin: '0 0 0.5rem' }}>
            {t('{name} sets these.', { name: room.seats[room.host]?.name ?? t('The host') })}
          </p>}
          {SECTIONS.map(section => (
            <div key={section.title} className="rule-group">
              <h4>{t(section.title)}</h4>
              {section.fields.map(f => (
                <div key={f.key} className={`setting${isHost ? '' : ' readonly'}`}>
                  <label htmlFor={f.key}>
                    {t(f.label)}
                    {f.hint && <em>{t(f.hint)}</em>}
                  </label>
                  {f.kind === 'bool' ? (
                    <input id={f.key} type="checkbox" disabled={!isHost}
                           checked={rules[f.key] as boolean}
                           onChange={e => onSettings({ [f.key]: e.target.checked })} />
                  ) : (
                    <input id={f.key} type="number" disabled={!isHost}
                           min={0}
                           step={f.kind === 'percent' ? 1 : undefined}
                           value={f.kind === 'percent'
                             ? Math.round((rules[f.key] as number) * 100)
                             : (rules[f.key] as number)}
                           onChange={e => onSettings({
                             [f.key]: f.kind === 'percent'
                               ? Number(e.target.value) / 100
                               : Number(e.target.value),
                           })} />
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {isHost
        ? <button className="primary" onClick={onStart} disabled={short}>
            {short
              ? t('Need {n} players to start', { n: rules.min_players })
              : t('Start the game')}
          </button>
        : <p style={{ color: 'var(--chalk-dim)' }}>
            {t('Waiting for {name} to start.', {
              name: room.seats[room.host]?.name ?? t('the host'),
            })}
          </p>}
    </div>
  );
}
