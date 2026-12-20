import {
  validDirectives,
  targetingPriorities,
  type TargetingPriority,
  type Directive,
  type Action,
  type Condition,
} from "./directives";
export * from "./directives";
import { adapting, milestones, available, type System } from "./unfolding";
export * from "./unfolding";
import { seeder, next } from "./random";
import {
  adaptEvery,
  causes,
  dominant,
  emptySignals,
  adaptedStats,
  blunted,
  breachCost,
  shopCause,
  type Cause,
  type DamageSource,
  type TraitId,
  type Traits,
} from "./adaptation";
export * from "./adaptation";
import {
  cards,
  draftEvery,
  draftSize,
  heals,
  isCard,
  type Card,
  type CardId,
} from "./cards";
export * from "./cards";

export const tickMs = 50;
export const totalWaves = 20;
export function essenceThroughWave(tier: number, wave: number) {
  return (
    wave +
    Math.floor(((tier - 1) * wave) / totalWaves) +
    (wave === totalWaves ? 10 : 0)
  );
}
const groupSize = 8;
const groupIntervalSeconds = 7;
const waveSize = groupSize * 3;
export const range = 185;
// Each Potion in a Run costs more than the last.
export const potion = { heal: 30, startPrice: 5, priceStep: 5 };
// Tuning is written in seconds; the simulation counts whole ticks.
export function ticksIn(seconds: number) {
  return Math.round((seconds * 1000) / tickMs);
}
export type Ability = { card: CardId; cooldown: number; auto: boolean };
type Enemy = {
  id: number;
  angle: number;
  distance: number;
  speed: number;
  maxHp: number;
  hp: number;
  boss: boolean;
  dart: boolean;
  traits: Traits;
};
export type Event = { tick: number } & (
  | {
      type: "spawn";
      boss: boolean;
      dart: boolean;
      hp: number;
      id: number;
      angle: number;
      speed: number;
    }
  | {
      type: "shot";
      id: number;
      damage: number;
      remainingHp: number;
      source: DamageSource;
    }
  | { type: "breach"; id: number; health: number }
  | { type: "heal"; health: number }
  | { type: "directivesChanged"; command: Stamped }
  | { type: "directiveFired"; row: number; action: Action }
  | { type: "rejected"; row: number; command?: never }
  | { type: "potionUsed"; command?: Stamped }
  | { type: "consumableUsed"; card: CardId; command?: Stamped }
  | { type: "kill"; id: number }
  | {
      type: "waveCleared";
      wave: number;
      health: number;
      kills: number;
      gold: number;
      reward: number;
    }
  | { type: "revealed"; system: System }
  | {
      type: "adapted";
      wave: number;
      trait: TraitId;
      level: number;
      cause: Cause;
      share: number;
    }
  | { type: "won" | "lost" }
  | { type: "draft"; offer: CardId[] }
  | { type: "picked"; card: CardId; command: Stamped }
  | { type: "cast"; card: CardId; auto: boolean; command?: Stamped }
  | { type: "autoCast"; card: CardId; on: boolean; command: Stamped }
  | { type: "blast"; id: number; damage: number; remainingHp: number }
  | { type: "purchase"; price: number; balance: number; command: Stamped }
  | { type: "targeted"; command?: Stamped }
  | { type: "restart" | "rejected"; command: Stamped }
);
export type Meta = {
  clears: number;
  directives: Directive[];
  highestTier: number;
  maxSpeed: number;
  essence: number;
  maxHealth: number;
  range: number;
  collection: CardId[];
};
export const baseMaxSpeed = 2;
export const speedCap = 4;
export const permanentStats = ["maxHealth", "range", "maxSpeed"] as const;
export type PermanentStat = (typeof permanentStats)[number];
export const upgradeStep = 2;
export function upgradePrice(meta: Snapshot["meta"], stat: PermanentStat) {
  const value = meta[stat];
  if (
    meta.clears < milestones.upgrades ||
    value === undefined ||
    (stat === "maxSpeed" && value >= speedCap)
  )
    return undefined;
  const level = stat === "maxSpeed" ? value - baseMaxSpeed : value;
  return 10 * (level + 1);
}
function unlocked(meta: Meta, tier: number) {
  return Number.isSafeInteger(tier) && tier >= 1 && tier <= meta.highestTier;
}
function initial(seed: number, meta: Meta, tier: number) {
  const health = 100 + upgradeStep * meta.maxHealth;
  return {
    seed,
    tier,
    targeting: "nearest" as TargetingPriority,
    meta,
    earned: 0,
    random: seeder(seed, 1),
    draftStream: seeder(seed, 3),
    deck: meta.collection.filter((id) => available(meta.clears, id)),
    draft: [] as CardId[],
    cards: [] as CardId[],
    abilities: [] as Ability[],
    frozen: 0,
    tick: 0,
    phase: "running" as "running" | "draft" | "won" | "lost",
    health,
    wave: 1,
    waveStart: 1,
    spawned: 0,
    kills: 0,
    gold: 0,
    healingProgress: 0,
    shop: {
      maxHealth: { value: health, step: 10, price: 3 },
      regeneration: { value: 0, step: 0.2, price: 3 },
      damage: { value: 1, step: 1, price: 3 },
      bossDamage: { value: 0, step: 3, price: 60 },
      range: { value: range + upgradeStep * meta.range, step: 10, price: 3 },
      attackSpeed: { value: 2, step: 0.25, price: 3 },
    },
    potions: { held: 0, price: potion.startPrice },
    consumables: [] as { card: CardId; held: number }[],
    enemies: [] as Enemy[],
    cooldown: 0,
    shots: 0,
    // Adaptation: what the player is winning with, and the Traits it earned.
    signals: emptySignals(),
    traits: {} as Traits,
  };
}
type State = ReturnType<typeof initial>;
export type Stat = keyof State["shop"];
type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
export type Snapshot = Optional<
  Omit<State, "meta" | "enemies">,
  | "shop"
  | "gold"
  | "tier"
  | "targeting"
  | "potions"
  | "consumables"
  | "draftStream"
  | "deck"
  | "cards"
  | "draft"
  | "abilities"
  | "frozen"
  | "signals"
  | "traits"
