import type { Line } from '../../src/engine/state.ts';
import { t, tl } from './i18n.ts';

export function LogRail({ log }: { log: Line[] }) {
  return (
    <div className="log">
      <h3>{t('Recent')}</h3>
      <ol>
        {[...log].reverse().map((l, i) => <li key={`${i}-${l.key}`}>{tl(l)}</li>)}
      </ol>
    </div>
  );
}
