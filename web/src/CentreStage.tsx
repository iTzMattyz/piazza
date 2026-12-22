import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { PIPS, placeFace, showFace } from './dice.ts';
import { t } from './i18n.ts';

function Face({ n }: { n: number }) {
  const on = new Set(PIPS[n]!);
  return (
    <div className="face" style={{ transform: placeFace(n) } as CSSProperties}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="cell">{on.has(i) ? <i className="pip" /> : null}</span>
      ))}
    </div>
  );
}

/**
 * A real cube. `turns` is whole extra revolutions on both axes — they cancel
 * out at the end, so the die always settles square on the face the server
 * rolled however the timing falls, with no keyframe that could strand it
 * mid-tumble on the wrong one.
 */
function Die({ value, turns }: { value: number; turns: number }) {
  const [x, y] = showFace(value);
  return (
    <div className="die-slot">
      <div
        className="die3d"
        style={{ transform: `rotateX(${turns * 360 + x}deg) rotateY(${turns * 360 + y}deg)` }}
        aria-label={t('Die showing {n}', { n: value })}
      >
        {[1, 2, 3, 4, 5, 6].map(n => <Face key={n} n={n} />)}
      </div>
    </div>
  );
}

/**
 * The other way to draw a die: badly. Same value the server rolled, same label
 * for a screen reader, drawn by someone who has only had dice described to
 * them over the telephone. Which players see this is decided in App.tsx.
 */
function BadDie({ value, turns, nth }: { value: number; turns: number; nth: number }) {
  // Deterministic per throw, so the mess at least holds still between renders.
  const tilt = ((turns * 37 + nth * 61) % 34) - 17;
  return (
    <div className="die-slot">
      <div className="die-bad" style={{ transform: `rotate(${tilt}deg)` } as CSSProperties}
           aria-label={t('Die showing {n}', { n: value })}>
        <span className="digit">{value}</span>
        <span className="pips">{'•'.repeat(value)}</span>
      </div>
    </div>
  );
}

/**
 * How long the player on the clock has left before the server plays for them.
 * The auction draws its own; this is the one for an ordinary turn, which used
 * to run out with no warning at all. `full` only scales the bar — the number
 * is what matters, so an odd house rule cannot make it lie.
 */
export function TurnClock(
  { deadlineAt, full, name, onExtend }:
  {
    deadlineAt: number; full: number; name: string;
    /** Given only to the host: another minute for whoever is on the clock. */
    onExtend?: () => void;
  },
) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, []);

  const remaining = Math.max(0, deadlineAt - now);
  const left = full > 0 ? Math.min(1, remaining / full) : 1;
  const secs = Math.ceil(remaining / 1000);

  return (
    <div className={`turn-clock${secs <= 10 ? ' urgent' : ''}`} role="timer">
      <span className="who">{t('{name} is up', { name })}</span>
      <div className="clock"><i style={{ width: `${left * 100}%` }} /></div>
      <span className="secs">{t('{n}s', { n: secs })}</span>
      {onExtend && (
        <button className="ghost sm" onClick={onExtend} title={t('Add a minute')}>
          {t('+1 min')}
        </button>
      )}
    </div>
  );
}

/** The middle of the board: the dice, and whatever you can do now. */
export function CentreStage(
  { dice, spin, badDice, dice3d, children }:
  {
    dice: [number, number] | null; spin: number;
    /** Draw the dice terribly. A joke, and only ever for the player it targets. */
    badDice?: boolean;
    /**
     * The 3D board throws real dice across the table, so the CSS pair steps
     * aside — except for a player the joke targets, whose dice are supposed to
     * look wrong and so keep being drawn here.
     */
    dice3d?: boolean;
    children: ReactNode;
  },
) {
  const [a, b] = dice ?? [1, 1];
  if (dice3d && !badDice) return <>{children}</>;
  return (
    <>
      <div className={`dice${dice ? '' : ' idle'}${badDice ? ' bad' : ''}`}>
        {badDice
          ? <>
              <BadDie value={a} turns={spin * 3} nth={0} />
              <BadDie value={b} turns={spin * 4} nth={1} />
            </>
          : <>
              <Die value={a} turns={spin * 3} />
              <Die value={b} turns={spin * 4} />
            </>}
      </div>
      {children}
    </>
  );
}
