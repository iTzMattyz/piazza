import { useEffect, useState } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import type { Action } from '../../src/engine/actions.ts';
import { DeedCard } from './DeedCard.tsx';
import { t } from './i18n.ts';

type AuctionPhase = Extract<NonNullable<RoomView['state']>['phase'], { kind: 'auction' }>;

const STEPS = [10, 50, 100];

/**
 * Open outcry: everybody bids at once, and the clock restarts on each new high
 * bid. Nothing here gates on turn order — the server decides, and it only
 * refuses a bidder who has passed or cannot cover the amount.
 */
export function AuctionOverlay(
  { room, seat, phase, act, deadlineAt }: {
    room: RoomView; seat: number | null; phase: AuctionPhase;
    act: (a: Action) => void;
    /** When the clock runs out, already translated to this machine's clock. */
    deadlineAt: number | null;
  },
) {
  const cur = room.config.rules.currency;
  const state = room.state!;
  const me = seat === null ? null : state.players[seat];
  const passed = seat !== null && phase.out.includes(seat);
  const leading = phase.highBidder === seat;
  const canBid = !!me && !me.bankrupt && !passed && !leading && me.cash > phase.high;

  const [amount, setAmount] = useState(phase.high + 10);

  // A new high bid moves the floor; keep the field just above it.
  useEffect(() => setAmount(phase.high + 10), [phase.high]);

  // The bar is cosmetic. The server's own clock is what actually closes the
  // auction, so a slow client can never bid past its deadline.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  const full = room.config.rules.auction_timer_seconds * 1000;
  const remaining = deadlineAt === null ? 0 : Math.max(0, deadlineAt - now);
  const left = full > 0 ? Math.min(1, remaining / full) : 1;

  const bid = (value: number) => seat !== null && act({ type: 'bid', by: seat, amount: value });

  return (
    <div className="scrim">
      <div className="sheet auction">
        <h3>{t('{name} is up for auction', { name: room.config.board[phase.space]!.name })}</h3>
        <DeedCard room={room} index={phase.space} />

        <div className="high">
          <div className="amount">{cur}{phase.high}</div>
          <div className="by">
            {phase.highBidder === null
              ? t('No bids yet')
              : t('{name} leads', { name: state.players[phase.highBidder]!.name })}
          </div>
        </div>

        {deadlineAt !== null && (
          <div className="clock-row">
            <div className="clock"><i style={{ width: `${left * 100}%` }} /></div>
            <span className="secs">{Math.ceil(remaining / 1000)}s</span>
          </div>
        )}

        <div className="bidders">
          {state.players.filter(p => !p.bankrupt).map(p => (
            <span key={p.id}
                  className={phase.out.includes(p.id) ? 'gone'
                    : p.id === phase.highBidder ? 'now' : 'live'}>
              {p.name}
            </span>
          ))}
        </div>

        {canBid ? (
          <>
            <div className="bid-row">
              {STEPS.map(s => (
                <button key={s} className="ghost"
                        disabled={phase.high + s > me.cash}
                        onClick={() => bid(phase.high + s)}>
                  {cur}{phase.high + s}
                </button>
              ))}
              <button className="ghost" onClick={() => bid(me.cash)}>
                {t('All in ({c}{n})', { c: cur, n: me.cash })}
              </button>
            </div>
            <div className="bid-row">
              <input type="number" value={amount} min={phase.high + 1} max={me.cash}
                     aria-label={t('Your bid')}
                     onChange={e => setAmount(Number(e.target.value))} />
              <button className="primary" onClick={() => bid(amount)}>{t('Bid')}</button>
              <button className="ghost" onClick={() => seat !== null && act({ type: 'pass_bid', by: seat })}>
                {t('Pass')}
              </button>
            </div>
          </>
        ) : (
          <p style={{ color: 'var(--chalk-dim)' }}>
            {passed ? t('You passed on this one.')
              : leading ? t('You are the high bidder.')
              : me ? t('You cannot cover the current bid.')
              : t('Watching the auction.')}
          </p>
        )}
      </div>
    </div>
  );
}
