# Essence and Run history

[Issue #9](https://github.com/gradyf/games/issues/9) implements stories 23–28
of [#5](https://github.com/gradyf/games/issues/5). The owner also requested
detailed logs for balance and usage analysis.

## Playing and tuning

The header shows spendable Essence. Each clear pays 1, plus a cumulative
Tier bonus of `floor((Tier - 1) × cleared Waves / 20)`. Victory adds 10 more.
A full Run pays 30 on Tier 1, 35 on Tier 6 and 39 on Tier 10. Defeat on
Wave 20 pays 19 on Tier 1. The summary shows gross earnings even after purchases.

The Boss bonus costs 60 Gold and doubles in price after each purchase.
Each level adds 3 damage per Boss hit after critical multipliers, including
piercing hits. Abilities use their own damage.

Between Runs, +2 max health and +2 range each cost 10, 20, 30, … Essence on
independent tracks. These small steps let most first losses buy an upgrade
while keeping Gold purchases larger. On the next Run the Tower starts at
full upgraded health and range. Gold, Shop upgrades and Shop prices reset.

Game speed starts at 1× on page load. The speed button cycles through all
unlocked speeds. Saves from versions 1–3 start with 1× and 2×. Between Runs,
3× costs 10 Essence and 4× costs another 20. At every speed a tick lasts
50 ms of game time. Only the number of ticks per real second changes.

Tune rewards and permanent offers in `src/sim/index.ts`. Check the unupgraded
Tier 1 baseline and the strategy comparison with `npm run balance`.

## Combat balance

The original report measures unattended Tier 1 play. The comparison runs
seeds 1–300 on Tiers 1–4 with nearest targeting, no Cards (so no Drafts)
and no permanent upgrades on Tier 1. Higher Tiers start with one permanent
health and range purchase each. Use `SEEDS=30 npm run balance` for a quick check.

Each plan checks the next purchase once per game second. It buys at most
one item, in order, as soon as Gold permits. See `scripts/combat.test.ts`
for the exact ordering.

| Plan | Shop policy |
| --- | --- |
| idle | No purchases |
| damage | Stop at Tier + 1 damage, enough for a single hit through Wave 5 |
| allDamage | Keep buying damage. Seven purchases cost 381 Gold and the eighth alone costs 384, beyond the remaining Gold from 480 Enemies |
| volley | Start at Tier + 1 damage, then prioritize attack speed and range with two more damage purchases |
| sustain | Start at Tier + 1 damage, then mix regeneration and health with attack speed, range and one more damage purchase |

Wins and Waves reached are counts. The two percentages use winners only
and count any breach from Wave 3 or Wave 11 onward, even if healed. HP
is the median lowest health reached per Run. Gold and duration are medians
across wins and losses. Boss seconds measure median spawn-to-kill time
among kills only. A dash means no observations. Essence per minute divides
total earned by total time at 1×, excluding menus and pauses. The detailed
rows give raw counts by Wave. Compare breaches with the number reaching
that Wave so early losses do not look like safer late Waves.

Tier 1 keeps the first 15 Waves unchanged. The final five Waves
mix fragile and tougher Enemies and add 3.5 units/s. The Boss has 75 HP
and moves at 3.8 units/s to give an unupgraded Tower time to fire.
On higher Tiers, each five-Wave block adds 6 units/s after the opening
block, including for the dart that starts at 54 units/s. On Tiers 2 and 3, half the spawn
positions gain 0, 1, 3 and 7 HP over the base Tier + 1 HP across those
blocks. The Boss replaces one of those positions, has 44 × (Tier + 1) HP
and moves at 7 units/s.

From Tier 4, Wave 1 starts at 4 HP so the Tower can fund its first
purchase. Waves 2–5 have 5 HP. Later Waves cap base HP at 6 through
Wave 10 and 8 thereafter. The tougher half gains 0, 3, 6 and then
7 HP plus one per Tier above 7 in the last block. On Waves 6–15 the
second group consists of eight darts with 1 extra HP on Waves 6–10
and 2 on Waves 11–15. This rewards attack speed between Drafts.

The progression report compares Tiers 4–10 with the same 300 seeds,
nearest targeting, one permanent health and range purchase each, and
an empty or seven-Card Collection. See `scripts/progression.test.ts`
for the mixed Shop sequence, which ends with a Boss bonus. Drafts take
the first available pick in this order — piercing, damage, critical,
attack speed, frost, range, health. No Abilities are equipped.
The report counts Runs earning 3 Gold (three kills), clearing Wave 5
and winning, plus total picks and Boss purchases. Breaches are averaged
per Run reaching each five-Wave block. Income uses game time at 1×.

## Unfolding

A new save starts with the Tower, Enemies and Waves. Each Wave cleared on
any Tier counts once, even in a Run that ends in defeat. Reloading starts
a new Run and retains the count. No Gold purchases, permanent upgrades,
Cards or Essence spending are prerequisites.

| Lifetime Waves cleared | What appears |
| --- | --- |
| 1 | Shop, Gold earned so far, Essence balance and log export |
| 2 | 2× game speed |
| 4 | Targeting Priority |
| 6 | Potions |
| 10 | Permanent upgrades between Runs, including faster speeds |
| 15 | Cards and Drafts. Buy a Card between Runs to start seeing Drafts |
| 17 | Ability Cards |
| 19 | Consumable Cards |
| 21 | Directives |
| First victory | Tier selection, with Tier 2 available |

The simulation emits a single `revealed` event per milestone. The browser
queues short explanations even when several milestones occur in one batch.
The snapshot omits hidden systems. The full simulation save keeps internal
values such as Gold, so picking up the Shop never costs the first Wave's kills.

## Directives

Open **Directives** in the footer. Each row compares Tower health with a
percentage of maximum health (inclusive), checks the current Wave against
a minimum, or checks whether a held Ability is ready or cooling down.
A missing Ability satisfies neither cooldown condition. Rows can cast an
Ability, use a Potion or held Consumable, or change Targeting Priority.
For example, set Tower health to at most 50% and choose Use Potion.
Buy the Potion in the Shop first. Rules never buy supplies.

Each tick reduces cooldowns, applies player commands in order, evaluates
enabled rows once each from top to bottom, then handles Auto and combat.
Automated damage actions wait for a living Enemy in range.
Every row sees the effects of earlier actions. A player targeting change
takes precedence for that tick. Otherwise the first matching targeting
row wins even if that priority is already active. Only actual changes
and successful uses or casts update the last-fired row and action.

Save Directives persists the whole ordered list even while paused. It
takes effect at the next tick or immediately at a Draft or Run end.
A Run restart retains the list and clears the last-fired indicator.
Replay the stamped edits, never the resulting actions. Run logs include
`directivesChanged` and `directiveFired` events. They omit repeated
rejections of unavailable actions to keep idle logs small.

## Durable progress

The driver in `src/app.ts` loads Meta-progression before creating the simulation.
Only the simulation grants rewards and validates purchases. The driver writes
after a batch changes Essence, including the final clear and bonus together.
Reload starts a fresh Run. No offline credit or interrupted combat is restored.

`src/progress.ts` uses injected Storage methods. Browser localStorage key
`songbird:progress` holds an envelope like

```json
{"version":7,"revision":21,"meta":{"directives":[],"clears":20,"essence":20,"maxHealth":1,"range":0,"highestTier":2,"maxSpeed":3,"collection":[]}}
```

Version 7 adds an ordered list of Directives. Older saves get an empty list.
Version 6 adds `clears`. Versions 1–5 receive credit for 19 clears so
returning players retain all previously available systems. Tier selection
continues to depend on the highest unlocked Tier.
The two stats count purchases. Version 2 saves start at Tier 1.
Winning unlocks the next Tier in the final reward write. Replaying a lower
Tier never reduces the highest unlock. Once Tier 2 is available, reload
offers a choice before starting combat. New Run records include `tier`.
Version 1 is an Essence-only migration fixture.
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