> & {
  enemies: Optional<Enemy, "traits">[];
  meta: Optional<
    Meta,
    | "range"
    | "maxHealth"
    | "maxSpeed"
    | "highestTier"
    | "collection"
    | "directives"
  >;
};
// Save data retains the full combat state. Players see only revealed systems.
function snapshot(state: State): Snapshot {
  const view: Snapshot = copy(state);
  const { clears, highestTier } = state.meta;
  // Signals are the simulation's own tally; players see only the Traits.
  delete view.signals;
  if (clears < milestones.directives) delete view.meta.directives;
  if (highestTier === 1) {
    delete view.tier;
    delete view.meta.highestTier;
  }
  if (!adapting(highestTier)) {
    delete view.traits;
    for (const enemy of view.enemies) delete enemy.traits;
  }
  if (clears < milestones.shop) {
    delete view.shop;
    delete view.gold;
  }
  if (clears < milestones.upgrades) {
    delete view.meta.range;
    delete view.meta.maxHealth;
  }
  if (clears < milestones.speed) delete view.meta.maxSpeed;
  if (clears < milestones.targeting) delete view.targeting;
  if (clears < milestones.potions) delete view.potions;
  if (clears < milestones.consumables) delete view.consumables;
  if (clears < milestones.cards) {
    delete view.deck;
    delete view.draft;
    delete view.draftStream;
    delete view.cards;
    delete view.meta.collection;
  }
  if (view.meta.collection)
    view.meta.collection = view.meta.collection.filter((id) =>
      available(clears, id),
    );
  if (clears < milestones.abilities) {
    delete view.abilities;
    delete view.frozen;
  }
  return view;
}

