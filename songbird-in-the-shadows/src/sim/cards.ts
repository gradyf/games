// Effects change how the Tower fights; Abilities act on a cooldown, when clicked
// or on their own; Boosts raise a Shop stat by more than a purchase;
// Consumables are held, like Potions, until the player uses one.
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
  bomb: {
    kind: "ability",
    name: "Bomb",
    text: "3 damage to every Enemy near the Tower. 20 s cooldown.",
    price: 15,
    cooldown: 20,
    radius: 120,
    damage: 3,
  },
  freeze: {
    kind: "ability",
    name: "Freeze",
    text: "Every Enemy stops for 4 s. 25 s cooldown.",
    price: 15,
    cooldown: 25,
    seconds: 4,
  },
  heal: {
    kind: "ability",
    name: "Heal",
    text: "Restore 25 health. 30 s cooldown.",
    price: 15,
    cooldown: 30,
    heal: 25,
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
  firepot: {
    kind: "consumable",
    name: "Firepot",
    text: "Single use: 6 damage to every Enemy on the battlefield.",
    price: 10,
    damage: 6,
  },
  frostFlask: {
    kind: "consumable",
    name: "Frost flask",
    text: "Single use: every Enemy stops for 8 s.",
    price: 10,
    seconds: 8,
  },
  draught: {
    kind: "consumable",
    name: "Mending draught",
    text: "Single use: restore 60 health.",
    price: 10,
    heal: 60,
  },
} as const;
export type CardId = keyof typeof cards;
export type Card = (typeof cards)[CardId];
// Kept unused while the Tower is at full health, as a Potion is.
export function heals(card: Card) {
  return "heal" in card;
}
export const cardIds = Object.keys(cards) as CardId[];
export function isCard(id: unknown): id is CardId {
  return typeof id === "string" && Object.hasOwn(cards, id);
}
export const draftEvery = 5;
export const draftSize = 3;
