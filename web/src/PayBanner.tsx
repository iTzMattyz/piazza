import type { RoomView } from '../../src/server/protocol.ts';
import type { EventFx } from '../../src/engine/state.ts';
import { t } from './i18n.ts';

export type Pay = Extract<EventFx, { kind: 'pay' }>;

const WORDING: Record<Pay['reason'], string> = {
  rent: 'rent', tax: 'tax', fee: '', card: '',
};

/** Money moving is the moment people miss. State it on the board, not the log. */
export function PayBanner({ room, pay }: { room: RoomView; pay: Pay }) {
  const state = room.state;
  if (!state) return null;
  const cur = room.config.rules.currency;
  const from = state.players[pay.from];
  const to = pay.to === null ? null : state.players[pay.to];
  if (!from) return null;

  const what = WORDING[pay.reason] ? t(WORDING[pay.reason]) : '';
  return (
    <div className="pay-banner" role="status">
      <b style={{ color: room.seats[pay.from]?.color }}>{from.name}</b>
      {t(' pays ')}
      <span className="amt">{cur}{pay.amount.toLocaleString()}</span>
      {to
        ? <> {what && `${t('{what} to', { what })} `}
            <b style={{ color: room.seats[to.id]?.color }}>{to.name}</b></>
        : <> {what || t('to the bank')}</>}
    </div>
  );
}
