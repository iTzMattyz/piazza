import type { CSSProperties } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import { t } from './i18n.ts';

/** The title deed as printed on the card, for buy prompts and auctions. */
export function DeedCard(
  { room, index, highlight }: { room: RoomView; index: number; highlight?: number },
) {
  const def = room.config.board[index]!;
  const cur = room.config.rules.currency;
  if (!('price' in def)) return null;

  const band = def.type === 'property'
    ? room.config.rules.theme_colors[def.group] ?? '#888'
    : def.type === 'rail' ? '#2c2c2c' : '#4a6f8a';
  const style = { '--band': band } as CSSProperties;

  return (
    <div className="deed" style={style}>
      <div className="deed-band"><h4>{def.name}</h4></div>
      <table>
        <tbody>
          {def.type === 'property' && (
            <>
              <tr className={highlight === 0 ? 'now' : ''}>
                <td>{t('Rent')}</td><td>{cur}{def.rent[0]}</td>
              </tr>
              {def.rent.slice(1, 5).map((r, i) => (
                <tr key={i} className={highlight === i + 1 ? 'now' : ''}>
                  <td>{t(i ? 'With {n} houses' : 'With {n} house', { n: i + 1 })}</td>
                  <td>{cur}{r}</td>
                </tr>
              ))}
              <tr className={highlight === 5 ? 'now' : ''}>
                <td>{t('With hotel')}</td><td>{cur}{def.rent[5]}</td>
              </tr>
              <tr className="rule"><td>{t('House cost')}</td><td>{cur}{def.house_cost}</td></tr>
            </>
          )}
          {def.type === 'rail' && def.rent.map((r, i) => (
            <tr key={i}>
              <td>{t(i ? '{n} stations' : '{n} station', { n: i + 1 })}</td><td>{cur}{r}</td>
            </tr>
          ))}
          {def.type === 'utility' && def.dice_multiplier.map((m, i) => (
            <tr key={i}>
              <td>{t(i ? '{n} utilities' : '{n} utility', { n: i + 1 })}</td>
              <td>{t('{n}× dice', { n: m })}</td>
            </tr>
          ))}
          <tr className="rule">
            <td>{t('Mortgage')}</td><td>{cur}{room.config.mortgageOf[index]}</td>
          </tr>
        </tbody>
      </table>
      <div className="price">{t('Price {c}{n}', { c: cur, n: def.price })}</div>
    </div>
  );
}
