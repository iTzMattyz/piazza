import { useState } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import { pieceGlyph } from './pieces.ts';
import { t } from './i18n.ts';

/** Cash plus everything still standing in their name, so second place is real. */
function worth(room: RoomView, id: number): number {
  const state = room.state!;
  let total = state.players[id]!.cash;
  for (const [i, prop] of Object.entries(state.properties)) {
    if (prop.owner !== id) continue;
    const def = room.config.board[Number(i)]!;
    if (!('price' in def)) continue;
    total += prop.mortgaged ? room.config.mortgageOf[Number(i)]! : def.price;
    if (def.type === 'property' && prop.houses > 0) total += def.house_cost * prop.houses;
  }
  return total;
}

/** The end of the game, and the one button anyone wants at that point. */
export function GameOver(
  { room, seat, winner, onRematch }:
  { room: RoomView; seat: number | null; winner: number; onRematch: () => void },
) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  const state = room.state!;
  const cur = room.config.rules.currency;
  const isHost = seat === room.host;
  const standings = [...state.players].sort((a, b) => {
    if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
    return worth(room, b.id) - worth(room, a.id);
  });

  return (
    <div className="scrim">
      <div className="sheet over">
        <h3>{t('Game over')}</h3>
        <p className="winner" style={{ color: room.seats[winner]?.color }}>
          {t('{name} takes it', { name: state.players[winner]!.name })}
        </p>

        <h4>{t('Final standings')}</h4>
        <ol className="standings">
          {standings.map(p => (
            <li key={p.id} className={p.bankrupt ? 'out' : ''}>
              <span className="tok">{pieceGlyph(p.token)}</span>
              <span className="nm" style={{ color: room.seats[p.id]?.color }}>{p.name}</span>
              <span className="val">
                {p.bankrupt ? t('Out') : `${cur}${worth(room, p.id).toLocaleString()}`}
              </span>
            </li>
          ))}
        </ol>

        <div className="actions">
          {isHost
            ? <button className="primary" onClick={onRematch}>{t('Rematch')}</button>
            : <p style={{ color: 'var(--chalk-dim)', margin: 0 }}>
                {t('Waiting for {name} to call a rematch.', {
                  name: room.seats[room.host]?.name ?? t('the host'),
                })}
              </p>}
          <button className="ghost" onClick={() => setDismissed(true)}>
            {t('Close the board')}
          </button>
        </div>
      </div>
    </div>
  );
}
