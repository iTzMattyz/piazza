import type { CSSProperties } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import type { Action } from '../../src/engine/actions.ts';
import { DeedCard } from './DeedCard.tsx';
import { Offer } from './Offer.tsx';
import { t } from './i18n.ts';

type Props = {
  room: RoomView;
  seat: number | null;
  busy: boolean;
  act: (a: Action) => void;
  onTrade: () => void;
};

/**
 * What you can do right now, in the middle of the board. Availability is keyed
 * off the phase only — the server is what actually decides, and it will refuse
 * anything illegal regardless of what is shown here.
 */
export function Actions({ room, seat, busy, act, onTrade }: Props) {
  const state = room.state;
  if (!state || seat === null) return null;
  const me = state.players[seat];
  if (!me) return null;

  const phase = state.phase;
  const cur = room.config.rules.currency;
  const myTurn = state.current === seat;

  if (phase.kind === 'over') {
    return (
      <div className="prompt">
        <p>{t('{name} wins.', { name: state.players[phase.winner]!.name })}</p>
      </div>
    );
  }

  if (phase.kind === 'debt' && phase.debtor === seat) {
    return (
      <div className="prompt">
        <p>{t('You owe {c}{n}. Sell buildings, mortgage, or trade to raise it.',
              { c: cur, n: phase.amount })}</p>
        <div className="actions">
          <button className="ghost" onClick={onTrade}>{t('Offer a trade')}</button>
          <button onClick={() => act({ type: 'declare_bankrupt', by: seat })}>{t('Give up')}</button>
        </div>
      </div>
    );
  }

  if (!myTurn || phase.kind === 'auction') return null;

  if (phase.kind === 'awaiting_roll') {
    return (
      <div className="prompt">
        {me.inJail && <p>{t('You are in jail. Roll a double to get out.')}</p>}
        <div className="actions">
          <button className="primary" disabled={busy}
                  onClick={() => act({ type: 'roll', by: seat })}>{t('Roll')}</button>
          {me.inJail && (
            <button className="ghost" disabled={busy || me.cash < room.config.rules.jail_fine}
                    onClick={() => act({ type: 'pay_jail_fine', by: seat })}>
              {t('Pay {c}{n}', { c: cur, n: room.config.rules.jail_fine })}
            </button>
          )}
          {me.inJail && me.jailCards > 0 && (
            <button className="ghost" disabled={busy}
                    onClick={() => act({ type: 'use_jail_card', by: seat })}>
              {t('Use a jail card')}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (phase.kind === 'awaiting_buy') {
    const def = room.config.board[phase.space]!;
    const price = 'price' in def ? def.price : 0;
    return (
      <div className="prompt">
        <DeedCard room={room} index={phase.space} />
        {me.cash < price && (
          <p>{t('You are {c}{n} short. Mortgage or trade to raise it, or send it to auction.',
                { c: cur, n: price - me.cash })}</p>
        )}
        <div className="actions">
          <button className="primary" disabled={busy || me.cash < price}
                  onClick={() => act({ type: 'buy', by: seat })}>
            {t('Buy for {c}{n}', { c: cur, n: price })}
          </button>
          <button className="ghost" disabled={busy}
                  onClick={() => act({ type: 'decline', by: seat })}>
            {room.config.rules.auctions_enabled ? t('Send to auction') : t('Leave it')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="prompt">
      <div className="actions">
        <button className="primary" disabled={busy}
                onClick={() => act({ type: 'end_turn', by: seat })}>{t('End turn')}</button>
      </div>
    </div>
  );
}

/** Colour sets first, then the stations, then the utilities. */
const KIND_ORDER: Record<string, number> = { property: 0, rail: 1, utility: 2 };

/**
 * Order deeds the way you think about them rather than the way you walked into
 * them: a colour set stays together even when the board scatters it, and the
 * stations and utilities sit in their own block at the bottom instead of being
 * dealt out between the colours.
 */
export function byGroup(room: RoomView): (a: number, b: number) => number {
  const firstOfGroup = new Map<string, number>();
  room.config.board.forEach((s, i) => {
    if (s.type === 'property' && !firstOfGroup.has(s.group)) firstOfGroup.set(s.group, i);
  });

  return (a, b) => {
    const da = room.config.board[a]!;
    const db = room.config.board[b]!;
    const rank = (KIND_ORDER[da.type] ?? 3) - (KIND_ORDER[db.type] ?? 3);
    if (rank !== 0) return rank;
    if (da.type === 'property' && db.type === 'property' && da.group !== db.group) {
      return firstOfGroup.get(da.group)! - firstOfGroup.get(db.group)!;
    }
    return a - b;
  };
}

/** Your deeds and open offers. Trading is never gated on it being your turn. */
export function Holdings(
  { room, seat, act, onTrade, onCounter, onOpen }: {
    room: RoomView; seat: number | null;
    act: (a: Action) => void; onTrade: () => void; onOpen: (i: number) => void;
    onCounter: (trade: NonNullable<RoomView['state']>['trades'][number]) => void;
  },
) {
  const state = room.state;
  if (!state) return null;

  const owned = Object.entries(state.properties)
    .filter(([, p]) => p.owner === seat)
    .map(([i]) => Number(i))
    .sort(byGroup(room));
  // Every open offer at the table, yours first; other people's are read-only.
  const involved = (tr: { from: number; to: number }) => tr.to === seat || tr.from === seat;
  const offers = [...state.trades].sort((a, b) => Number(involved(b)) - Number(involved(a)));

  return (
    <>
      {offers.length > 0 && (
        <div className="card">
          <h3>{t('Trade offers')}</h3>
          {/* A spectator's seat matches no offer, so every one reads as someone else's. */}
          {offers.map(t => <Offer key={t.id} room={room} seat={seat ?? -1} trade={t} act={act}
                                           onCounter={onCounter} />)}
        </div>
      )}

      {seat !== null && <div className="card">
        <div className="card-head">
          <h3>{t('Your deeds')}</h3>
          <button className="ghost sm" onClick={onTrade}
                  disabled={state.phase.kind === 'over'}>{t('Offer a trade')}</button>
        </div>
        {owned.length === 0 && (
          <p style={{ color: 'var(--chalk-dim)', fontSize: '0.85rem', margin: 0 }}>
            {t('Nothing yet. Land on a property to buy it.')}
          </p>
        )}
        {owned.map(i => {
          const def = room.config.board[i]!;
          const prop = state.properties[i]!;
          const band = def.type === 'property'
            ? room.config.rules.theme_colors[def.group] ?? '#888'
            : def.type === 'rail' ? '#4c5a66' : '#7d6f9c';
          return (
            <div key={i} className="holding" style={{ '--band': band } as CSSProperties}>
              <span className="swatch-sm" />
              <span className="nm" role="button" tabIndex={0}
                    title={t('Show the deed')}
                    onClick={() => onOpen(i)}
                    onKeyDown={e => { if (e.key === 'Enter') onOpen(i); }}>
                {def.name}
                {prop.houses === 5 ? t(' · hotel')
                  : prop.houses ? t(' · {n}h', { n: prop.houses }) : ''}
                {prop.mortgaged ? t(' · mortgaged') : ''}
              </span>
              {def.type === 'property' && (
                <>
                  <button className="ghost" title={t('Build')}
                          onClick={() => act({ type: 'build', by: seat, space: i })}>+</button>
                  <button className="ghost" title={t('Sell a building')}
                          onClick={() => act({ type: 'sell_house', by: seat, space: i })}>−</button>
                </>
              )}
              <button className="ghost"
                      onClick={() => act({
                        type: prop.mortgaged ? 'unmortgage' : 'mortgage', by: seat, space: i,
                      })}>
                {prop.mortgaged ? t('Lift') : t('Mortgage')}
              </button>
            </div>
          );
        })}
      </div>}
    </>
  );
}
