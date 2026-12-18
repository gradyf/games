---
status: accepted
---

# Pure TypeScript simulation, with Phaser 4 as a render layer only

Songbird in the Shadows must run headless and much faster than real time (tests, Directives, the future living war), and every Run must be replayable. So the game simulation is a pure TypeScript module with no dependency on Phaser, the DOM or any clock. Phaser 4 only draws the simulation's state and turns input into commands. A thin app layer between them owns time, storage and the test hook. Phaser can't do this job: it can't even be imported without a browser, and its headless mode still runs in real time. The research is in `docs/research/0001-game-architecture.md` (issue #2). It was reviewed by Codex on PR #25, and this ADR includes that review's corrections.

## Decisions

Accepted by the owner on 2026-12-18, after Codex's review. Two more owner decisions apply: saves get an export and import feature as a mitigation for Safari deleting site data after 7 days (#38), and replays are guaranteed only in the supported environment below.

1. **Engine:** Phaser 4 with the WebGL renderer, pinned to an exact version (4.3.0 at the time of writing), because breaking changes have shipped in minor releases. Phaser is used only for rendering and input. Don't copy the official template's object-form `manualChunks`, which Vite 8 rejects. Use default chunking.
2. **Three layers, dependencies pointing inward:** simulation ← app ← game (Phaser). The simulation imports nothing from the other two, the DOM or Phaser. A no-DOM typecheck config, lint rules and Vitest's node environment enforce this. The lint rules also catch Phaser subpath imports and indirect imports through the other layers.
3. **Simulation interface:**
   - **create:** from saved Meta-progression and a seed. A restore-from-save path exists for tests and future mid-Run saves.
   - **submit:** a command.
   - **advance:** by up to N ticks. It reports how many ticks it actually ran and why it stopped: the budget was used up, the game is waiting for player input, or the Run ended.
   - **snapshot:** read the current state.
   - **drain events:** read the ordered event stream.
   - **serialise:** the full state.

   Commands and events are plain, serialisable data. Player input, Directives and replays all validate and apply commands through **one shared function**. The interface is detailed under "Time, input and replay".
4. **Time:** a fixed tick of 50 ms, owned by the simulation, that never changes at runtime. Tuning data is written per second and converted to per-tick values, carrying a fractional remainder for rates that don't divide evenly. Game speed changes how many ticks run per frame, never the tick length.
5. **Randomness:** a seeded sfc32 generator, with one stream per domain (combat, Waves, Drafts, Adaptation and so on), all derived from the Run seed. Stream ids and seed expansion are locked with golden test vectors. The simulation never uses `Math.random`, `Date` or `performance`. Trigonometric and other approximate maths go through one shared module.
6. **State:** plain typed records in arrays, with stable numeric ids. No entity-component library. Removal keeps ascending id order (stable compaction, not swap-remove), because targeting, random draws and collision resolution iterate in id order. Fast projectiles use swept hit tests so they can't pass through an Enemy within one tick.
7. **Rendering and events:** each frame the view reconciles its sprites against the snapshot and interpolates positions between the previous and current tick. Exactly one consumer in the app layer drains the event stream and fans copies out to the view (for one-off effects), the Chronicle and test observers. Rendering therefore can't consume events that tests need.
8. **Persistence:** an injected storage adapter (in-memory in tests, `localStorage` in the browser).
   - **Keys** are prefixed `songbird:`, because every Pages site of the same GitHub user shares one storage origin.
   - **Format:** saves are a versioned envelope, with sequential forward migrations, validation after migrating, and a last-good backup. A save from a newer version is never loaded or overwritten.
   - **What's saved in the first slices:** only Meta-progression, as #5 says. That includes every persistent change, such as Directive edits and Chronicle history, not only Essence changes.
   - **Stale tabs:** each write checks the stored revision first, so an old tab can't overwrite a newer save.
9. **Testing:**
   - **Vitest** runs against the simulation interface, including golden event-stream checks and save-and-reload equivalence.
   - **Playwright** runs against a preview of a special e2e build, which exposes a test hook on the page. E2E tests start with the driver paused before the first frame, then advance ticks through the hook.
   - **A smoke test** runs against the production build and checks that the test hook is absent.
10. **Repo and deploy:** each game is a self-contained package in its own folder. One workflow at the repo root runs lint, typecheck, Vitest and Playwright for every game on every push and pull request. On `main`, and only after those checks pass, it builds each game with its own base path (`/games/<game>/`), assembles a single site, and deploys it to GitHub Pages. The Pages source is set to "GitHub Actions".

## Time, input and replay (resolves #27)

**Simulation states.** The simulation is either *running* (a Wave is in progress), *waiting for input* (a manual Draft, or the end of a Run with no auto-restart), or *between Runs*. `advance` stops exactly at the tick boundary where it enters a waiting state, and reports that it stopped and why.

**Commands at boundaries.** Every external command is stamped with the boundary it applies at (the number of ticks run so far) and a sequence number.
- **While running,** commands apply at the start of the next tick, in sequence order.
- **While waiting for input,** legal choices (a Draft pick, starting or restarting a Run, purchases between Runs) resolve immediately at the current boundary, in sequence order, without advancing combat.

