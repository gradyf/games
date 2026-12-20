import { returning } from "../tests/returning";
import { test } from "vitest";
import { create, tickMs, type CardId, type Stat } from "../src/sim";

const seeds = Number(process.env.SEEDS ?? 300);
const collection: CardId[] = [
  "frostAura",
  "critical",
  "damageBoost",
  "healthBoost",
  "rangeBoost",
  "piercing",
  "speedBoost",
];
const priority: CardId[] = [
  "piercing",
  "damageBoost",
  "critical",
  "speedBoost",
  "frostAura",
  "rangeBoost",
  "healthBoost",
];
const plan: Stat[] = [
  "damage",
  "damage",
  "regeneration",
  "damage",
  "attackSpeed",
  "damage",
  "range",
  "damage",
  "attackSpeed",
  "damage",
  "range",
  "attackSpeed",
  "regeneration",
  "attackSpeed",
  "range",
  "maxHealth",
  "regeneration",
  "maxHealth",
  "attackSpeed",
];
function measure(tier: number, deck: CardId[]) {
  let affordable = 0,
    cleared5 = 0,
    picks = 0,
    wins = 0,
    essence = 0,
    ticks = 0,
    bonuses = 0;
  const breaches = [0, 0, 0, 0],
    reached = [0, 0, 0, 0];
  for (let seed = 1; seed <= seeds; seed++) {
    const game = create(
      seed,
      {
        ...returning,
        highestTier: tier,
        range: 1,
        maxHealth: 1,
        essence: 23,
        maxSpeed: 4,
        collection: deck,
      },
      tier,
    );
    const queue = plan.slice();
    queue.push("bossDamage");
    let wave = 1;
    for (;;) {
      const { reason } = game.advance(queue.length ? 1000 / tickMs : 20000);
      let changed = false;
      for (const e of game.drainEvents()) {
        if (e.type === "breach") breaches[Math.floor((wave - 1) / 5)]++;
        if (e.type === "waveCleared") wave++;
        if (e.type === "kill" || e.type === "purchase") changed = true;
        if (
          e.type === "purchase" &&
          e.command.type === "buy" &&
          e.command.stat === "bossDamage"
        )
          bonuses++;
        if (e.type === "rejected") throw Error("Invalid purchase or pick");
      }
      if (reason === "ended") break;
      if (reason === "waiting") {
        const { draft } = game.snapshot();
        game.submit({
          type: "pick",
          card: priority.find((c) => draft!.includes(c))!,
        });
        picks++;
        continue;
      }
      if (queue.length && changed) {
        const { gold, shop } = game.snapshot();
        if (shop && gold !== undefined && gold >= shop[queue[0]].price)
          game.submit({ type: "buy", stat: queue.shift()! });
      }
    }
    const s = game.snapshot();
    if (s.kills >= 3) affordable++;
    if (wave > 5) cleared5++;
    for (let i = 0; i < 4; i++) if (s.wave > 5 * i) reached[i]++;
    if (s.phase === "won") wins++;
    essence += s.earned;
    ticks += s.tick;
  }
  return [
    tier,
    deck.length,
    affordable,
    cleared5,
    picks,
    bonuses,
    wins,
    ...breaches.map((n, i) => (reached[i] ? (n / reached[i]).toFixed(1) : "-")),
    ((essence * 60000) / (ticks * tickMs)).toFixed(2),
  ].join(" ");
}
test(
  "higher Tier progression with and without Drafts",
  { timeout: 180000 },
  () => {
    const rows = [
      "Tier Cards 3Gold cleared5 picks bossBuys wins breachesPerRunReachingWaves1/6/11/16 Essence/min",
    ];
    for (let tier = 4; tier <= 10; tier++)
      for (const deck of [[], collection]) rows.push(measure(tier, deck));
    console.log(rows.join("\n"));
  },
);
