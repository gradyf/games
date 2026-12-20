import type { Stat } from "./index";

// Enemies adapt after every fourth Wave; no Trait grows past the cap.
export const adaptEvery = 4;
export const traitCap = 3;
// A damage type or Shop stat must make up this share to be countered.
export const dominance = 0.25;

// Each cause of winning, and the Trait that counters it. Damage types are
// measured as a share of damage, Shop stats as a share of Gold spent.
export const causes = {
  pierce: { trait: "shielded", label: "piercing shots", of: "damage" },
  critical: { trait: "hardened", label: "critical hits", of: "damage" },
  blast: { trait: "blastproof", label: "blasts", of: "damage" },
  damage: { trait: "armoured", label: "Damage buys", of: "Gold spent" },
  attackSpeed: {
    trait: "thickSkinned",
    label: "Attack speed buys",
    of: "Gold spent",
  },
  range: { trait: "swift", label: "Range buys", of: "Gold spent" },
  sustain: {
    trait: "savage",
    label: "Max health and Regeneration buys",
    of: "Gold spent",
  },
} as const;
export type Cause = keyof typeof causes;
// Each level is a modest, proportional counter, so no build stops working.
// The Boss is tuned on its own and never carries Traits.
export const traits = {
  shielded: {
    name: "Shielded",
    text: "Piercing hits deal 10% less per level.",
    perLevel: 0.1,
  },
  hardened: {
    name: "Hardened",
    text: "Critical hits deal 10% less per level.",
    perLevel: 0.1,
  },
  blastproof: {
    name: "Blastproof",
    text: "Blasts deal 10% less per level.",
    perLevel: 0.1,
  },
  armoured: {
    name: "Armoured",
    text: "Shots deal 10% less per level.",
    perLevel: 0.1,
  },
  thickSkinned: {
    name: "Thick-skinned",
    text: "10% more health per level.",
    perLevel: 0.1,
  },
  swift: { name: "Swift", text: "5% faster per level.", perLevel: 0.05 },
  savage: {
    name: "Savage",
    text: "Breaches cost 1 more health per level.",
    perLevel: 1,
  },
} as const;
export type TraitId = keyof typeof traits;
export type Traits = Partial<Record<TraitId, number>>;
export type DamageSource = "plain" | "pierce" | "critical" | "blast";
export function heldTraits(held: Traits = {}) {
  return Object.entries(held) as [TraitId, number][];
}
const strength = (held: Traits, id: TraitId) =>
  traits[id].perLevel * (held[id] ?? 0);

// Traits blunt the damage types they counter; every hit still deals 1.
// Rounding up spares small hits until a Trait has grown.
export function blunted(held: Traits, source: DamageSource, amount: number) {
  const armour = source === "blast" ? 0 : strength(held, "armoured");
  const specific = {
    plain: 0,
    pierce: strength(held, "shielded"),
    critical: strength(held, "hardened"),
    blast: strength(held, "blastproof"),
  }[source];
  return Math.max(1, Math.ceil(amount * (1 - armour - specific)));
}
export function adaptedStats(held: Traits, hp: number, speed: number) {
  return {
    hp: Math.round(hp * (1 + strength(held, "thickSkinned"))),
    speed: speed * (1 + strength(held, "swift")),
  };
}
export function breachCost(held: Traits) {
  return 1 + strength(held, "savage");
}

export function emptySignals() {
  return {
    damage: { pierce: 0, critical: 0, blast: 0, plain: 0 },
    spent: { damage: 0, attackSpeed: 0, range: 0, sustain: 0 },
  };
}
export type Signals = ReturnType<typeof emptySignals>;
export function shopCause(stat: Stat): keyof Signals["spent"] {
  if (stat === "bossDamage") return "damage";
  if (stat === "maxHealth" || stat === "regeneration") return "sustain";
  return stat;
}

// Card-driven damage types take precedence over Shop stats.
export function dominant(signals: Signals, held: Traits) {
  const pools: [Record<string, number>, Cause[]][] = [
    [signals.damage, ["pierce", "critical", "blast"]],
    [signals.spent, ["damage", "attackSpeed", "range", "sustain"]],
  ];
  for (const [pool, candidates] of pools) {
    const total = Object.values(pool).reduce((a, b) => a + b, 0);
    let best: { cause: Cause; share: number } | undefined;
    for (const cause of candidates) {
      if ((held[causes[cause].trait] ?? 0) >= traitCap) continue;
      const share = total ? pool[cause] / total : 0;
      if (share >= dominance && (!best || share > best.share))
        best = { cause, share };
    }
    if (best) return best;
  }
  return undefined;
}
