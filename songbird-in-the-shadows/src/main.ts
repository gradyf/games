import { directiveEditor } from "./game/editor";
import { browserHistory } from "./historyStore";
import { browserProgress } from "./browserProgress";
import { runHistory, downloadHistory } from "./history";
import {
  cards,
  cardIds,
  causes,
  heldTraits,
  traits,
  available,
  milestones,
  type System,
  essenceThroughWave,
  heals,
  permanentStats,
  upgradePrice,
  upgradeStep,
  type CardId,
} from "./app";
import Phaser from "phaser";
import { openProgress } from "./progress";
import {
  startDriver,
  observe,
  testSeed,
  totalWaves,
  tickMs,
  potion,
  targetingPriorities,
  type TargetingPriority,
  type Stat,
  type Snapshot,
} from "./app";
import { battlefield, preloadInk, traitColours } from "./game/field";
const testing = import.meta.env.MODE === "e2e";

const get = (selector: string) =>
  document.querySelector<HTMLElement>(selector)!;
const progressStore = openProgress(await browserProgress());
const form = document.querySelector<HTMLFormElement>("#start")!;
const tier = document.querySelector<HTMLInputElement>("#tiers input")!;
function showPayout() {
  get("#payout").textContent = tier.validity.valid
    ? `${essenceThroughWave(tier.valueAsNumber, totalWaves)} Essence for a complete Run`
    : "Choose an unlocked Tier";
}
tier.oninput = showPayout;
function offerTiers(highest: number, selected: number) {
  get("#tiers").hidden = highest === 1;
  tier.max = String(highest);
  tier.value = String(selected);
  showPayout();
  get("#unlocked").textContent = " of " + highest + " unlocked";
}
const store = browserHistory();
function historyWarning() {
  get("#log-warning").textContent =
    "Run logs unavailable. Check browser storage.";
}
get("#export").onclick = () => downloadHistory(store).catch(historyWarning);
const highest = progressStore.meta?.highestTier ?? 1;
if (highest > 1) {
  get("#bank").hidden = get("#export").hidden = false;
  offerTiers(highest, highest);
  get(".controls").inert = true;
  get("#essence").textContent = String(progressStore.meta?.essence);
  get("section").hidden = false;
  get("h2").textContent = "Choose a Tier";
  get("#warning").textContent = progressStore.warning();
  await new Promise<void>((resolve) => {
    form.onsubmit = (event) => {
      event.preventDefault();
      resolve();
    };
  });
  get("section").hidden = true;
  get(".controls").inert = false;
}
const app = startDriver(
  testing ? testSeed : crypto.getRandomValues(new Uint32Array(1))[0],
  testing,
  progressStore,
  tier.valueAsNumber,
);
const history = runHistory(app, store, historyWarning);
get("#export").onclick = () => history.download();
const labels: Record<Stat, string> = {
  damage: "Damage",
  bossDamage: "Boss bonus",
  attackSpeed: "Attack speed",
  range: "Range",
  maxHealth: "Max health",
  regeneration: "Regeneration",
};
const glyphs: Record<Stat, string> = {
  damage: "M4 20L16 8M7 13l5 5M9 11L18 2l4-1-1 5-9 9M3 18l3 3",
  bossDamage: "M3 8l5 4 4-8 4 8 5-4-2 10H5zM6 21h12",
  attackSpeed: "M13 2L4 14h7l-1 8 10-13h-8z",
  range: "M12 4a8 8 0 1 0 .01 0M12 1v6M12 17v6M1 12h6M17 12h6M11 12h2",
  maxHealth: "M12 21L3 12C-2 4 7 1 12 7c5-6 14-3 9 5z",
  regeneration:
    "M4 9a8 8 0 0 1 15-1l2 2m0-6v6h-6M20 15a8 8 0 0 1-15 1l-2-2m0 6v-6h6M12 9v6M9 12h6",
};
const marks = Array.from({ length: totalWaves }, () =>
  get("#track").appendChild(document.createElement("i")),
);
marks[0].className = "active";
const offers = (Object.keys(labels) as Stat[]).map((stat) => {
  const button = document.createElement("button");
  const detail = document.createElement("span");
  const cost = document.createElement("b");
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(icon.namespaceURI, "path");
  path.setAttribute("d", glyphs[stat]);
  icon.append(path);
  button.append(icon, labels[stat], cost, detail);
  button.disabled = true;
  button.onclick = () => app.buy(stat);
  get("#offers").append(button);
  function format(value: number) {
    if (stat === "bossDamage") return "+" + value + " per hit";
    if (stat === "attackSpeed") return value.toFixed(2) + " /s";
    if (stat === "regeneration") return value.toFixed(1) + " HP/s";
    return String(value);
  }
  return (state: Snapshot, catchingUp: boolean) => {
    if (!state.shop || state.gold === undefined) return;
    const { value, price, step } = state.shop[stat];
    button.disabled =
      catchingUp || state.phase !== "running" || state.gold < price;
    cost.textContent = price + " Gold";
    detail.textContent = format(value) + " → " + format(value + step);
  };
});
// Buy Potions for Gold; use one whenever the Tower needs healing.
const buyPotion = get("#buy-potion") as HTMLButtonElement;
const usePotion = get("#use-potion") as HTMLButtonElement;
buyPotion.onclick = () => app.buyPotion();
usePotion.onclick = () => app.usePotion();
get("#buy-potion span").textContent = "+" + potion.heal + " health when used";
function showPotions(state: Snapshot, catchingUp: boolean) {
  if (!state.potions || !state.shop || state.gold === undefined) return;
  const { held, price } = state.potions;
  const busy = catchingUp || state.phase !== "running";
  get("#buy-potion b").textContent = price + " Gold";
  get("#use-potion b").textContent = held + " held";
  buyPotion.disabled = busy || state.gold < price;
  usePotion.disabled =
    busy || !held || state.health >= state.shop.maxHealth.value;
}
// Consumables from Drafts are held and used the same way as Potions.
const consumableButtons = new Map<CardId, HTMLButtonElement>();
function showConsumables(state: Snapshot, catchingUp: boolean) {
  const panel = get("#consumables");
  if (!state.consumables || !state.shop) return;
  panel.hidden = !state.consumables.length;
  const busy = catchingUp || state.phase !== "running";
  for (const { card, held } of state.consumables) {
    let button = consumableButtons.get(card);
    if (!button) {
      button = document.createElement("button");
      button.append(
        "Use " + cards[card].name + " ",
        document.createElement("b"),
      );
      button.onclick = () => app.useConsumable(card);
      consumableButtons.set(card, button);
    }
    button.querySelector("b")!.textContent = held + " held";
    const full = state.health >= state.shop.maxHealth.value;
    button.disabled = busy || !held || (full && heals(cards[card]));
  }
  const shown = state.consumables.map(({ card }) =>
    consumableButtons.get(card)!,
  );
  if (
    shown.length !== panel.children.length ||
    shown.some((button, i) => panel.children[i] !== button)
  )
    panel.replaceChildren(...shown);
}
const targetingLabels: Record<TargetingPriority, string> = {
  nearest: "Nearest",
  strongest: "Strongest",
  fastest: "Fastest",
};
directiveEditor(app, targetingLabels);
const targeting = get("#targeting");
const choices = new Map<TargetingPriority, HTMLInputElement>();
for (const priority of targetingPriorities) {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "targeting";
  input.value = priority;
  input.onchange = () => app.target(priority);
  label.append(input, targetingLabels[priority]);
  targeting.append(label);
  choices.set(priority, input);
}
function showTargeting(state: Snapshot, catchingUp: boolean) {
  for (const [priority, input] of choices) {
    // Mirror the simulation, so a rejected change snaps back.
    input.checked = priority === state.targeting;
    input.disabled = catchingUp || state.phase !== "running";
  }
}
const upgrades = permanentStats.map((stat) => {
  const button = document.createElement("button");
  const name = document.createElement("span");
  const hint = document.createElement("small");
  hint.textContent = {
    maxHealth: "Survive more breaches in the opening Waves.",
    range: "Reach Enemies sooner and fire earlier.",
    maxSpeed: "Cycle speeds without changing combat.",
  }[stat];
  button.append(name, hint);
  button.onclick = () => app.upgrade(stat);
  get("#upgrades").append(button);
  return ({ meta }: Snapshot) => {
    if (meta.clears < milestones.upgrades) return;
    const price = upgradePrice(meta, stat);
    if (price === undefined) {
      name.textContent = `${meta.maxSpeed}× game speed unlocked`;
      button.disabled = true;
      return;
    }
    const title =
      stat === "maxSpeed"
        ? `Unlock ${(meta.maxSpeed ?? 2) + 1}× game speed`
        : `Permanent ${labels[stat].toLowerCase()} +${upgradeStep}`;
    name.textContent = `${title} · ${price} Essence`;
    button.disabled = meta.essence < price;
  };
});
function cardButton(id: CardId) {
  const card = cards[id];
  const button = document.createElement("button");
  const name = document.createElement("strong");
  const kind = document.createElement("em");
  const text = document.createElement("span");
  name.textContent = card.name;
  kind.textContent = {
    effect: "Effect",
    ability: "Ability",
    boost: "Boost",
    consumable: "Consumable",
  }[card.kind];
  text.textContent = card.text;
  button.append(name, kind, text);
  return button;
}
const cardShop = cardIds.map((id) => {
  const button = cardButton(id);
  const cost = document.createElement("b");
  button.append(cost);
  button.onclick = () => app.buyCard(id);
  get("#card-shop").append(button);
  return ({ meta }: Snapshot) => {
    button.hidden = !available(meta.clears, id);
    const owned = meta.collection?.includes(id);
    cost.textContent = owned ? "Owned" : cards[id].price + " Essence";
    button.disabled = owned || meta.essence < cards[id].price;
  };
});
function showDraft(state: Snapshot) {
  const offer = get("#draft-offer");
  get("#draft").hidden = state.phase !== "draft";
  if (!state.draft) return;
  const key = state.draft.join();
  if (offer.dataset.offer === key) return;
  offer.dataset.offer = key;
  offer.replaceChildren(
    ...state.draft.map((id) => {
      const button = cardButton(id);
      button.onclick = () => app.pick(id);
      return button;
    }),
  );
}
// One row per held Ability: a cast button showing its cooldown, and an auto switch.
const abilityRows = new Map<CardId, (state: Snapshot, busy: boolean) => void>();
function showAbilities(state: Snapshot, catchingUp: boolean) {
  const panel = get("#abilities");
  if (!state.abilities) return;
  panel.hidden = !state.abilities.length;
  const held = state.abilities.map((a) => a.card).join();
  if (panel.dataset.held !== held) {
    panel.dataset.held = held;
    abilityRows.clear();
    panel.replaceChildren(
      ...state.abilities.map(({ card }) => {
        const row = document.createElement("div");
        const button = document.createElement("button");
        const name = document.createElement("strong");
        const status = document.createElement("b");
        const label = document.createElement("label");
        const auto = document.createElement("input");
        name.textContent = cards[card].name;
        button.append(name, status);
        button.onclick = () => app.cast(card);
        auto.type = "checkbox";
        auto.onchange = () => app.autoCast(card, auto.checked);
        label.append(auto, "Auto");
        label.title = cards[card].name + " fires on its own";
        auto.ariaLabel = label.title;
        row.append(button, label);
        abilityRows.set(card, (state, busy) => {
          const ability = state.abilities?.find((a) => a.card === card);
          if (!ability) return;
          const seconds = Math.ceil(ability.cooldown / (1000 / tickMs));
          status.textContent = ability.cooldown ? seconds + " s" : "Ready";
          button.disabled = busy || ability.cooldown > 0;
          // Mirror the simulation, so a rejected change snaps back.
          auto.checked = ability.auto;
          auto.disabled = busy;
        });
        return row;
      }),
    );
  }
  const busy = catchingUp || state.phase !== "running";
  for (const update of abilityRows.values()) update(state, busy);
}
const explanations: Record<System, [string, string]> = {
  directives: [
    "Directives",
    "Open Directives to automate actions with ordered rules.",
  ],
  shop: ["Shop", "Spend Gold from kills to strengthen the Tower for this Run."],
  speed: [
    "Game speed",
    "Use the speed button beside Pause to switch between 1× and 2×.",
  ],
  targeting: [
    "Targeting Priority",
    "Choose which Enemy the Tower attacks first in the Shop.",
  ],
  potions: [
    "Potions",
    "Buy a Potion with Gold and use it when the Tower needs healing.",
  ],
  upgrades: [
    "Permanent upgrades",
    "Spend Essence between Runs to improve your Tower or unlock faster speeds.",
  ],
  cards: [
    "Cards and Drafts",
    "Buy Cards between Runs. Every five Waves, pick one from your Collection.",
  ],
  abilities: [
    "Abilities",
    "Buy Ability Cards between Runs. Draft one to cast it yourself or turn on Auto.",
  ],
  consumables: [
    "Consumables",
    "Buy Consumable Cards between Runs. Draft one to get a single-use item.",
  ],
  adaptation: [
    "Adaptation",
    "Every four Waves, Enemies grow Traits that counter how you have been winning. They reset when the Run ends.",
  ],
  tiers: [
    "Tiers",
    "Choose a harder Tier for more Essence when starting a Run.",
  ],
};
// The Enemies' current Traits, with the latest Adaptation notice.
function showTraits(state: Snapshot) {
  const panel = get("#adaptation");
  const held = heldTraits(state.traits);
  panel.hidden = !held.length;
  if (!held.length) get("#adaptation p").textContent = "";
  const key = held.map((t) => t.join(" ")).join();
  if (panel.dataset.traits === key) return;
  panel.dataset.traits = key;
  get("#adaptation ul").replaceChildren(
    ...held.map(([trait, level]) => {
      const item = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = traits[trait].name + " " + level;
      name.style.color = traitColours[trait];
      item.append(name, " " + traits[trait].text);
      return item;
    }),
  );
}
const notices: System[] = [];
let dismissal: number | undefined;
function scheduleDismissal() {
  window.clearTimeout(dismissal);
  if (!document.hidden && !get("#reveal").hidden)
    dismissal = window.setTimeout(showNext, 6000);
}
document.addEventListener("visibilitychange", scheduleDismissal);
function showNext() {
  const panel = get("#reveal");
  const next = notices.shift();
  panel.hidden = !next;
  if (!next) return;
  const [title, description] = explanations[next];
  get("#reveal strong").textContent = title + " revealed";
  get("#reveal span").textContent = description;
  scheduleDismissal();
}
function showSystems(state: Snapshot) {
  get("#automation").hidden = !state.meta.directives;
  get("aside").hidden = !state.shop;
  get("#bank").hidden = get("#export").hidden = !state.shop;
  get("#speed").hidden = !state.meta.maxSpeed;
  targeting.hidden = !state.targeting;
  get("#potions").hidden = !state.potions;
  get("#current-tier").hidden = !state.tier;
  get("#upgrades").hidden = state.meta.clears < milestones.upgrades;
}
const pause = get("#pause");
pause.onclick = () => {
  const stopped = app.pause();

  pause.ariaLabel = stopped ? "Resume" : "Pause";
};
get("#speed").onclick = () => (get("#speed").textContent = app.faster() + "×");
form.onsubmit = (event) => {
  event.preventDefault();
  app.restart(tier.valueAsNumber);
};
function create(this: Phaser.Scene) {
  const field = battlefield(this);
  if (testing) {
    window.songbird = observe(app);
    pause.ariaLabel = "Resume";
  }
  let last = app.snapshot();
  showSystems(last);
  app.subscribe((events) => {
    for (const event of events)
      if (event.type === "revealed") {
        notices.push(event.system);
        if (get("#reveal").hidden) showNext();
      } else if (event.type === "adapted") {
        const { trait, level, cause, share, wave } = event;
        const { label, of } = causes[cause];
        get("#adaptation p").textContent =
          `Wave ${wave}: Enemies grew ${traits[trait].name} ${level} ` +
          `against your ${label} (${Math.round(share * 100)}% of ${of}).`;
      } else if (event.type === "shot") {
        const enemy = last.enemies.find((e) => e.id === event.id);
        if (enemy) field.shot(enemy, event.tick);
      }
  });
  this.events.on("update", () => {
    const { previous, current, alpha, catchingUp } = app.frame();
    field.draw(previous, current, alpha);
    if (last !== current) {
      if (last.meta.clears !== current.meta.clears) showSystems(current);
      get("#catchup").hidden = !catchingUp;
      for (const control of document.querySelectorAll(".controls button"))
        (control as HTMLButtonElement).disabled =
          catchingUp || current.phase !== "running";
      const waveName = current.wave === totalWaves ? "Boss Wave" : "Wave";
      const progress = current.wave + " / " + totalWaves;
      get(".wave span").textContent = waveName;
      get(".wave strong").textContent = progress;
      if (
        last.wave !== current.wave ||
        last.phase !== current.phase ||
        current.tick === 0
      ) {
        marks.forEach(
          (mark, i) =>
            (mark.className =
              i + 1 < current.wave || current.phase === "won"
                ? "cleared"
                : i + 1 === current.wave
                  ? "active"
                  : ""),
        );
      }
      const boss = current.enemies.find((e) => e.boss);
      get("#boss").hidden = !boss || current.phase !== "running";
      if (boss) {
        get("#boss span").textContent = `Boss · ${boss.hp} / ${boss.maxHp}`;
        const meter =
          document.querySelector<HTMLProgressElement>("#boss progress")!;
        meter.max = boss.maxHp;
        meter.value = boss.hp;
      }
      get("section > small").textContent = waveName + " " + progress;
      get("#warning").textContent = app.saveWarning();
      get("#essence").textContent = String(current.meta.essence);
      const ended = current.phase === "won" || current.phase === "lost";
      if (current.phase !== last.phase) {
        const notice = get("#reveal");
        if (ended) get("#earned").after(notice);
        else get("main").append(notice);
      }
      if (ended) {
        get("#earned").textContent = current.earned + " Essence earned";
        for (const update of upgrades) update(current);
        for (const update of cardShop) update(current);
        get("#card-shop").hidden = !current.meta.collection;
      }
      showDraft(current);
      showTraits(current);
      get("#run-cards").textContent = current.cards?.length
        ? "Cards: " + current.cards.map((id) => cards[id].name).join(", ")
        : "";
      get("#current-tier").textContent = current.tier
        ? "Tier " + current.tier
        : "";
      if (ended && last.phase !== current.phase)
        offerTiers(current.meta.highestTier ?? 1, current.tier ?? 1);
      get("#gold").textContent = String(current.gold ?? 0);
      for (const update of offers) update(current, catchingUp);
      showPotions(current, catchingUp);
      showConsumables(current, catchingUp);
      showTargeting(current, catchingUp);
      showAbilities(current, catchingUp);
      const max = current.shop?.maxHealth.value ?? 100;
      get("#health").textContent = current.health + " / " + max;
      document.querySelector<HTMLProgressElement>("#hp")!.max = max;
      document.querySelector<HTMLProgressElement>("#hp")!.value =
        current.health;
      get("#kills").textContent = String(current.kills);
      get("section").hidden = !ended;
      get("h2").textContent =
        current.phase === "won" ? "Run won" : "Tower fallen";
      last = current;
    }
  });
}
new Phaser.Game({
  type: Phaser.WEBGL,
  parent: "field",
  transparent: true,
  scale: { mode: Phaser.Scale.RESIZE },
  scene: {
    preload(this: Phaser.Scene) {
      preloadInk(this);
    },
    create,
  },
});
