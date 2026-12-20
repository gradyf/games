import { test } from "vitest";
import { create, tickMs, totalWaves, type Stat, type Event } from "../src/sim";

const seeds = Number(process.env.SEEDS ?? 300);
const second = 1000 / tickMs;
const plans = ["idle", "damage", "allDamage", "volley", "sustain"] as const;
type Plan = (typeof plans)[number];
function orders(plan: Plan, tier: number): Stat[] {
  const damage: Stat[] = Array(tier).fill("damage");
  switch (plan) {
    case "idle":
      return [];
    case "damage":
      return damage;
    case "allDamage":
      return Array(7).fill("damage");
    case "volley":
      return [
        ...damage,
        "attackSpeed",
        "range",
        "attackSpeed",
        "damage",
        "attackSpeed",
        "range",
        "range",
        "attackSpeed",
        "damage",
        "range",
        "attackSpeed",
        "attackSpeed",
      ];
    case "sustain":
      return [
        ...damage,
        "regeneration",
        "maxHealth",
        "range",
        "attackSpeed",
        "regeneration",
        "maxHealth",
        "damage",
        "attackSpeed",
        "regeneration",
        "range",
        "maxHealth",
        "attackSpeed",
        "range",
        "regeneration",
        "maxHealth",
        "attackSpeed",
      ];
  }
}
function run(seed: number, tier: number, plan: Plan) {
  const level = tier === 1 ? 0 : 1;
  const game = create(
    seed,
    {
      clears: 19,
      highestTier: tier,
      maxSpeed: 2,
      maxHealth: level,
      range: level,
      essence: 0,
      collection: [],
    },
    tier,
  );
  const initialHealth = game.snapshot().health;
  const queue = orders(plan, tier);
  const events: Event[] = [];
  // Sample the Shop once a second. Read the Shop only when the balance can change.
  while (queue.length) {
    const { reason } = game.advance(second);
    const batch = game.drainEvents();
    events.push(...batch);
    if (reason !== "budget") break;
    if (!batch.some((e) => e.type === "kill" || e.type === "purchase"))
      continue;
    const { gold, shop } = game.snapshot();
    const stat = queue[0];
    if (shop && gold !== undefined && gold >= shop[stat].price) {
      game.submit({ type: "buy", stat });
      queue.shift();
    }
  }
  game.advance(1_000_000);
  events.push(...game.drainEvents());
  const end = game.snapshot();
  if (end.phase === "draft" || end.phase === "running")
    throw Error("Incomplete Run");
  return { end, events, initialHealth };
}
function median(xs: number[]) {
  const n = xs.length;
  xs.sort((a, b) => a - b);
  return n
    ? Number(
        ((xs[Math.floor((n - 1) / 2)] + xs[Math.floor(n / 2)]) / 2).toFixed(2),
      )
    : "-";
}
function measure(tier: number, plan: Plan) {
  const counts = () => Array<number>(totalWaves).fill(0);
  const reached = counts(),
    losses = counts(),
    regular = counts(),
    darts = counts(),
    bosses = counts();
  const hp: number[] = [],
    gold: number[] = [],
    lifetime: number[] = [],
    minutes: number[] = [];
  let wins = 0,
    after2 = 0,
    after10 = 0,
    earned = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const { end, events, initialHealth } = run(seed, tier, plan);
    const types = new Map<number, number[]>();
    let boss: Extract<Event, { type: "spawn" }> | undefined,
      last = 0,
      wave = 0,
      min = initialHealth;
    for (const e of events) {
      if (e.type === "spawn") {
        types.set(e.id, e.boss ? bosses : e.dart ? darts : regular);
        if (e.boss) boss = e;
      } else if (e.type === "breach") {
        types.get(e.id)![wave]++;
        last = wave + 1;
        min = Math.min(min, e.health);
      } else if (e.type === "waveCleared") wave++;
      else if (e.type === "kill" && boss?.id === e.id)
        lifetime.push((e.tick - boss.tick) / second);
    }
    for (let i = 0; i < end.wave; i++) reached[i]++;
    if (end.phase === "lost") losses[end.wave - 1]++;
    else {
      wins++;
      if (last > 2) after2++;
      if (last > 10) after10++;
    }
    hp.push(min);
    gold.push(end.gold!);
    minutes.push(end.tick / second / 60);
    earned += end.earned;
  }
  const rate = (earned / minutes.reduce((a, b) => a + b, 0)).toFixed(2);
  const summary = [
    tier,
    plan,
    wins,
    reached[2],
    reached[10],
    wins ? ((100 * after2) / wins).toFixed(1) : "-",
    wins ? ((100 * after10) / wins).toFixed(1) : "-",
    median(hp),
    median(gold),
    median(lifetime),
    median(minutes),
    rate,
  ].join(" ");
  const details = Object.entries({
    reached,
    losses,
    regular,
    darts,
    bosses,
  }).map(([name, x]) => [tier, plan, name, ...x].join(" "));
  return { summary, details };
}
test("combat by Tier and Shop strategy", { timeout: 180000 }, () => {
  const rows = [1, 2, 3, 4].flatMap((tier) =>
    plans.map((plan) => measure(tier, plan)),
  );
  console.log(
    [
      "Tier plan wins reach3 reach11 winnersHitAfter2% winnersHitAfter10% minHP Gold bossSeconds minutes Essence/min",
      ...rows.map((r) => r.summary),
      "Tier plan metric Waves 1..20",
      ...rows.flatMap((r) => r.details),
    ].join("\n"),
  );
});