// Limit opening HP so the Tower can earn Gold before its first upgrade.
export function baseHp(tier: number, wave: number) {
  if (tier < 4) return tier + 1;
  if (wave === 1) return 4;
  if (wave <= 5) return 5;
  return Math.min(tier + 1, wave <= 10 ? 6 : 8);
}
function enemyStats(
  { tier, wave, random }: State,
  sector: number,
  boss: boolean,
  dart: boolean,
  rush: boolean,
) {
  if (boss)
    return tier === 1
      ? { hp: 75, speed: 3.8 }
      : { hp: 44 * (tier + 1), speed: 7 };
  const block = Math.floor((wave - 1) / 5);
  const hp = baseHp(tier, wave);
  if (dart) return { hp: hp + (rush ? block : 0), speed: 54 + 6 * block };
  const speed = 24 + Math.floor(next(random) * 19);
  if (tier === 1) {
    // Trade three ordinary moths for fragile ones to make room for a heavy.
    if (wave <= 15) return { hp: 2, speed };
    return { hp: [1, 1, 1, 4, 2, 2, 2, 2][sector], speed: speed + 3.5 };
  }
  const armor = tier >= 4 ? [0, 3, 6, 7 + Math.max(0, tier - 7)] : [0, 1, 3, 7];
  const extraHp = sector < groupSize / 2 ? armor[block] : 0;
  return { hp: hp + extraHp, speed: speed + 6 * block };
}
type Command =
  | Action
  | { type: "setDirectives"; directives: Directive[] }
  | { type: "upgrade"; stat: PermanentStat }
  | { type: "restart"; tier?: number }
  | { type: "buy"; stat: Stat }
  | { type: "buyPotion" }
  | { type: "buyCard"; card: CardId }
  | { type: "pick"; card: CardId }
  | { type: "autoCast"; card: CardId; on: boolean };
