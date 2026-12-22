import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { ClientMessage, RoomView, ServerMessage } from '../../src/server/protocol.ts';
import type { Action } from '../../src/engine/actions.ts';
import type { EventFx } from '../../src/engine/state.ts';
import { animationReducer, initialAnim } from './animation.ts';
import { tl } from './i18n.ts';
import { applyFx } from './three/fx.ts';
import type { BoardScene } from './three/scene.ts';

const tokenKey = (code: string) => `piazza:${code}`;

/** Milliseconds each animation beat holds the board before the next one plays. */
const HOP_MS = 55;
const DICE_MS = 700;
const CARD_MS = 2400;
const CASH_MS = 220;
const JAIL_MS = 420;
const PAY_MS = 1600;
const BUILD_MS = 340;
/** How long a banner stays readable on the board, independent of queue pacing. */
const PAY_SHOW_MS = 5000;
const FLOAT_SHOW_MS = 1300;

export type Floater = { id: number; player: number; delta: number };

export function useRoom(code: string | null, name: string) {
  const [anim, dispatch] = useReducer(animationReducer, initialAnim);
  const [seat, setSeat] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  // Animation side effects, kept out of the reducer so it stays pure.
  const [tokenAt, setTokenAt] = useState<Record<number, number>>({});
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [cardPop, setCardPop] = useState<{ deck: string; text: string } | null>(null);
  // Bumped once per throw. The dice read it for how many extra revolutions to
  // tumble through, so a spin can never be stranded by a stuck boolean the way
  // an is-rolling flag can — a rejected roll simply never bumps it.
  const [rollSeq, setRollSeq] = useState(0);
  // The roll the animation is currently showing, which leads `display` by the
  // rest of the queue — otherwise the pips only change after the token, the
  // card and the rent have all finished playing.
  const [diceShown, setDiceShown] = useState<[number, number] | null>(null);
  const [pay, setPay] = useState<Extract<EventFx, { kind: 'pay' }> | null>(null);
  /**
   * When the current decision runs out, on *this* machine's clock. The server
   * sends how long is left rather than when it ends, so a player whose clock
   * disagrees with the host's still sees the same countdown.
   */
  const [deadlineAt, setDeadlineAt] = useState<number | null>(null);

  /**
   * Timers that hide something once it has been read. They deliberately outlive
   * the beat that set them: the queue moves on as soon as a beat is over, and
   * cancelling these along with it is what used to pin the pay banner to the
   * board for the rest of the game.
   */
  const dwell = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => dwell.current.forEach(clearTimeout), []);
  const hideAfter = (ms: number, fn: () => void) => { dwell.current.push(setTimeout(fn, ms)); };

  /**
   * The live 3D scene, when that is the view being shown. Filled by `Board3D`
   * and left null for the flat board, which needs nothing from the queue beyond
   * what it already reads out of `tokenAt`.
   */
  const sceneRef = useRef<BoardScene | null>(null);

  const ws = useRef<WebSocket | null>(null);
  // Read inside the play effect, which must not re-run when a snapshot arrives.
  const boardLen = useRef(40);

  useEffect(() => {
    if (!code) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    const socket = new WebSocket(url);
    ws.current = socket;

    socket.onopen = () => {
      setConnected(true);
      const token = localStorage.getItem(tokenKey(code)) ?? undefined;
      socket.send(JSON.stringify({ t: 'join', room: code, name, token } satisfies ClientMessage));
    };
    socket.onmessage = e => {
      const msg = JSON.parse(e.data as string) as ServerMessage;
      if (msg.t === 'joined') {
        // A spectator gets no token; storing an empty one would wipe the seat
        // this browser could otherwise reclaim in another room.
        setSeat(msg.seat);
        if (msg.token) localStorage.setItem(tokenKey(code), msg.token);
      } else if (msg.t === 'room') {
        boardLen.current = msg.room.config.board.length;
        setDeadlineAt(msg.room.deadlineIn === null ? null : Date.now() + msg.room.deadlineIn);
        dispatch({ type: 'snapshot', room: msg.room, fx: msg.fx ?? [] });
      } else {
        // Rendered on arrival: the toast is gone in four seconds, long before a
        // language change could matter to it.
        setError(tl(msg.message));
        setTimeout(() => setError(null), 4000);
      }
    };
    socket.onclose = () => setConnected(false);

    return () => socket.close();
  }, [code, name]);

  // Play the head of the queue, then report it done. One effect, one beat.
  const head: EventFx | undefined = anim.queue[0];
  useEffect(() => {
    if (!head) return;
    const done = () => dispatch({ type: 'played' });
    const timers: ReturnType<typeof setTimeout>[] = [];

    // One queue drives both views: the scene animates the beat, the DOM below
    // keeps doing what it always did, and the timings stay in one place.
    applyFx(sceneRef.current, head, { boardLength: boardLen.current });

    switch (head.kind) {
      case 'dice': {
        // The value is published as the throw starts, so the cube tumbles onto
        // the face it actually landed on rather than snapping to it once the
        // whole queue has drained.
        setDiceShown([head.d1, head.d2]);
        setRollSeq(n => n + 1);
        timers.push(setTimeout(done, DICE_MS));
        break;
      }
      case 'move': {
        const n = boardLen.current;
        // Forward unless the card sent them backwards; passedGo settles the
        // ambiguity when the destination index is lower than the origin.
        const back = head.to < head.from && !head.passedGo;
        const steps: number[] = [];
        let at = head.from;
        while (at !== head.to) {
          at = back ? (at - 1 + n) % n : (at + 1) % n;
          steps.push(at);
        }
        steps.forEach((space, i) => {
          timers.push(setTimeout(
            () => setTokenAt(prev => ({ ...prev, [head.player]: space })),
            (i + 1) * HOP_MS,
          ));
        });
        timers.push(setTimeout(done, (steps.length + 1) * HOP_MS));
        break;
      }
      case 'cash': {
        const id = Date.now() + Math.random();
        setFloaters(prev => [...prev, { id, player: head.player, delta: head.delta }]);
        hideAfter(FLOAT_SHOW_MS, () => setFloaters(prev => prev.filter(f => f.id !== id)));
        timers.push(setTimeout(done, CASH_MS));
        break;
      }
      case 'card': {
        const pop = { deck: head.deck, text: head.text };
        setCardPop(pop);
        // Only clear the card this beat put up; a later one owns the slot now.
        hideAfter(CARD_MS, () => setCardPop(c => (c === pop ? null : c)));
        timers.push(setTimeout(done, CARD_MS));
        break;
      }
      case 'pay': {
        const banner = head;
        setPay(banner);
        hideAfter(PAY_SHOW_MS, () => setPay(c => (c === banner ? null : c)));
        timers.push(setTimeout(done, PAY_MS * 0.55));
        break;
      }
      case 'jail':
        timers.push(setTimeout(done, JAIL_MS));
        break;

      case 'build':
        timers.push(setTimeout(done, BUILD_MS));
        break;
    }

    return () => timers.forEach(clearTimeout);
  }, [head]);

  // Once the queue drains, the board is the truth again and overrides go away.
  useEffect(() => {
    if (!anim.busy) { setTokenAt({}); setDiceShown(null); }
  }, [anim.busy]);

  const send = useCallback((msg: ClientMessage) => {
    ws.current?.send(JSON.stringify(msg));
  }, []);

  return {
    room: anim.display,
    seat,
    error,
    connected,
    busy: anim.busy,
    tokenAt,
    floaters,
    cardPop,
    deadlineAt,
    rollSeq,
    diceShown,
    pay,
    sceneRef,
    act: useCallback((action: Action) => {
      // Spin immediately so the dice react to the press, not to the round trip.
      // The server's own dice fx bumps it again and lands the real face.
      if (action.type === 'roll') setRollSeq(n => n + 1);
      send({ t: 'action', action });
    }, [send]),
    start: useCallback(() => send({ t: 'start' }), [send]),
    rematch: useCallback(() => send({ t: 'rematch' }), [send]),
    extend: useCallback(() => send({ t: 'extend' }), [send]),
    say: useCallback((text: string) => send({ t: 'say', text }), [send]),
    claim: useCallback(
      (want: { color?: string; piece?: string }) => send({ t: 'claim', ...want }),
      [send],
    ),
    settings: useCallback(
      (overrides: Record<string, unknown>) => send({ t: 'settings', overrides }),
      [send],
    ),
  };
}
