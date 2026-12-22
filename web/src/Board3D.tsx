import { useEffect, useRef, type MutableRefObject, type ReactNode } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import { BoardScene } from './three/scene.ts';
import { sound } from './three/sound.ts';
import { t, useLang } from './i18n.ts';

/**
 * The 3D board, mounted.
 *
 * Takes the same props the flat `Board` does, so `App` can swap one for the
 * other without either of them knowing. Everything that used to sit in the
 * middle of the board — the clock, the pay banner, the buttons — is still DOM,
 * floating over the canvas, because none of it wanted to be a mesh.
 */
export function Board3D(
  { room, tokenAt, seat, onOpen, sceneRef, onUnavailable, children }:
  {
    room: RoomView;
    tokenAt: Record<number, number>;
    seat: number | null;
    onOpen: (index: number) => void;
    /** Filled with the live scene so the fx queue can drive it. */
    sceneRef: MutableRefObject<BoardScene | null>;
    onUnavailable: () => void;
    children: ReactNode;
  },
) {
  const wrap = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const scene = useRef<BoardScene | null>(null);

  // Read by the scene at construction; kept in a ref so a re-render never
  // rebuilds the whole board just because a callback identity changed.
  const openRef = useRef(onOpen);
  openRef.current = onOpen;

  const preset = room.preset;
  // The names are printed into a texture, so a language change reprints the board.
  const lang = useLang();

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let built: BoardScene;
    try {
      built = new BoardScene({
        canvas: el,
        config: room.config,
        translate: t,
        reducedMotion: reduced,
        onPick: i => openRef.current(i),
      });
    } catch {
      // No WebGL, or a driver that refused. The flat board is right there.
      onUnavailable();
      return;
    }

    scene.current = built;
    sceneRef.current = built;

    const box = wrap.current;
    const ro = new ResizeObserver(() => {
      if (box) built.resize(box.clientWidth, box.clientHeight);
    });
    if (box) {
      ro.observe(box);
      built.resize(box.clientWidth, box.clientHeight);
    }

    return () => {
      ro.disconnect();
      scene.current = null;
      sceneRef.current = null;
      built.dispose();
    };
    // The board is rebuilt only when the printed board itself changes: a new
    // preset, or a new language for the names on it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, lang]);

  useEffect(() => {
    scene.current?.update({ room, tokenAt, seat });
  });

  return (
    <div className="board-wrap board-wrap-3d">
      <div className="board-3d" ref={wrap} onPointerDown={() => sound.resume()}>
        <canvas ref={canvas} />
        <div className="centre centre-3d">{children}</div>
      </div>
    </div>
  );
}
