// Balance report, run with `npm run balance`. Kept out of `npm test`: it measures, it doesn't assert.
import { test } from "vitest";
import { create, tickMs, totalWaves } from "../src/sim";

const seeds = Number(process.env.SEEDS ?? 300);

test(`balance over ${seeds} seeds`, () => {
  const wins: number[] = [];
  const lossesByWave: Record<number, number> = {};
  const minutes: number[] = [];
  for (let seed = 1; seed <= seeds; seed++) {
    const game = create(seed);
    game.advance(1_000_000);
    const end = game.snapshot();
    minutes.push((end.tick * tickMs) / 60_000);
    if (end.phase === "won") wins.push(end.health);
    else lossesByWave[end.wave] = (lossesByWave[end.wave] ?? 0) + 1;
  }
  const median = (xs: number[]) =>
    xs.length ? [...xs].sort((a, b) => a - b)[xs.length >> 1] : NaN;
  const pct = ((100 * wins.length) / seeds).toFixed(0);
  console.log(
    [
      `Runs won: ${wins.length}/${seeds} (${pct}%)`,
      `Health at a win: min ${Math.min(...wins)}, median ${median(wins)}, max ${Math.max(...wins)}`,
      `Losses by Wave (of ${totalWaves}): ${JSON.stringify(lossesByWave)}`,
      `Run length at 1×: median ${median(minutes).toFixed(1)} min`,
    ].join("\n"),
  );
});
