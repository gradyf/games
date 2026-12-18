---
status: proposed
---

# Pure TypeScript simulation, with Phaser 4 as a render layer only

Songbird in the Shadows must run headless and much faster than real time (tests, Directives, the future living war), and every Run must be replayable. So the game simulation is a pure TypeScript module with no dependency on Phaser, the DOM or any clock. Phaser 4 only draws the simulation's state and turns input into commands. A thin app layer between them owns time, storage and the test hook. Phaser can't do this job: it can't even be imported without a browser, and its headless mode still runs in real time. The research behind this decision is in `docs/research/0001-game-architecture.md` (issue #2).

## Decisions

1. **Engine:** Phaser 4 with the WebGL renderer, pinned to an exact version (4.3.0 at the time of writing), because breaking changes have shipped in minor releases. Phaser is used only for rendering and input.
2. **Three layers, dependencies pointing inward:** simulation ← app ← game (Phaser). The simulation imports nothing from the other two, the DOM or Phaser. A no-DOM typecheck config, lint rules and Vitest's node environment enforce this.
3. **Simulation interface:** create from saved Meta-progression and a seed (or restore from a save), submit commands, advance by N ticks, read a snapshot, drain an ordered event stream, and serialise. Commands and events are plain, serialisable data. Directives produce the same commands as the UI, through the same path.
4. **Time:** a fixed tick of 50 ms, owned by the simulation, that never changes at runtime. Tuning data is written per second and converted to per-tick values. Game speed changes how many ticks run per frame, never the tick length. The app-layer driver feeds Phaser's unsmoothed frame time into an accumulator, with a cap on ticks per frame.
5. **Randomness:** a seeded sfc32 generator, with one stream per domain (combat, Waves, Drafts, Adaptation and so on), all derived from the Run seed. The simulation never uses `Math.random`, `Date` or `performance`. Trigonometric and other approximate maths go through one shared module.
6. **State:** plain typed records in arrays, with stable numeric ids. No entity-component library.
7. **Rendering:** each frame the view reconciles its sprites against the snapshot and interpolates positions between the previous and current tick. Events only trigger one-off effects such as hit flashes and Chronicle entries.
8. **Persistence:** an injected storage adapter (in-memory in tests, `localStorage` in the browser). Keys are prefixed `songbird:` because every Pages site of the same GitHub user shares one storage origin. Saves are a versioned envelope with sequential forward migrations, validation after migrating, and a last-good backup. A save from a newer version is never loaded or overwritten.
9. **Testing:** Vitest against the simulation interface, including recorded event-stream checks and save-and-reload equivalence. Playwright against a preview of a special e2e build that exposes a test hook on the page; the hook is absent from the production build. E2E tests pause the app-layer driver (not Phaser) and advance ticks through the hook. One smoke test runs against the production build.
10. **Repo and deploy:** each game is a self-contained package in its own folder. One workflow at the repo root tests every game, builds each with its own base path (`/games/<game>/`), assembles a single site and deploys it to GitHub Pages, whose source is set to "GitHub Actions".

## Replay contract (resolves #27)

- **A replay record holds:** the rules version (the build), the starting Meta-progression snapshot (including Adaptation memory per Tier, Directives, Champions and the Collection), the Run configuration (Tier, Deck, Mutators), the seed, and the log of external commands.
- **Each external command is stamped** with the tick it takes effect on and a sequence number. A command submitted between ticks takes effect at the start of the next tick. Commands for the same tick apply in sequence order.
- **Order within a tick:**
  1. external commands, in sequence order;
  2. Directives, checked top to bottom, each row at most once per evaluation, rechecking resources after each action that succeeds;
  3. Abilities set to fire on their own;
  4. the simulation systems: spawning, movement, attacks, damage, deaths, and the Run outcome.

  Actions that can't happen (no Potion left, an Ability on cooldown) are skipped and reported as rejected events.
- **Directive actions are not recorded.** They are regenerated during replay from the same state, so they can't apply twice.
- **Game speed, pause and other presentation commands are not gameplay inputs.** They are recorded separately and must not change gameplay events.
- **Equivalence:** advancing one tick at a time, in irregular batches, or at any game speed produces identical gameplay snapshots and gameplay events at equal ticks.
- **Supported replay environment:** the same build on the same browser engine and machine. Matching across browsers isn't guaranteed, because some maths functions are approximate. Keeping them in one module leaves that open as a later option.

## Hidden tabs (resolves #26; awaiting the owner's decision)

Proposed: time keeps counting while the page stays open but hidden. The app-layer driver measures elapsed time with a monotonic clock. When the page becomes visible again, it converts that time into ticks at the game speed that was active, and processes them in bounded batches that yield to the UI. It stops as soon as the simulation is waiting for player input, such as a manual Draft or the end of a Run without auto-restart, and the rest of the time is discarded. No time carries across a reload or a closed tab: offline progress stays out of scope, as #5 says. This replaces the research's suggestion of catching up on load from a saved timestamp.

The alternative is that a hidden tab pauses the Run, and the game says so to the player.

## Consequences

- Rendering can be rebuilt, or Phaser replaced, without touching game rules.
- Collision checks must account for a projectile moving a long way in one 50 ms tick. The tick length can still change until saves and replays depend on it.
- Whether WebGL runs in headless Chrome on CI, and how fast the simulation runs headless, are both unverified. #6 checks them first.
