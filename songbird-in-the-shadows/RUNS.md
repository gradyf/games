# Essence and Run history

[Issue #9](https://github.com/gradyf/games/issues/9) implements stories 23–28
of [#5](https://github.com/gradyf/games/issues/5). The owner also requested
detailed logs for balance and usage analysis.

## Playing and tuning

The header shows spendable Essence. Each clear pays 1. Clearing the Boss Wave
pays 11 including the 10 bonus, giving 30 for a win. Defeat on Wave 20 pays
19 in total. The summary shows gross earnings even after purchases.

Between Runs, +2 max health and +2 range each cost 10, 20, 30, … Essence on
independent tracks. These small steps let most first losses buy an upgrade
while keeping Gold purchases larger. On the next Run the Tower starts at
full upgraded health and range. Gold, Shop upgrades and Shop prices reset.

Game speed starts at 1× on page load. The speed button cycles through all
unlocked speeds. Saves from versions 1–3 start with 1× and 2×. Between Runs,
3× costs 10 Essence and 4× costs another 20. At every speed a tick lasts
50 ms of game time. Only the number of ticks per real second changes.

Tune rewards and permanent offers in `src/sim/index.ts`. Check the unupgraded
baseline with `npm run balance`. It samples 300 seeds without player input.

## Durable progress

The driver in `src/app.ts` loads Meta-progression before creating the simulation.
Only the simulation grants rewards and validates purchases. The driver writes
after a batch changes Essence, including the final clear and bonus together.
Reload starts a fresh Run. No offline credit or interrupted combat is restored.

`src/progress.ts` uses injected Storage methods. Browser localStorage key
`songbird:progress` holds an envelope like

```json
{"version":4,"revision":21,"meta":{"essence":20,"maxHealth":1,"range":0,"highestTier":2,"maxSpeed":3}}
```

The two stats count purchases. Version 2 saves start at Tier 1.
Winning unlocks the next Tier in the final reward write. Replaying a lower
Tier never reduces the highest unlock. Once Tier 2 is available, reload
offers a choice before starting combat. New Run records include `tier`.
Ordinary Enemies have Tier + 1 HP and the Boss has six times that amount.
From Tier 2, one Enemy per group is a violet dart moving at 54 units/s. Version 1 is an Essence-only migration fixture.
Add each next migration in sequence before validation. Test old and future
versions. The last valid primary goes to `songbird:progress:backup` before
replacement. A damaged primary falls back to this copy. Newer versions and
unrecoverable data disable writes. A storage warning means changes may only
exist in memory. Preserve both keys before troubleshooting or clearing data.
A changed primary blocks stale writes until reload. Use one tab for play.
With Web Locks, the first tab holds the write lock until page hide. Other
tabs can play but must reload after it closes to save. Browsers without Web
Locks rely on revision checks alone and can race on simultaneous writes.

## Collecting logs

Click **Export Run logs** to download `songbird-runs-<timestamp>.json`.
Each browser retains up to 50 recent Runs including the current one in
IndexedDB database `songbird:history`, store `runs`. The game sends nothing
to a server. For analysis across devices, collect exports from willing
players. Exports include timestamps and play patterns. They cannot restore
progress. Clearing site data removes both stores.

`src/history.ts` subscribes to the driver's events and presentation controls.
It checkpoints on start, purchases, rejections, Wave clears, outcomes, restarts,
controls, visibility changes, page hide and export, plus event batches at
least 100 ticks past the previous checkpoint. A crash can lose the tail.
History errors have their own warning and leave progress saving independent.

## Reading version 1 exports

The envelope contains `version`, `exportedAt` and `runs`. Times are UTC ISO
strings. Deduplicate overlapping exports by Run `id`, keeping the latest
`updatedAt`. Group by `build` (GitHub SHA or local) before comparing balance.
A random `session` groups Runs from one page load. It changes on refresh.

- Each Run carries its own version, seed, startedAt, updatedAt and tickMs.
  Multiply tick by tickMs for simulated milliseconds. Event `at` is the
  observation time, so catch-up batches can share a timestamp.
- `initial` and latest `summary` contain tick, phase, Wave, health, spawned,
  kills, Gold, gross Essence earned, Meta-progression and Shop offers.
  Initial also has speed, paused and catchingUp. A running record may be
  live or interrupted. Exclude it from completed win rates.
- `waves` indexes clears by Wave and tick with remaining health, cumulative
  kills, Gold balance and that Wave's reward. A failed Wave has no clear.
- `events` preserves order within a tick. Join spawn (angle, speed, boss,
  hp), shot (damage, remainingHp), breach (remaining Tower health) and
  kill by Enemy id within the Run. Heal records Tower health. Wave clears
  also appear here. Won and lost mark combat end.
- Purchases record price, remaining balance and stamped command. A buy
  spends Gold and an upgrade spends Essence. Rejections and restarts keep
  their commands. Boundary is the submission tick and sequence orders inputs.
  Wave clears and permanent purchases include `saved` and, on failure,
  `saveWarning`. This describes the write at that point. A later successful
  write can bank earlier changes from the same session.
  Between-Run actions belong to the finished Run. Pause, speed, catch-up
  and visibility events describe use of the page.

Count completed outcomes and list individual purchase decisions with jq.

```sh
jq '[.runs[].summary | select(.phase != "running")] | group_by(.phase) | map({phase:.[0].phase,count:length})' export.json
jq -r '.runs[] | .id as $run | .events[] | select(.type=="purchase") | [$run,.tick,.command.type,.command.stat,.price,.balance] | @csv' export.json
```

## Handoff and verification

Run the commands in README. See `tests/essence.test.ts` for fixed-seed
rewards and spending, `tests/saving.test.ts` for migration, backup, stale tabs
and failed writes, and `e2e/game.spec.ts` for the built UI and export after
reload. Recheck the production header after Pages deploys.

When persistent changes no longer always change Essence, replace the driver's
Essence comparison with a Meta-progression revision or dirty signal. Specify
Mutator rounding before implementing multipliers. Keep save import/export
(#38) separate from Run history. See ADR 0001 for simulation boundaries.
