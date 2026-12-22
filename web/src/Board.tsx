import type { CSSProperties, ReactNode } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import { Tile } from './Tile.tsx';
import { TokenLayer } from './TokenLayer.tsx';

/** Grid row/column (1-based) for a board index on an 11x11 perimeter. */
export function gridPos(i: number): { row: number; col: number } {
  if (i <= 10) return { row: 11, col: 11 - i };          // bottom edge, right to left
  if (i <= 20) return { row: 21 - i, col: 1 };           // left edge, bottom to top
  if (i <= 30) return { row: 1, col: i - 19 };           // top edge, left to right
  return { row: i - 29, col: 11 };                       // right edge, top to bottom
}

export type Edge = 'bottom' | 'left' | 'top' | 'right';

/** Which side of the board a space sits on, which sets how its text is rotated. */
export function edgeOf(i: number): Edge {
  if (i <= 10) return 'bottom';
  if (i <= 20) return 'left';
  if (i <= 30) return 'top';
  return 'right';
}

type Props = {
  room: RoomView;
  /** Board index per player while a move is animating; falls back to state. */
  tokenAt: Record<number, number>;
  onOpen: (index: number) => void;
  children: ReactNode;
};

export function Board({ room, tokenAt, onOpen, children }: Props) {
  const style = { '--board-bg': room.config.rules.theme_colors.board } as CSSProperties;
  return (
    <div className="board-wrap">
      <div className="board" style={style}>
        {room.config.board.map((_, i) => {
          const { row, col } = gridPos(i);
          return (
            <Tile key={i} room={room} index={i} edge={edgeOf(i)} onOpen={onOpen}
                  style={{ gridRow: row, gridColumn: col }} />
          );
        })}
        <div className="centre">{children}</div>
        <TokenLayer room={room} tokenAt={tokenAt} />
      </div>
    </div>
  );
}
