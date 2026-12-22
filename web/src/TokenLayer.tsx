import type { CSSProperties } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import { gridPos } from './Board.tsx';
import { pieceGlyph } from './pieces.ts';

/** Offsets so several tokens on one space fan out instead of hiding each other. */
const FAN = [
  [0.28, 0.3], [0.62, 0.3], [0.28, 0.62], [0.62, 0.62],
  [0.45, 0.14], [0.14, 0.45], [0.76, 0.45], [0.45, 0.76],
] as const;

/** Jail splits in two, as the tile draws it: behind the bars top-right... */
const JAIL_IN = [[0.44, 0.06], [0.6, 0.24], [0.6, 0.04], [0.42, 0.26]] as const;
/** ...and just visiting, along the bottom and left strips. */
const JAIL_VISIT = [
  [0.02, 0.62], [0.32, 0.62], [0.62, 0.62], [0.02, 0.32],
  [0.02, 0.02], [0.17, 0.62], [0.47, 0.62], [0.02, 0.17],
] as const;

/**
 * Tokens live above the grid rather than inside tiles, so a move is one
 * transition on one element instead of an unmount and remount per space.
 */
export function TokenLayer(
  { room, tokenAt }: { room: RoomView; tokenAt: Record<number, number> },
) {
  const state = room.state;
  if (!state) return null;

  const cell = 100 / 11;
  const alive = state.players.filter(p => !p.bankrupt);
  const where = (p: (typeof alive)[number]) => {
    const at = tokenAt[p.id] ?? p.pos;
    const jail = room.config.board[at]?.type === 'jail' ? (p.inJail ? JAIL_IN : JAIL_VISIT) : null;
    return { at, fan: jail ?? FAN, key: `${at}${jail === JAIL_IN ? 'in' : ''}` };
  };
  const perSpace = new Map<string, number[]>();
  for (const p of alive) {
    const { key } = where(p);
    perSpace.set(key, [...(perSpace.get(key) ?? []), p.id]);
  }

  return (
    <div className="token-layer">
      {alive.map(p => {
        const { at, fan, key } = where(p);
        const { row, col } = gridPos(at);
        const mates = perSpace.get(key) ?? [p.id];
        const [fx, fy] = fan[mates.indexOf(p.id) % fan.length]!;
        const style = {
          left: `${(col - 1 + fx) * cell}%`,
          top: `${(row - 1 + fy) * cell}%`,
          '--seat': room.seats[p.id]?.color ?? '#888',
        } as CSSProperties;
        return (
          <div key={p.id} className="token" style={style} title={`${p.name} — ${p.token}`}>
            {pieceGlyph(p.token)}
          </div>
        );
      })}
    </div>
  );
}