type Stamped = Command & { boundary: number; sequence: number };
type Save = {
  state: State;
  events: Event[];
  pending: Stamped[];
  sequence: number;
  seeds: ReturnType<typeof seeder>;
};
function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export function create(
  seed: number,
  meta: Meta = {
    clears: 0,
    directives: [],
    highestTier: 1,
    maxSpeed: baseMaxSpeed,
    essence: 0,
    maxHealth: 0,
    range: 0,
    collection: [],
  },
  tier = 1,
) {
  return restore({
    state: initial(seed, meta, unlocked(meta, tier) ? tier : 1),
    events: [],
    pending: [],
    sequence: 0,
    seeds: seeder(seed, 2),
  });
}
export function restore(save: Save) {
  const { seeds, ...data } = copy(save);
  let { state, events, pending, sequence } = data;
  const between = () => state.phase === "won" || state.phase === "lost";
  function take(id: CardId) {
    const card = cards[id];
    if (card.kind !== "consumable") state.cards.push(id);
    if (card.kind === "ability")
      state.abilities.push({ card: id, cooldown: 0, auto: false });
    if (card.kind === "boost") {
      state.shop[card.stat].value += card.amount;
      if (card.stat === "maxHealth") state.health += card.amount;
    }
    if (card.kind === "consumable") {
      const held = stock(id);
      if (held) held.held++;
      else state.consumables.push({ card: id, held: 1 });
    }
  }
  function openDraft(tick: number) {
    // Effects and Abilities already taken this Run are not offered again.
    const repeatable = (id: CardId) =>
      cards[id].kind === "boost" || cards[id].kind === "consumable";
    const eligible = state.deck.filter(
      (id) => repeatable(id) || !state.cards.includes(id),
    );
    const offer: CardId[] = [];
    while (offer.length < draftSize && eligible.length) {
      const index = Math.floor(next(state.draftStream) * eligible.length);
      offer.push(...eligible.splice(index, 1));
    }
    if (!offer.length) return;
    state.draft = offer;
    state.phase = "draft";
    events.push({ type: "draft", offer, tick });
  }
  function strike(enemy: Enemy, amount: number, source: DamageSource) {
    const damage = Math.min(enemy.hp, blunted(enemy.traits, source, amount));
    enemy.hp -= damage;
    state.signals.damage[source] += damage;
    const tick = state.tick;
    const id = enemy.id;
    const remainingHp = enemy.hp;
    if (source === "blast")
      events.push({ type: "blast", tick, id, damage, remainingHp });
    else events.push({ type: "shot", tick, id, damage, remainingHp, source });
    if (enemy.hp <= 0) {
      state.kills++;
      state.gold++;
      events.push({ type: "kill", tick, id: enemy.id });
    }
  }
  // Enemies counter the player's dominant approach over recent Waves.
  function adapt(tick: number) {
    const found = dominant(state.signals, state.traits);
    // Each check weighs only the Waves since the last one.
    state.signals = emptySignals();
    if (!found) return;
    const { cause, share } = found;
    const trait = causes[cause].trait;
    const level = (state.traits[trait] ?? 0) + 1;
    state.traits[trait] = level;
    const wave = state.wave;
    events.push({ type: "adapted", tick, wave, trait, level, cause, share });
  }
  function healTower(amount: number) {
    const health = Math.min(state.shop.maxHealth.value, state.health + amount);
    if (health > state.health)
      events.push({ type: "heal", health, tick: state.tick });
    state.health = health;
  }
  function held(card: CardId) {
    return state.abilities.find((a) => a.card === card);
  }
  function stock(card: CardId) {
    return state.consumables.find((c) => c.card === card);
  }
  // Blasts, freezes and heals, shared by Abilities and Consumables.
  function unleash(card: Card) {
    if ("damage" in card)
      for (const enemy of state.enemies)
        if (
          enemy.hp > 0 &&
          enemy.distance <= ("radius" in card ? card.radius : Infinity)
        )
          strike(enemy, card.damage, "blast");
    // A shorter freeze never cuts a longer one short.
    if ("seconds" in card)
      state.frozen = Math.max(state.frozen, ticksIn(card.seconds));
    if ("heal" in card) healTower(card.heal);
    state.enemies = state.enemies.filter((e) => e.hp > 0);
  }
  // Only external commands carry replay stamps.
  function cast(ability: Ability, command?: Stamped) {
    const id = ability.card;
    const card = cards[id];
    if (card.kind !== "ability") throw new Error("Not an Ability: " + id);
    ability.cooldown = ticksIn(card.cooldown);
    const tick = state.tick;
    events.push({ type: "cast", card: id, auto: !command, tick, command });
    unleash(card);
  }
  function perform(action: Action, command?: Stamped) {
    if (action.type === "cast" && state.phase === "running") {
      const ability = held(action.card);
      if (ability?.cooldown === 0) {
        cast(ability, command);
        return true;
      }
    }
    if (
      action.type === "usePotion" &&
      state.meta.clears >= milestones.potions &&
      state.phase === "running" &&
      state.potions.held > 0 &&
      state.health < state.shop.maxHealth.value
    ) {
      state.potions.held--;
      events.push({ type: "potionUsed", tick: state.tick, command });
      healTower(potion.heal);
      return true;
    }
    if (action.type === "useConsumable" && state.phase === "running") {
      const held = stock(action.card);
      const full = state.health >= state.shop.maxHealth.value;
      if (held?.held && !(full && heals(cards[held.card]))) {
        held.held--;
        const tick = state.tick;
        events.push({ type: "consumableUsed", card: held.card, tick, command });
        unleash(cards[held.card]);
        return true;
      }
    }
    if (
      action.type === "target" &&
      state.meta.clears >= milestones.targeting &&
      state.phase === "running" &&
      targetingPriorities.includes(action.priority)
    ) {
      state.targeting = action.priority;
      events.push({ type: "targeted", tick: state.tick, command });
      return true;
    }

    return false;
  }
  function matches(condition: Condition) {
    switch (condition.type) {
      case "health":
        return (
          state.health * 100 <= condition.percent * state.shop.maxHealth.value
        );
      case "wave":
        return state.wave >= condition.wave;
      case "ready":
        return held(condition.card)?.cooldown === 0;
      case "cooling":
        return (held(condition.card)?.cooldown ?? 0) > 0;
    }
  }
  // A Wave can begin with an empty field before its first group spawns.
  function hasTarget(action: Action) {
    if (action.type !== "cast" && action.type !== "useConsumable") return true;
    const card = cards[action.card];
    if (!("damage" in card)) return true;
    const radius = "radius" in card ? card.radius : Infinity;
    return state.enemies.some(
      (enemy) => enemy.hp > 0 && enemy.distance <= radius,
    );
  }
  function evaluateDirectives(targetChosen: boolean) {
    if (state.meta.clears < milestones.directives) return;
    for (const [index, rule] of state.meta.directives.entries()) {
      if (!rule.enabled || !matches(rule.condition)) continue;
      const { action } = rule;
      // The first matching priority owns targeting, even when already selected.
      const conflict =
        action.type === "target" &&
        (targetChosen || state.targeting === action.priority);
      if (action.type === "target") targetChosen = true;
      const row = index + 1,
        tick = state.tick;
      if (!conflict && hasTarget(action) && perform(action))
        events.push({
          type: "directiveFired",
          row,
          action: copy(action),
          tick,
        });
      else events.push({ type: "rejected", row, tick });
    }
  }
  function apply(command: Stamped) {
    if (
      command.type === "setDirectives" &&
      state.meta.clears >= milestones.directives &&
      validDirectives(command.directives, totalWaves)
    ) {
      state.meta.directives = copy(command.directives);
      events.push({ type: "directivesChanged", tick: state.tick, command });
      return;
    }
    if (
      command.type === "cast" ||
      command.type === "usePotion" ||
      command.type === "useConsumable" ||
      command.type === "target"
    ) {
      if (!perform(command, command))
        events.push({ type: "rejected", tick: state.tick, command });
      return;
    }
    if (
      command.type === "autoCast" &&
      (state.phase === "running" || state.phase === "draft") &&
      typeof command.on === "boolean"
    ) {
      const ability = held(command.card);
      if (ability) {
        ability.auto = command.on;
        events.push({
          type: "autoCast",
          card: command.card,
          on: command.on,
          tick: state.tick,
          command,
        });
        return;
      }
    }
    if (
      command.type === "pick" &&
      state.phase === "draft" &&
      state.draft.includes(command.card)
    ) {
      take(command.card);
      state.draft = [];
      state.phase = "running";
      events.push({
        type: "picked",
        card: command.card,
        tick: state.tick,
        command,
      });
      return;
    }
    if (
      command.type === "buyCard" &&
      between() &&
      isCard(command.card) &&
      available(state.meta.clears, command.card) &&
      !state.meta.collection.includes(command.card) &&
      state.meta.essence >= cards[command.card].price
    ) {
      const { price } = cards[command.card];
      state.meta.essence -= price;
      state.meta.collection.push(command.card);
      events.push({
        type: "purchase",
        price,
        balance: state.meta.essence,
        tick: state.tick,
        command,
      });
      return;
    }
    if (
      command.type === "buy" &&
      state.meta.clears >= milestones.shop &&
      state.phase === "running" &&
      Object.hasOwn(state.shop, command.stat)
    ) {
      const offer = state.shop[command.stat];
      if (state.gold >= offer.price) {
        state.gold -= offer.price;
        state.signals.spent[shopCause(command.stat)] += offer.price;
        offer.value += offer.step;
        const price = offer.price;
        offer.price *= 2;
        if (command.stat === "maxHealth") state.health += offer.step;
        events.push({
          type: "purchase",
          price,
          balance: state.gold,
          tick: state.tick,
          command,
        });
        return;
      }
    }
    if (
      command.type === "buyPotion" &&
      state.meta.clears >= milestones.potions &&
      state.phase === "running" &&
      state.gold >= state.potions.price
    ) {
      const { price } = state.potions;
      state.gold -= price;
      state.potions.held++;
      state.potions.price += potion.priceStep;
      events.push({
        type: "purchase",
        price,
        balance: state.gold,
        tick: state.tick,
        command,
      });
      return;
    }
    if (
      command.type === "upgrade" &&
      between() &&
      permanentStats.includes(command.stat)
    ) {
      const price = upgradePrice(state.meta, command.stat);
      if (price !== undefined && state.meta.essence >= price) {
        state.meta.essence -= price;
        state.meta[command.stat]++;
        events.push({
          type: "purchase",
          price,
          balance: state.meta.essence,
          tick: state.tick,
          command,
        });
        return;
      }
    }
    if (
      command.type !== "restart" ||
      !between() ||
      !unlocked(state.meta, command.tier ?? state.tier)
    ) {
      events.push({ type: "rejected", tick: state.tick, command });
      return;
    }
    events.push({ type: "restart", tick: state.tick, command });
    state = initial(
      next(seeds) * 4294967296,
      state.meta,
      command.tier ?? state.tier,
    );
    sequence = 0;
  }
  function step() {
    const tick = ++state.tick;
    for (const ability of state.abilities)
      ability.cooldown = Math.max(0, ability.cooldown - 1);
    for (const command of pending) apply(command);
    const manualTarget = pending.some(
      (c) => c.type === "target" && targetingPriorities.includes(c.priority),
    );
    pending = [];
    evaluateDirectives(manualTarget);
    // Abilities set to fire on their own act after external commands.
    for (const ability of state.abilities)
      if (ability.auto && ability.cooldown === 0) cast(ability);
    const { maxHealth, regeneration } = state.shop;
    // Accumulate thousandths of a health point, keeping the remainder.
    state.healingProgress += Math.round(regeneration.value * tickMs);
    if (state.healingProgress >= 1000) {
      if (state.health < maxHealth.value) {
        state.health++;
        events.push({ type: "heal", health: state.health, tick });
      }
      state.healingProgress -= 1000;
    }
    const enemies = state.enemies;
    const lastSpawnId = state.wave * waveSize;
    if (
      state.spawned < lastSpawnId &&
      (tick - state.waveStart) % ticksIn(groupIntervalSeconds) === 0
    ) {
      // A synchronized second group tests firing rate between Drafts.
      const rush =
        state.tier >= 4 &&
        state.wave > 5 &&
        state.wave <= 15 &&
        tick - state.waveStart === ticksIn(groupIntervalSeconds);
      for (let sector = 0; sector < groupSize; sector++) {
        const angle = (sector + next(state.random)) * (360 / groupSize);
        const id = ++state.spawned;
        const boss =
          state.wave === totalWaves && tick === state.waveStart && sector === 0;
        const dart = rush || (state.tier >= 2 && sector === groupSize - 1);
        const stats = enemyStats(state, sector, boss, dart, rush);
        const traits = boss ? {} : { ...state.traits };
        const { hp, speed } = adaptedStats(traits, stats.hp, stats.speed);
        enemies.push({
          id,
          angle,
          distance: 258,
          maxHp: hp,
          speed,
          boss,
          dart,
          hp,
          traits,
        });
        events.push({ type: "spawn", tick, id, angle, speed, boss, dart, hp });
      }
    }
    const has = (id: CardId) => state.cards.includes(id);
    // Frozen Enemies, including any that spawn meanwhile, hold their ground.
    const frozen = state.frozen > 0;
    if (frozen) state.frozen--;
    for (const enemy of frozen ? [] : enemies) {
      const { radius, factor } = cards.frostAura;
      const slowed = has("frostAura") && enemy.distance <= radius;
      enemy.distance -= (enemy.speed * (slowed ? factor : 1) * tickMs) / 1000;
    }
    // Higher is preferred; ties fall to the nearer Enemy, then the lower id.
    const preference = {
      nearest: () => 0,
      strongest: (e: Enemy) => e.hp,
      fastest: (e: Enemy) => e.speed,
    }[state.targeting];
    function choose(skip?: Enemy) {
      let target: Enemy | undefined;
      for (const enemy of enemies) {
        if (enemy === skip || enemy.hp <= 0) continue;
        if (enemy.distance > state.shop.range.value) continue;
        const lead = target ? preference(enemy) - preference(target) : 1;
        if (
          !target ||
          lead > 0 ||
          (lead === 0 &&
            (enemy.distance < target.distance ||
              (enemy.distance === target.distance && enemy.id < target.id)))
        )
          target = enemy;
      }
      return target;
    }
    const target = choose();
    // Carry fractional shot progress while firing, without banking idle time.
    if (state.cooldown > 0)
      state.cooldown -= state.shop.attackSpeed.value * tickMs;
    if (!target && state.cooldown < 0) state.cooldown = 0;
    if (target && state.cooldown <= 0) {
      state.cooldown += 1000;
      state.shots++;
      const { every, multiplier } = cards.critical;
      const boost =
        has("critical") && state.shots % every === 0 ? multiplier : 1;
      const hit = (enemy: Enemy, source: DamageSource) =>
        strike(
          enemy,
          state.shop.damage.value * boost +
            (enemy.boss ? state.shop.bossDamage.value : 0),
          source,
        );
      hit(target, boost > 1 ? "critical" : "plain");
      const pierced = has("piercing") && choose(target);
      if (pierced) hit(pierced, "pierce");
    }
    for (const enemy of enemies) {
      // Contact and shots land together. A killing shot cannot undo contact.
      if (enemy.distance <= 28) {
        enemy.hp = 0;
        const cost = enemy.boss ? 100 : breachCost(enemy.traits);
        state.health = Math.max(0, state.health - cost);
        events.push({
          type: "breach",
          tick,
          id: enemy.id,
          health: state.health,
        });
        if (!state.health) break;
      }
    }
    state.enemies = enemies.filter((e) => e.hp > 0);
    if (!state.health) state.phase = "lost";
    else if (state.spawned === lastSpawnId && !state.enemies.length) {
      const reward = essenceThroughWave(state.tier, state.wave) - state.earned;
      events.push({
        type: "waveCleared",
        wave: state.wave,
        tick,
        health: state.health,
        kills: state.kills,
        gold: state.gold,
        reward,
      });
      state.earned += reward;
      state.meta.essence += reward;
      state.meta.clears++;
      for (const system of Object.keys(
        milestones,
      ) as (keyof typeof milestones)[]) {
        if (state.meta.clears === milestones[system])
          events.push({ type: "revealed", system, tick });
      }
      if (state.wave === totalWaves) {
        state.phase = "won";
        if (state.meta.highestTier === 1) {
          events.push({ type: "revealed", system: "tiers", tick });
          events.push({ type: "revealed", system: "adaptation", tick });
        }
        state.meta.highestTier = Math.max(
          state.meta.highestTier,
          state.tier + 1,
        );
      } else {
        if (adapting(state.meta.highestTier) && state.wave % adaptEvery === 0)
          adapt(tick);
        if (state.wave % draftEvery === 0) openDraft(tick);
        state.wave++;
        state.waveStart = tick + 1;
      }
    }
    if (state.phase === "won" || state.phase === "lost")
      events.push({ type: state.phase, tick });
  }
  return {
    advance(count: number, capturePrevious = false) {
      let previous: Snapshot | undefined;
      if (!Number.isSafeInteger(count) || count < 0)
        throw new RangeError("Expected whole ticks");
      let ticks = 0;
      while (ticks < count && state.phase === "running") {
        if (capturePrevious && ticks === count - 1) previous = snapshot(state);
        step();
        ticks++;
      }
      return {
        ticks,
        previous,
        reason:
          state.phase === "running"
            ? "budget"
            : state.phase === "draft"
              ? "waiting"
              : "ended",
      };
    },
    submit(input: Command) {
      const command = {
        ...(input.type === "setDirectives" ? copy(input) : input),
        boundary: state.tick,
        sequence: sequence++,
      };
      if (state.phase === "running") pending.push(command);
      else apply(command);
    },
    serialise: (): Save => copy({ state, events, pending, sequence, seeds }),
    snapshot: () => snapshot(state),
    drainEvents() {
      const result = events;
      events = [];
      return result;
    },
  };
}
