import { cards, isCard, type CardId } from "./cards";

export const targetingPriorities = ["nearest", "strongest", "fastest"] as const;
export type TargetingPriority = (typeof targetingPriorities)[number];
export type Condition =
  | { type: "health"; percent: number }
  | { type: "wave"; wave: number }
  | { type: "ready" | "cooling"; card: CardId };
export type Action =
  | { type: "cast"; card: CardId }
  | { type: "usePotion" }
  | { type: "useConsumable"; card: CardId }
  | { type: "target"; priority: TargetingPriority };
export type Directive = {
  enabled: boolean;
  condition: Condition;
  action: Action;
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function validCondition(value: unknown, waves: number) {
  if (!record(value)) return false;
  const positive = (n: unknown, max: number) =>
    typeof n === "number" && Number.isInteger(n) && n > 0 && n <= max;
  switch (value.type) {
    case "health":
      return positive(value.percent, 100);
    case "wave":
      return positive(value.wave, waves);
    case "ready":
    case "cooling":
      return isCard(value.card) && cards[value.card].kind === "ability";
    default:
      return false;
  }
}
function validAction(value: unknown) {
  if (!record(value)) return false;
  switch (value.type) {
    case "usePotion":
      return true;
    case "cast":
      return isCard(value.card) && cards[value.card].kind === "ability";
    case "useConsumable":
      return isCard(value.card) && cards[value.card].kind === "consumable";
    case "target":
      return targetingPriorities.some(
        (priority) => priority === value.priority,
      );
    default:
      return false;
  }
}
export function validDirectives(
  rows: unknown,
  waves: number,
): rows is Directive[] {
  return (
    Array.isArray(rows) &&
    rows.every(
      (row) =>
        record(row) &&
        typeof row.enabled === "boolean" &&
        validCondition(row.condition, waves) &&
        validAction(row.action),
    )
  );
}
