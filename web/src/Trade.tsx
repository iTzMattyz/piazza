import { useState, type CSSProperties } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import type { Action } from '../../src/engine/actions.ts';
import { t } from './i18n.ts';

type Side = { cash: number; spaces: number[]; jailCards: number };
const EMPTY: Side = { cash: 0, spaces: [], jailCards: 0 };

export function TradeDialog(
  { room, seat, act, onClose, counter }:
  {
    room: RoomView; seat: number; act: (a: Action) => void; onClose: () => void;
    /** An offer made to you: the dialog opens on it turned round, ready to adjust. */
    counter?: NonNullable<RoomView['state']>['trades'][number];
  },
) {
  const state = room.state!;
  const cur = room.config.rules.currency;
  const others = state.players.filter(p => p.id !== seat && !p.bankrupt);
  const [to, setTo] = useState(counter?.from ?? others[0]?.id ?? 0);
  const [give, setGive] = useState<Side>(counter?.want ?? EMPTY);
  const [want, setWant] = useState<Side>(counter?.give ?? EMPTY);

  const held = (owner: number) => Object.entries(state.properties)
    .filter(([, p]) => p.owner === owner)
    .map(([i]) => Number(i));

  /** Why this space cannot be traded, or null when it can. */
  const blocked = (i: number): string | null => {
    const def = room.config.board[i]!;
    const prop = state.properties[i]!;
    if (prop.houses > 0) return t('Sell its buildings first');
    if (def.type === 'property') {
      const built = room.config.board.some((other, j) =>
        other.type === 'property' && other.group === def.group && state.properties[j]!.houses > 0);
      if (built) return t('Sell the buildings in the {group} group first', { group: def.group });
    }
    return null;
  };

  const bandOf = (i: number) => {
    const def = room.config.board[i]!;
    return def.type === 'property' ? room.config.rules.theme_colors[def.group] ?? '#888' : '#6b7a86';
  };

  const isEmpty = (side: Side) => side.spaces.length === 0 && !side.cash && !side.jailCards;

  const describe = (side: Side) => {
    const parts = [
      ...side.spaces.map(i => room.config.board[i]!.name),
      ...(side.cash ? [`${cur}${side.cash}`] : []),
      ...(side.jailCards
        ? [t(side.jailCards > 1 ? '{n} jail cards' : '{n} jail card', { n: side.jailCards })]
        : []),
    ];
    return parts.length ? parts.join(', ') : t('nothing');
  };

  const column = (
    owner: number, label: string, side: Side, set: (s: Side) => void,
  ) => {
    const player = state.players[owner]!;
    return (
      <div className="trade-side">
        <h4>{label}</h4>
        <div className="deed-pick">
          {held(owner).map(i => {
            const why = blocked(i);
            return (
              <button key={i} className="chip"
                      style={{ '--band': bandOf(i) } as CSSProperties}
                      aria-pressed={side.spaces.includes(i)}
                      disabled={why !== null}
                      title={why ?? room.config.board[i]!.name}
                      onClick={() => set({
                        ...side,
                        spaces: side.spaces.includes(i)
                          ? side.spaces.filter(x => x !== i)
                          : [...side.spaces, i],
                      })}>
                <span className="swatch-sm" />
                {room.config.board[i]!.name}
              </button>
            );
          })}
          {held(owner).length === 0 && (
            <span style={{ color: 'var(--chalk-dim)', fontSize: '0.85rem' }}>
              {t('No property yet')}
            </span>
          )}
        </div>

        <div className="cash-pick">
          {/* The slider for rough amounts, the box for exact ones. */}
          <label className="val">
            {cur}
            <input type="number" min={0} max={player.cash} step={1} value={side.cash}
                   aria-label={t('{label} cash', { label })}
                   onChange={e => set({
                     ...side,
                     cash: Math.max(0, Math.min(player.cash, Math.floor(Number(e.target.value) || 0))),
                   })} />
          </label>
          <input type="range" min={0} max={player.cash} step={1} value={side.cash}
                 aria-label={t('{label} cash', { label })}
                 onChange={e => set({ ...side, cash: Number(e.target.value) })} />
        </div>

        {player.jailCards > 0 && (
          <div className="setting">
            <label htmlFor={`jc-${owner}`}>{t('Get out of jail cards')}</label>
            <input id={`jc-${owner}`} type="number" min={0} max={player.jailCards}
                   value={side.jailCards}
                   onChange={e => set({ ...side, jailCards: Number(e.target.value) })} />
          </div>
        )}
      </div>
    );
  };

  const empty = isEmpty(give) && isEmpty(want);

  return (
    <div className="scrim">
      <div className="sheet trade">
        <h3>{counter ? t('Counter offer') : t('Offer a trade')}</h3>

        <div className="setting">
          <label htmlFor="trade-to">{t('Trading with')}</label>
          <select id="trade-to" value={to} disabled={!!counter} onChange={e => {
            setTo(Number(e.target.value));
            setWant(EMPTY);
          }}>
            {others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>

        <div className="trade-cols">
          {column(seat, t('You give'), give, setGive)}
          {column(to, t('{name} gives', { name: state.players[to]?.name ?? t('They') }),
                  want, setWant)}
        </div>

        <p className="trade-summary">
          {t('You give {give} and get {want}.',
             { give: describe(give), want: describe(want) })}
        </p>

        <div className="trade-actions">
          <button className="ghost" onClick={onClose}>{t('Cancel')}</button>
          <button className="primary" disabled={empty || others.length === 0}
                  onClick={() => {
                    act({ type: 'propose_trade', by: seat, to, give, want, replaces: counter?.id });
                    onClose();
                  }}>{t('Send offer')}</button>
        </div>
      </div>
    </div>
  );
}
