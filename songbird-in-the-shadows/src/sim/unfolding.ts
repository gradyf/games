import { cards, type CardId } from "./cards";

// Lifetime clears only increase. Spending Essence cannot postpone a reveal.
export const milestones = {
  shop: 1,
  speed: 2,
  targeting: 4,
  potions: 6,
  upgrades: 10,
  cards: 15,
  abilities: 17,
  consumables: 19,
  directives: 21,
} as const;
export type System = keyof typeof milestones | "tiers" | "adaptation";
export function available(clears: number, id: CardId) {
  const kind = cards[id].kind;
  if (kind === "ability") return clears >= milestones.abilities;
  if (kind === "consumable") return clears >= milestones.consumables;
  return clears >= milestones.cards;
}
// Adaptation unfolds with the first won Run, which also unlocks Tier 2.
export function adapting(highestTier: number) {
  return highestTier > 1;
}