**Order within a tick:**
1. External commands, in sequence order.
2. Directives, checked top to bottom. Each row acts at most once per evaluation. A Directive's action is validated and applied **immediately, in this phase**, rather than queued for the next tick. Resources are rechecked after each action that succeeds.
3. Abilities set to fire on their own.
4. The simulation systems: spawning, movement, attacks, damage, deaths, and the Run outcome.

Actions that can't happen (no Potion left, an Ability on cooldown, a duplicate choice) are skipped and emitted as rejected events.

Worked examples:
- **A Potion in the same tick as lethal damage.** The Tower has 5 HP, a Potion heals 10, and 8 damage arrives this tick. A Potion accepted in phase 1 or 2 heals first, leaving 7 HP after the damage.
- **A click and a Directive competing for the last Potion.** The click applies in phase 1. The Directive then finds no Potion and is rejected, so the Potion is consumed once.

**Drafts and Run ends opened during a tick.** When a Draft opens or a Run ends during phase 4, Directives that pick in Drafts or restart Runs are evaluated at that same boundary, before the simulation declares that it's waiting for input. If one resolves it, play continues without a wait.

**Restarts and seeds.** Each Run has its own replay record.
- The restart command, whether from the player or a Directive, is the last entry in the ended Run's log.
- The next Run's seed is drawn from the save's own seeded sequence when that Run starts, and is recorded as the first field of the new Run's record.

**A replay record holds:**
- the rules version (the build);
- the starting Meta-progression snapshot, including Adaptation memory per Tier, Directives, Champions and the Collection;
- the Run configuration (Tier, Deck, Mutators);
- the seed;
- the log of stamped external commands.

Directive actions are not recorded. They are regenerated during replay from the same state, so they can't apply twice.

**Presentation is separate.** Game speed, pause and catch-up are presentation commands and events. They have their own sequence numbering, aren't gameplay inputs, and never change gameplay events.

**Supported replay environment:** the same build on the same browser engine, runtime version and machine. Matching across browsers isn't guaranteed, because some maths functions are approximate. Replay fixtures are pinned to the runtime version.

**Test plan (#6, #11, #13, #18):** replay an identical stamped log from the same starting snapshot in four ways: one tick at a time, in uneven batches, and through the driver at 1×, 2×, 3× and 4×. Compare copied gameplay snapshots and ordered gameplay events at equal boundaries. Fixtures include a manual Draft choice, a restart, and a rejected duplicate action. Presentation events are excluded from the comparison.

## The driver and hidden tabs (resolves #26)

**Decided by the owner:** time keeps counting while the page stays open but hidden. No time carries across a reload or a closed tab, so offline progress stays out of scope, as #5 says. Rejected: pausing the Run while the tab is hidden, which breaks the promise of a game you can leave running.

**One driver owns the clock.** The app-layer driver reads a monotonic clock (`performance.now()`) itself each frame, instead of using Phaser's frame delta. Phaser pauses its loop while hidden, and resets its own timer when the page comes back. The driver keeps two separate values:
- **Pending ticks:** a whole number of ticks owed. They're never dropped silently.
- **Remainder:** the fractional part, always less than one tick. Interpolation uses `alpha = remainder / tick`, which therefore always stays in [0, 1).

**Each frame:**
- The driver adds the elapsed time, multiplied by the current game speed, and converts whole ticks into pending ticks.
- It runs at most one bounded batch through `advance`, then subtracts the ticks actually run.
- The first frame only sets a baseline and earns no ticks.
- While paused, the driver is frozen and accumulates nothing.

**Waiting for input discards time.** When `advance` reports that the game is waiting for input, the driver discards the remaining pending ticks and the remainder.

**Catching up after a hidden period:**
- The hidden interval is converted at the game speed that was active when the page was hidden.
- It's worked off in bounded batches across frames, so the page stays responsive.
- While pending ticks are being caught up, gameplay input and speed changes are disabled, so a click can't land in the past. The page shows that it's catching up. Normal stepping resumes from a fresh baseline once pending ticks reach zero.
- Example: a Potion clicked right after returning can't undo a lethal tick that had already fallen due while the page was hidden.

**Browser test plan (#6, #11, #13):**
- Confirm `document.visibilityState` really became `hidden` before trusting a result. Bringing another page forward in headless Chromium doesn't always hide the first one.
- 30 seconds hidden at 2× speed, with no pending choice, gives 1,200 ticks. Its gameplay state and events match 1,200 ticks run directly.
- A manual Draft partway through stops catch-up at the Draft, and choosing doesn't release a backlog.
- Repeated hide and show cycles earn no double credit.
- The first frame earns no ticks.
- A reload earns nothing.

## Consequences

- Rendering can be rebuilt, or Phaser replaced, without touching game rules.
- The 50 ms tick can still change until saves and replays depend on it.
- Codex verified locally that Phaser 4.3.0 with Vite 8.4.4 and TypeScript 7.1.2 builds and typechecks, a minimal scene reaches a WebGL canvas in headless Chromium 156, and a Vitest 5.1.2 smoke test passes. WebGL on hosted CI and the simulation's headless speed are still unverified, and #6 checks them first.
- Follow-up checks already belong to their slices: combat ties and single outcomes (#28), saving and stale tabs (#30), conflicting actions (#33), and unattended Drafts (#34).
