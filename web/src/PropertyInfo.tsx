import type { RoomView } from '../../src/server/protocol.ts';
import { DeedCard } from './DeedCard.tsx';
import { t } from './i18n.ts';

/**
 * Everything about one space: the printed deed, who holds it, and what a
 * visitor owes right now. Opened by clicking the space on the board.
 */
export function PropertyInfo(
  { room, index, onClose }: { room: RoomView; index: number; onClose: () => void },
) {
  const def = room.config.board[index]!;
  const prop = room.state?.properties[index];
  const cur = room.config.rules.currency;
  if (!('price' in def)) return null;

  const owner = prop?.owner ?? null;
  const ownerSeat = owner === null ? null : room.seats[owner];
  const houses = prop?.houses ?? 0;

  const standing = houses === 5 ? t('A hotel stands here.')
    : houses > 0
      ? t(houses > 1 ? '{n} houses stand here.' : '{n} house stands here.', { n: houses })
      : t('Nothing built yet.');

  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet info" onClick={e => e.stopPropagation()}>
        <DeedCard room={room} index={index} highlight={houses} />
        <div className="info-side">
          <h3>{def.name}</h3>
          <p>
            {owner === null
              ? t('Unowned. Land on it to buy it.')
              : <>{t('Owned by')} <b style={{ color: ownerSeat?.color }}>
                  {room.state!.players[owner]!.name}
                </b>.</>}
          </p>
          {def.type === 'property' && <p>{standing}</p>}
          {prop?.mortgaged
            && <p>{t('Mortgaged — it collects no rent until the mortgage is lifted.')}</p>}
          {def.type === 'property' && (
            <p className="dim">
              {t('Building costs {c}{n} a house. Selling one returns {c}{back}.', {
                c: cur, n: def.house_cost, back: Math.round(def.house_cost / 2),
              })}
            </p>
          )}
          {def.type === 'utility' && (
            <p className="dim">{t('Rent is the dice roll multiplied, not a fixed amount.')}</p>
          )}
          <button className="ghost" onClick={onClose}>{t('Close')}</button>
        </div>
      </div>
    </div>
  );
}
