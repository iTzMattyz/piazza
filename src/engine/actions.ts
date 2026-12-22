import type { PlayerId, TradeSide } from './state.js';

export type Action =
  | { type: 'roll'; by: PlayerId }
  | { type: 'buy'; by: PlayerId }
  | { type: 'decline'; by: PlayerId }
  | { type: 'bid'; by: PlayerId; amount: number }
  | { type: 'pass_bid'; by: PlayerId }
  | { type: 'build'; by: PlayerId; space: number }
  | { type: 'sell_house'; by: PlayerId; space: number }
  | { type: 'mortgage'; by: PlayerId; space: number }
  | { type: 'unmortgage'; by: PlayerId; space: number }
  | { type: 'pay_jail_fine'; by: PlayerId }
  | { type: 'use_jail_card'; by: PlayerId }
  | { type: 'end_turn'; by: PlayerId }
  /** `replaces`: the id of an offer made to you, withdrawn in favour of this counter-offer. */
  | { type: 'propose_trade'; by: PlayerId; to: PlayerId; give: TradeSide; want: TradeSide; replaces?: number }
  | { type: 'accept_trade'; by: PlayerId; id: number }
  | { type: 'reject_trade'; by: PlayerId; id: number }
  | { type: 'declare_bankrupt'; by: PlayerId };
