import { useState, type CSSProperties } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import type { Floater } from './net.ts';
import { pieceGlyph } from './pieces.ts';
import { byGroup } from './Actions.tsx';
import { t } from './i18n.ts';

export function PlayerRail(
  { room, seat, floaters, onOpen }:
  { room: RoomView; seat: number | null; floaters: Floater[]; onOpen: (i: number) => void },
) {
  const [open, setOpen] = useState<number | null>(null);
  const state = room.state;
  if (!state) return null;
  const cur = room.config.rules.currency;

  // No wrapper of its own: the left column owns the rail, so the chat card can
  // sit under the players in the same scrolling stack.
  return (
    <>
      {state.players.map(p => {
        const style = { '--seat': room.seats[p.id]?.color ?? '#888' } as CSSProperties;
        const turn = state.current === p.id && state.phase.kind !== 'over';
        // Owing more than you hold: show where the balance would actually land.
        const owed = state.phase.kind === 'debt'
          ? [state.phase, ...(state.phase.queue ?? [])]
              .filter(d => d.debtor === p.id).reduce((sum, d) => sum + d.amount, 0)
          : 0;
        const balance = p.cash - owed;
        const notes = [
          owed ? t('owes {c}{n}', { c: cur, n: owed.toLocaleString() }) : null,
          p.bankrupt ? t('out of the game') : null,
          p.inJail ? t('in jail') : null,
          p.jailCards > 0
            ? t(p.jailCards > 1 ? '{n} jail cards' : '{n} jail card', { n: p.jailCards })
            : null,
          room.seats[p.id] && !room.seats[p.id]!.online ? t('away') : null,
        ].filter(Boolean).join(' · ');
        const expanded = open === p.id;
        const owned = expanded
          ? Object.entries(state.properties)
              .filter(([, prop]) => prop.owner === p.id)
              .map(([i]) => Number(i))
              .sort(byGroup(room))
          : [];

        return (
          <div key={p.id} style={style}
               className={`player${turn ? ' is-turn' : ''}${p.bankrupt ? ' is-out' : ''}`}>
            {floaters.filter(f => f.player === p.id).map(f => (
              <span key={f.id} className={`floater ${f.delta >= 0 ? 'up' : 'down'}`}>
                {f.delta >= 0 ? '+' : '−'}{cur}{Math.abs(f.delta)}
              </span>
            ))}
            <button className="who" aria-expanded={expanded}
                    title={expanded ? t('Hide properties') : t('Show properties')}
                    onClick={() => setOpen(expanded ? null : p.id)}>
              <span className="tok" title={p.token}>{pieceGlyph(p.token)}</span>
              <span className="name">{p.name}{p.id === seat ? t(' (you)') : ''}</span>
              <span className="caret">{expanded ? '▾' : '▸'}</span>
            </button>
            <div className={`cash${balance < 0 ? ' negative' : ''}`}
                 title={owed ? `${cur}${p.cash.toLocaleString()} − ${cur}${owed.toLocaleString()}` : undefined}>
              {balance < 0 ? '−' : ''}{cur}{Math.abs(balance).toLocaleString()}
            </div>
            <div className="meta">{notes}</div>
            {expanded && (
              <div className="player-deeds">
                {owned.length === 0 && <span className="dim">{t('No property yet')}</span>}
                {owned.map(i => {
                  const def = room.config.board[i]!;
                  const prop = state.properties[i]!;
                  const band = def.type === 'property'
                    ? room.config.rules.theme_colors[def.group] ?? '#888'
                    : def.type === 'rail' ? '#4c5a66' : '#7d6f9c';
                  return (
                    <button key={i} className="chip" style={{ '--band': band } as CSSProperties}
                            title={t('Show the deed')} onClick={() => onOpen(i)}>
                      <span className="swatch-sm" />
                      {def.name}
                      {prop.houses === 5 ? t(' · hotel')
                        : prop.houses ? t(' · {n}h', { n: prop.houses }) : ''}
                      {prop.mortgaged ? t(' · mortgaged') : ''}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
