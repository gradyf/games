// Effects change how the Tower fights; Boosts raise a Shop stat by more than a purchase.
export const cards = {
  piercing: {
    kind: "effect",
    name: "Piercing shots",
    text: "Each shot also hits the next Enemy in range.",
    price: 15,
  },
  frostAura: {
    kind: "effect",
    name: "Frost aura",
    text: "Enemies close to the Tower move at half speed.",
    price: 15,
    radius: 110,
    factor: 0.5,
  },
  critical: {
    kind: "effect",
    name: "Critical rhythm",
    text: "Every fourth shot deals triple damage.",
    price: 15,
    every: 4,
    multiplier: 3,
  },
  damageBoost: {
    kind: "boost",
    name: "Sharpened bolts",
    text: "+3 damage.",
    stat: "damage",
    amount: 3,
    price: 8,
  },
  speedBoost: {
    kind: "boost",
    name: "Quick string",
    text: "+0.75 attacks per second.",
    stat: "attackSpeed",
    amount: 0.75,
    price: 8,
  },
  rangeBoost: {
    kind: "boost",
    name: "Long sight",
    text: "+30 range.",
    stat: "range",
    amount: 30,
    price: 8,
  },
  healthBoost: {
    kind: "boost",
    name: "Stone walls",
    text: "+30 max health.",
    stat: "maxHealth",
    amount: 30,
    price: 8,
  },
} as const;
export type CardId = keyof typeof cards;
export const cardIds = Object.keys(cards) as CardId[];
export function isCard(id: unknown): id is CardId {
  return typeof id === "string" && Object.hasOwn(cards, id);
}
export const draftEvery = 5;
export const draftSize = 3;
