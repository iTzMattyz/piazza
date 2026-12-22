import type { CSSProperties } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import type { Edge } from './Board.tsx';
import { t } from './i18n.ts';

/** Spaces with no price show a glyph above the name instead of a cost line. */
const GLYPH: Record<string, string> = {
  go: '⬅', jail: '🔒', gotojail: '🚔', freeparking: '🅿',
  chance: '?', chest: '🎁', tax: '💰',
};

export function Tile(
  { room, index, edge, style, onOpen }:
  {
    room: RoomView; index: number; edge: Edge;
    style: CSSProperties; onOpen: (index: number) => void;
  },
) {
  const def = room.config.board[index]!;
  const prop = room.state?.properties[index];
  const owner = prop?.owner ?? null;
  const ownerColor = owner === null ? undefined : room.seats[owner]?.color;
  const band = def.type === 'property' ? room.config.rules.theme_colors[def.group] : undefined;
  const cur = room.config.rules.currency;
  const buyable = 'price' in def;

  const vars = {
    ...style,
    ...(band ? { '--band': band } : {}),
    ...(ownerColor ? { '--seat': ownerColor } : {}),
  } as CSSProperties;

  const houses = prop?.houses ?? 0;
  const classes = [
    'tile', `edge-${edge}`,
    band ? 'has-band' : '',
    buyable ? 'buyable' : '',
    prop?.mortgaged ? 'mortgaged' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      style={vars}
      onClick={buyable ? () => onOpen(index) : undefined}
      role={buyable ? 'button' : undefined}
      tabIndex={buyable ? 0 : undefined}
      onKeyDown={buyable ? e => { if (e.key === 'Enter') onOpen(index); } : undefined}
      title={buyable ? t('{name} — click for the deed', { name: def.name }) : def.name}
    >
      {band && <div className="band" />}
      {ownerColor && <div className="owner-stripe" />}
      {houses > 0 && (
        <div className="houses" title={houses === 5 ? t('Hotel')
          : t(houses > 1 ? '{n} houses' : '{n} house', { n: houses })}>
          {houses === 5
            ? <span className="hotel" />
            : Array.from({ length: houses }, (_, i) => <span key={i} className="house" />)}
        </div>
      )}
      {/* ponytail: the cell is drawn toward the top-right, which is the board's
          middle only while jail is the bottom-left corner (index 10, as in
          every preset so far). */}
      {def.type === 'jail' && (
        <>
          <div className="jail-cell">
            <div className="glyph">{GLYPH.jail}</div>
            <div className="label">{def.name}</div>
          </div>
          <div className="label visiting">{t('Just visiting')}</div>
        </>
      )}
      {def.type !== 'jail' && <div className="body">
        {!buyable && GLYPH[def.type] && <div className="glyph">{GLYPH[def.type]}</div>}
        <div className="label">{def.name}</div>
        {buyable && <div className="cost">{cur}{def.price}</div>}
        {def.type === 'tax' && (
          <div className="cost">
            {def.percent !== undefined ? `${def.percent}%` : `${cur}${def.amount}`}
          </div>
        )}
      </div>}
    </div>
  );
}
