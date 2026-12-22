import { z } from 'zod';

export const RulesSchema = z.object({
  starting_money: z.number().int().nonnegative().default(1500),
  go_payout: z.number().int().nonnegative().default(200),
  go_exact_bonus: z.number().int().nonnegative().default(0),
  free_parking_pot: z.boolean().default(false),
  /** What the Free Parking pot starts at. Ignored unless free_parking_pot is on. */
  free_parking_seed: z.number().int().nonnegative().default(0),
  /** Paid for rolling a double one. 0 turns the house rule off. */
  snake_eyes_bonus: z.number().int().nonnegative().default(0),
  /** Free Build: put houses up without holding the whole colour group. */
  build_without_full_set: z.boolean().default(false),
  /** False means a jailed owner collects nothing while inside. */
  rent_while_in_jail: z.boolean().default(true),
  /** Nothing can be bought until that player has been round the board once. */
  lap_before_buying: z.boolean().default(false),
  auctions_enabled: z.boolean().default(true),
  double_rent_full_set: z.boolean().default(true),
  even_build_rule: z.boolean().default(true),
  /** Anyone may build at the start of a turn, before the dice are thrown. */
  build_before_roll: z.boolean().default(false),
  house_supply: z.number().int().positive().default(32),
  hotel_supply: z.number().int().positive().default(12),
  jail_fine: z.number().int().nonnegative().default(50),
  jail_max_turns: z.number().int().positive().default(3),
  mortgage_rate: z.number().positive().max(1).default(0.5),
  unmortgage_interest: z.number().nonnegative().default(0.1),
  min_players: z.number().int().min(2).default(2),
  max_players: z.number().int().min(2).max(8).default(8),
  auction_timer_seconds: z.number().int().nonnegative().default(10),
  turn_timer_seconds: z.number().int().nonnegative().default(90),
  board_title: z.string().default('Piazza'),
  currency: z.string().default('$'),
  tokens: z.array(z.string()).min(2).default(['Horse', 'Duck', 'Cat', 'Penguin', 'Ship', 'Car', 'Dog', 'Boot']),
  theme_colors: z.record(z.string(), z.string()).default({}),
}).strict().refine(r => r.max_players >= r.min_players, {
  message: 'max_players must be >= min_players',
  path: ['max_players'],
});

export type Rules = z.infer<typeof RulesSchema>;

const Rent6 = z.tuple([
  z.number().int().nonnegative(), z.number().int().nonnegative(), z.number().int().nonnegative(),
  z.number().int().nonnegative(), z.number().int().nonnegative(), z.number().int().nonnegative(),
]);

const Plain = z.object({
  type: z.enum(['go', 'jail', 'gotojail', 'freeparking', 'chance', 'chest']),
  name: z.string().min(1),
}).strict();

const Tax = z.object({
  type: z.literal('tax'),
  name: z.string().min(1),
  amount: z.number().int().positive().optional(),
  /**
   * Charged as this percentage of the payer's cash instead of a flat amount,
   * so the bill scales with what landing on it can actually cost you. Takes
   * precedence over `amount`. loadBoard rejects a tax that sets neither.
   */
  percent: z.number().positive().max(100).optional(),
}).strict();

const Property = z.object({
  type: z.literal('property'),
  name: z.string().min(1),
  group: z.string().min(1),
  price: z.number().int().positive(),
  house_cost: z.number().int().positive(),
  rent: Rent6,
  mortgage: z.number().int().nonnegative().optional(),
}).strict();

const Rail = z.object({
  type: z.literal('rail'),
  name: z.string().min(1),
  price: z.number().int().positive(),
  rent: z.array(z.number().int().nonnegative()).min(1),
  mortgage: z.number().int().nonnegative().optional(),
}).strict();

const Utility = z.object({
  type: z.literal('utility'),
  name: z.string().min(1),
  price: z.number().int().positive(),
  dice_multiplier: z.array(z.number().int().positive()).min(1),
  mortgage: z.number().int().nonnegative().optional(),
}).strict();

export const SpaceSchema = z.discriminatedUnion('type', [Plain, Tax, Property, Rail, Utility]);
export const BoardSchema = z.object({ space: z.array(SpaceSchema) }).strict();

export type Space = z.infer<typeof SpaceSchema>;
export type Board = Space[];
export type BuyableSpace = Extract<Space, { price: number }>;

/**
 * True for spaces that can be owned. Narrows the union for callers.
 * Generic so it narrows equally well for a mutable Space and for the deep-readonly
 * Space that GameConfig.board hands out — the config is deep-frozen at runtime, so
 * callers must be able to check ownership without stripping readonly via a cast.
 *
 * T must be Space itself (or DeepReadonly<Space>) — a real union of the space variants.
 * A hand-rolled "space-like" type whose `type` field is the *whole* Space['type'] union
 * (rather than a union of variants) makes Extract resolve to `never`, so the narrowed
 * value loses all properties. Reuse Space; don't redeclare a similar-looking type.
 */
export function isBuyable<T extends { type: Space['type'] }>(
  s: T,
): s is Extract<T, { type: 'property' | 'rail' | 'utility' }> {
  return s.type === 'property' || s.type === 'rail' || s.type === 'utility';
}

export const CardEffectSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('money'), amount: z.number().int() }).strict(),
  z.object({ kind: z.literal('pay_each'), amount: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('collect_each'), amount: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('move_to'), space: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('move_rel'), spaces: z.number().int() }).strict(),
  z.object({ kind: z.literal('nearest'), group: z.enum(['rail', 'utility']), multiplier: z.number().positive() }).strict(),
  z.object({ kind: z.literal('jail') }).strict(),
  z.object({ kind: z.literal('get_out_free') }).strict(),
  z.object({ kind: z.literal('repairs'), per_house: z.number().int().nonnegative(), per_hotel: z.number().int().nonnegative() }).strict(),
]);

export const CardSchema = z.object({
  text: z.string().min(1),
  effect: CardEffectSchema,
}).strict();

export const CardsSchema = z.object({
  chance: z.array(CardSchema).min(1),
  chest: z.array(CardSchema).min(1),
}).strict();

export type CardEffect = z.infer<typeof CardEffectSchema>;
export type Card = z.infer<typeof CardSchema>;
export type Cards = z.infer<typeof CardsSchema>;
