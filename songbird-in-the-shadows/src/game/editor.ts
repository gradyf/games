import {
  cards,
  cardIds,
  targetingPriorities,
  totalWaves,
  type Action,
  type Directive,
  type TargetingPriority,
  type startDriver,
} from "../app";

const abilities = cardIds.filter((id) => cards[id].kind === "ability");
const consumables = cardIds.filter((id) => cards[id].kind === "consumable");
const actions: Action[] = [
  { type: "usePotion" },
  ...abilities.map((card) => ({ type: "cast" as const, card })),
  ...consumables.map((card) => ({ type: "useConsumable" as const, card })),
  ...targetingPriorities.map((priority) => ({
    type: "target" as const,
    priority,
  })),
];
function key(action: Action) {
  switch (action.type) {
    case "target":
      return "target:" + action.priority;
    case "usePotion":
      return action.type;
    default:
      return action.type + ":" + action.card;
  }
}
function conditionOptions(rule: Directive, select: HTMLSelectElement) {
  const condition = rule.condition;
  select.replaceChildren();
  if (condition.type === "health" || condition.type === "wave") {
    const health = condition.type === "health";
    for (let i = 1; i <= (health ? 100 : totalWaves); i++)
      select.add(new Option(i + (health ? "%" : ""), String(i)));
    select.value = String(
      condition.type === "health" ? condition.percent : condition.wave,
    );
    select.onchange = () => {
      rule.condition = health
        ? { type: "health", percent: Number(select.value) }
        : { type: "wave", wave: Number(select.value) };
    };
  } else {
    for (const card of abilities)
      select.add(new Option(cards[card].name, card));
    select.value = condition.card;
    select.onchange = () => {
      rule.condition = {
        type: condition.type,
        card: abilities[select.selectedIndex],
      };
    };
  }
}

export function directiveEditor(
  app: ReturnType<typeof startDriver>,
  labels: Record<TargetingPriority, string>,
) {
  const dialog = document.querySelector<HTMLDialogElement>("#editor")!;
  const template =
    document.querySelector<HTMLTemplateElement>("#rule-template")!;
  const list = document.querySelector<HTMLElement>("#rules")!;
  const feedback = document.querySelector<HTMLElement>("#rule-feedback")!;
  const fired = document.querySelector<HTMLElement>("#fired")!;
  function describe(action: Action) {
    switch (action.type) {
      case "target":
        return "Target " + labels[action.priority];
      case "usePotion":
        return "Use Potion";
      case "cast":
        return "Cast " + cards[action.card].name;
      case "useConsumable":
        return "Use " + cards[action.card].name;
    }
  }
  let saved = app.snapshot().meta.directives ?? [];
  let rows: Directive[] = [];
  function render() {
    list.replaceChildren();
    if (!rows.length)
      list.textContent =
        "No Directives yet. Try using a Potion when Tower health falls to 50%.";
    rows.forEach((rule, index) => {
      const row = template.content
        .querySelector("fieldset")!
        .cloneNode(true) as HTMLFieldSetElement;
      row.querySelector("legend")!.textContent = "Directive " + (index + 1);
      const toggle = row.querySelector("input")!;
      toggle.checked = rule.enabled;
      toggle.onchange = () => {
        rule.enabled = toggle.checked;
      };
      const [condition, value, action] = row.querySelectorAll("select");
      condition.value = rule.condition.type;
      conditionOptions(rule, value);
      condition.onchange = () => {
        switch (condition.value) {
          case "wave":
            rule.condition = { type: "wave", wave: 1 };
            break;
          case "ready":
          case "cooling":
            rule.condition = { type: condition.value, card: abilities[0] };
            break;
          default:
            rule.condition = { type: "health", percent: 50 };
        }
        conditionOptions(rule, value);
      };
      for (const choice of actions)
        action.add(new Option(describe(choice), key(choice)));
      action.value = key(rule.action);
      action.onchange = () => {
        rule.action = actions[action.selectedIndex];
      };
      const [up, down, remove] = row.querySelectorAll("button");
      const move = (to: number) => {
        rows.splice(index, 1);
        rows.splice(to, 0, rule);
        render();
      };
      up.disabled = index === 0;
      down.disabled = index === rows.length - 1;
      up.onclick = () => move(index - 1);
      down.onclick = () => move(index + 1);
      remove.onclick = () => {
        rows.splice(index, 1);
        render();
      };
      list.append(row);
    });
  }
  document.querySelector<HTMLButtonElement>("#directives")!.onclick = () => {
    rows = structuredClone(saved);
    render();
    feedback.textContent = fired.textContent;
    dialog.showModal();
  };
  document.querySelector<HTMLButtonElement>("#add-rule")!.onclick = () => {
    rows.push({
      enabled: true,
      condition: { type: "health", percent: 50 },
      action: { type: "usePotion" },
    });
    render();
    list.lastElementChild?.scrollIntoView({ block: "nearest" });
  };
  document.querySelector<HTMLButtonElement>("#cancel-rules")!.onclick = () =>
    dialog.close();
  document.querySelector<HTMLButtonElement>("#save-rules")!.onclick = () => {
    if (!app.setDirectives(rows)) {
      feedback.textContent =
        "Waiting for combat to catch up. Save again in a moment.";
      return;
    }
    saved = rows;
    fired.textContent = "";
    dialog.close();
  };
  app.subscribe((events) => {
    for (const event of events) {
      if (event.type === "restart") fired.textContent = "";
      if (event.type === "directiveFired") {
        fired.textContent =
          "Directive " + event.row + " · " + describe(event.action);
        feedback.textContent = fired.textContent;
      }
    }
  });
}
