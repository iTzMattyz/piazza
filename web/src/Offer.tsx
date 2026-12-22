import type { CSSProperties } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import type { Action } from '../../src/engine/actions.ts';
import { t } from './i18n.ts';

type Trade = NonNullable<RoomView['state']>['trades'][number];
type Side = Trade['give'];

function Chips({ room, side }: { room: RoomView; side: Side }) {
  const cur = room.config.rules.currency;
  const bandOf = (i: number) => {
    const def = room.config.board[i]!;
    return def.type === 'property' ? room.config.rules.theme_colors[def.group] ?? '#888' : '#6b7a86';
  };
  const nothing = side.spaces.length === 0 && !side.cash && !side.jailCards;
  if (nothing) return <span className="nothing">{t('nothing')}</span>;

  return (
    <div className="chips">
      {side.spaces.map(i => (
        <span key={i} className="chip static" style={{ '--band': bandOf(i) } as CSSProperties}>
          <span className="swatch-sm" />
          {room.config.board[i]!.name}
        </span>
      ))}
      {side.cash > 0 && <span className="chip static cash">{cur}{side.cash.toLocaleString()}</span>}
      {side.jailCards > 0 && (
        <span className="chip static">
          {t(side.jailCards > 1 ? '{n} jail cards' : '{n} jail card', { n: side.jailCards })}
        </span>
      )}
    </div>
  );
}

/**
 * A trade offer laid out both ways round, so the person deciding can see what
 * they are actually being asked for without reading the log.
 */
export function Offer(
  { room, seat, trade, act, onCounter }:
  {
    room: RoomView; seat: number; trade: Trade; act: (a: Action) => void;
    onCounter: (trade: Trade) => void;
  },
) {
  const state = room.state!;
  const from = state.players[trade.from]!;
  const mine = trade.from === seat;

  // Somebody else's deal: shown so the table can see it, with no buttons.
  if (!mine && trade.to !== seat) {
    const to = state.players[trade.to]!;
    return (
      <div className="offer other">
        <div className="offer-head">{t('{from} offers {to}', { from: from.name, to: to.name })}</div>
        <div className="offer-line">
          <span className="who">{t('{name} gives', { name: from.name })}</span>
          <Chips room={room} side={trade.give} />
        </div>
        <div className="offer-line">
          <span className="who">{t('{name} gives', { name: to.name })}</span>
          <Chips room={room} side={trade.want} />
        </div>
      </div>
    );
  }

  return (
    <div className="offer">
      <div className="offer-head">
        {mine
          ? t('You offered {name}', { name: state.players[trade.to]!.name })
          : t('{name} offers you', { name: from.name })}
      </div>

      <div className="offer-line">
        <span className="who">
          {mine ? t('You give') : t('{name} gives', { name: from.name })}
        </span>
        <Chips room={room} side={trade.give} />
      </div>
      <div className="offer-line">
        <span className="who">{mine ? t('You get') : t('You give')}</span>
        <Chips room={room} side={trade.want} />
      </div>

      <div className="actions">
        {!mine && (
          <button onClick={() => act({ type: 'accept_trade', by: seat, id: trade.id })}>
            {t('Accept')}
          </button>
        )}
        {!mine && (
          <button className="ghost" onClick={() => onCounter(trade)}>{t('Counter')}</button>
        )}
        <button className="ghost" onClick={() => act({ type: 'reject_trade', by: seat, id: trade.id })}>
          {mine ? t('Withdraw') : t('Decline')}
        </button>
      </div>
    </div>
  );
}
