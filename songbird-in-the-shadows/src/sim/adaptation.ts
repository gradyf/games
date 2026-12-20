import type { Stat } from "./index";

// Enemies adapt after every fourth Wave; no Trait grows past the cap.
export const adaptEvery = 4;
export const traitCap = 3;
// A damage type or Shop line must make up this share to be countered.
export const dominance = 0.25;

// Each cause of winning, and the Trait that counters it.
// Damage types are measured as a share of damage, Shop lines of Gold spent.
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
  sustain: { trait: "savage", label: "health buys", of: "Gold spent" },
} as const;
export type Cause = keyof typeof causes;
// Each level is a modest, proportional counter, so no build stops working.
// The Boss is tuned on its own and never carries Traits.
export const traitStrength = {
  blunt: 0.1,
  health: 0.1,
  speed: 0.05,
  breach: 1,
};
export const traits = {
  shielded: {
    name: "Shielded",
    text: "Piercing hits deal 10% less per level.",
  },
  hardened: {
    name: "Hardened",
    text: "Critical hits deal 10% less per level.",
  },
  blastproof: { name: "Blastproof", text: "Blasts deal 10% less per level." },
  armoured: { name: "Armoured", text: "Shots deal 10% less per level." },
  thickSkinned: { name: "Thick-skinned", text: "10% more health per level." },
  swift: { name: "Swift", text: "5% faster per level." },
  savage: { name: "Savage", text: "Breaches cost 1 more health per level." },
} as const;
export type TraitId = keyof typeof traits;
export type Traits = Partial<Record<TraitId, number>>;
export type DamageSource = "shot" | "pierce" | "critical" | "blast";

export function emptySignals() {
  return {
    damage: { shot: 0, pierce: 0, critical: 0, blast: 0 },
    spent: { damage: 0, attackSpeed: 0, range: 0, sustain: 0 },
  };
}
export type Signals = ReturnType<typeof emptySignals>;
export function shopLine(stat: Stat): keyof Signals["spent"] {
  if (stat === "bossDamage") return "damage";
  if (stat === "maxHealth" || stat === "regeneration") return "sustain";
  return stat;
}

// Card-driven damage types take precedence over Shop lines.
export function dominant(signals: Signals, held: Traits) {
  const growable = (cause: Cause) =>
    (held[causes[cause].trait] ?? 0) < traitCap;
  for (const pool of [signals.damage, signals.spent]) {
    const total = Object.values(pool).reduce((a, b) => a + b, 0);
    let best: { cause: Cause; share: number } | undefined;
    for (const [cause, amount] of Object.entries(pool)) {
      if (cause === "shot" || !growable(cause as Cause)) continue;
      const share = total ? amount / total : 0;
      if (share >= dominance && (!best || share > best.share))
        best = { cause: cause as Cause, share };
    }
    if (best) return best;
  }
  return undefined;
}
