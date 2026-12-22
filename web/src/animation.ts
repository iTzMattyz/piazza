import type { EventFx } from '../../src/engine/state.ts';
import type { RoomView } from '../../src/server/protocol.ts';

/**
 * The client renders `display`, which lags `server` by however much of the
 * animation queue is still to play. Every state here is a whole snapshot the
 * server sent, never a patch, so a dropped or unknown fx degrades to "no
 * animation" and can never produce a board that disagrees with the server.
 */
export type AnimState = {
  server: RoomView | null;
  display: RoomView | null;
  queue: EventFx[];
  busy: boolean;
};

export type AnimAction =
  | { type: 'snapshot'; room: RoomView; fx: EventFx[] }
  | { type: 'played' };

/**
 * Longest backlog worth playing. A backgrounded tab can accumulate minutes of
 * events; catching up frame by frame would leave that player reading a board
 * that is wrong. Past this we abandon the animation and show the truth.
 */
export const MAX_QUEUE = 12;

export const initialAnim: AnimState = { server: null, display: null, queue: [], busy: false };

export function animationReducer(state: AnimState, action: AnimAction): AnimState {
  switch (action.type) {
    case 'snapshot': {
      const queue = [...state.queue, ...action.fx];
      // Nothing to play, or too much: render the truth now.
      if (queue.length === 0 || queue.length > MAX_QUEUE) {
        return { server: action.room, display: action.room, queue: [], busy: false };
      }
      return { server: action.room, display: state.display ?? action.room, queue, busy: true };
    }

    case 'played': {
      if (state.queue.length === 0) return state;
      const queue = state.queue.slice(1);
      if (queue.length > 0) return { ...state, queue };
      return { ...state, queue, display: state.server, busy: false };
    }
  }
}
