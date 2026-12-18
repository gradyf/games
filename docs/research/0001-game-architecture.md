# 0001: Architecture for Songbird in the Shadows (Phaser, separate simulation)

Research for issue gradyf/games#2. Researched 2026-12-18. **ADR 0001 is authoritative where it differs from this document.** Codex's review on PR #25 corrected several points; they are marked *(Corrected)* below. Primary sources were read from their GitHub repos at the commits listed under [Sources](#sources). Domain terms follow `CONTEXT.md`.

## Summary

1. **Phaser 4, pinned to an exact version (`4.3.0`), WebGL renderer.** Phaser 4.0.0 shipped on 10 April 2026, and 4.3.0 (10 December 2026) is npm `latest`. Phaser 3 has had no release since 3.90.0 (May 2025). The official Vite + TS template already targets Phaser 4.
2. **The simulation is a pure TS module (`src/sim/`) with no Phaser, DOM or wall-clock access.** A typecheck config with no DOM lib and a lint rule enforce this. Phaser is only a view plus input layer, in `src/game/`.
3. **A thin app-layer driver (`src/app/`), not Phaser and not the sim, owns the fixed-timestep accumulator.** Each frame it feeds `game.loop.rawDelta × speed` in and calls `sim.advance(n)` with a per-frame tick cap. Phaser's own `delta` is smoothed and must not drive the sim.
4. **Sim interface:** `createSim({ meta, seed })`, `submit(command)`, `advance(ticks)`, `snapshot()` (read-only view), `drainEvents()` (ordered, sequence-numbered). Commands and events are plain serialisable discriminated unions. Directives produce the same commands the UI does.
5. **Rendering reads the snapshot every frame and interpolates** between each entity's previous and current position with `alpha = accumulator / tickMs`. Sprites are keyed by entity id and reconciled against the snapshot. Events drive one-shot effects only (hit flashes, damage numbers, sounds, Chronicle entries).
6. **Determinism:** integer-millisecond fixed tick (proposed 50 ms). One seeded **sfc32** generator per domain stream (combat, waves, drafts, adaptation), all derived from the Run seed. No `Math.random`, `Date`, or `performance` in the sim. Transcendental `Math` functions go through one `simMath` module.
7. **No ECS library.** Use plain typed records in arrays with stable numeric ids. A few hundred entities is far below where bitECS-style storage pays off.
8. **Tests:** Vitest in the default `node` environment against the sim interface, including golden event-stream hashes and save/load round-trip equivalence. Playwright runs against `vite preview` of a `--mode e2e` build that installs `window.__songbird` (tree-shaken from production). E2E tests pause the sim driver and advance ticks through the hook. They do not pause or step Phaser.
9. **Persistence:** a `StorageAdapter` interface (memory/localStorage) plus a versioned envelope `{ format, version, savedAt, data }`, sequential forward migrations, validation after migrating, and a last-good backup key. Keys are namespaced `songbird:`, because every one of the user's `*.github.io` Pages sites shares one origin and one ~5 MiB localStorage budget.
10. **Deploy:** one root workflow tests every game, then builds each one with `base: '/games/<game>/'` into a combined `_site/`, then publishes with `upload-pages-artifact@v5` and `deploy-pages@v5`. Pages source is set to "GitHub Actions".

---

## 1. Separation pattern

### Findings

- **Phaser cannot be imported in plain Node.** In a spike with `phaser@4.3.0` on Node 22, `import('phaser/dist/phaser.esm.js')` throws `ReferenceError: window is not defined`. Under jsdom 31.3.0 it throws instead because `HTMLCanvasElement.getContext()` is not implemented without the native canvas package. Phaser runs canvas feature detection when the module loads ([`src/device/CanvasFeatures.js#L75`][phaser-canvasfeatures]). Any sim that imports Phaser (even only `Phaser.Math`) inherits this.
- **`HEADLESS` is not a pure simulation mode.** It still creates a canvas through `CanvasPool` and then skips only the renderer ([`CreateRenderer.js#L48-L108`][phaser-createrenderer]). It is driven by the same rAF/`setTimeout` `TimeStep`, running `headlessStep` with real time ([`Game.js#L649`][phaser-game-headless]). So it needs a DOM, a 2D canvas implementation and real time. It cannot run "advance 100 000 ticks now" without hacking the loop.
- **Phaser's frame delta is smoothed and capped.** `TimeStep.step` averages deltas over a history window and replaces spikes after tab switches ([`TimeStep.js#L594-L672`][phaser-timestep-smooth], [`#L746-L779`][phaser-timestep-step]). The unsmoothed value is exposed as `loop.rawDelta` ([`#L420-L431`][phaser-timestep-raw]). When the tab is hidden, Phaser pauses its loop ([`Game.js#L697`][phaser-game-hidden]), and browsers stop rAF in background tabs ([MDN Page Visibility][mdn-visibility]).
- The official template puts all game logic in Phaser `Scene` classes ([template `src/game/main.ts`][tpl-main]). That is fine for a jam game, but it fails our headless, faster-than-real-time and test-seam constraints.

### Recommendation

Three layers, with dependencies pointing inward only:

```
src/sim/   pure TS: state, rules, RNG, commands, events, save (de)serialisation. No imports from app/ or game/.
src/app/   bootstrap, FixedStepDriver, StorageAdapter impls, e2e hook, offline catch-up.
src/game/  Phaser scenes: render snapshot, map input -> commands. Imports sim types only.
```

**Sim interface** (the main test seam):

```ts
interface Sim {
  submit(cmd: Command): void;           // queued, applied at the start of the next tick
  advance(ticks: number): void;         // runs N fixed ticks synchronously
  snapshot(): DeepReadonly<SimState>;   // live read-only view; copy only at seams (tests, hook)
  drainEvents(): readonly SimEvent[];   // ordered; each has { seq, tick, type, ... }
  serialize(): SaveData;                // full state incl. RNG state, for mid-Run saves
}
createSim(opts: { meta: MetaProgression; seed: number } | { restore: SaveData }): Sim;
```

- **Commands** are a discriminated union of plain data (`{ type: 'buyShop', item: 'damage' }`). The sim validates them and emits `commandRejected` for invalid ones. Directives are evaluated inside the sim each tick and emit the same commands, so automation and the player share one path. That also makes "same seed + same commands ⇒ same events" testable.
- **Render loop** (`Scene.update`): `driver.frame(this.game.loop.rawDelta)` → `snapshot()` → reconcile a `Map<entityId, Sprite>` (create, update, return to pool) → set `pos = lerp(prev, curr, driver.alpha)` → `drainEvents()` for effects. Entities carry `prevX/prevY`, set at the start of each tick (equal to current on spawn), so interpolation needs no history buffer ([Nystrom, *Game Loop*, "Stuck in the middle"][nystrom]).
- **Background and offline:** *(Superseded: ADR 0001 keeps catch-up within the open page only and grants no time across reloads, because offline progress is out of scope in #5.)* On `visible`, or on load with a saved timestamp, compute the elapsed wall-clock time and catch up in bounded chunks with `advance`. The chunks are scheduled so the UI stays responsive. The catch-up cap is a design decision (see Open questions).
- A Web Worker for the sim is possible later because the sim is pure. It is not needed now: a few hundred entities at 20-80 ticks/s fits on the main thread.

### Rejected

- **Logic in Phaser scenes:** no headless or fast-forward path, and tests would need a browser.
- **Phaser `HEADLESS` + jsdom as the sim host:** needs a DOM and a canvas shim, runs in real time, and couples rules to the engine version. The spike above shows plain import already fails.
- **Event-only rendering (no snapshot):** one missed event leaves a stale sprite forever. Reconciling against the snapshot repairs itself. Events stay for one-shot effects.

## 2. Simulation structure

### Fixed timestep

The canonical pattern is Glenn Fiedler's "Fix Your Timestep!" (gafferongames.com; the host was blocked here, so it is cited through Nystrom). Nystrom's *Game Programming Patterns* "Game Loop" chapter gives the accumulator ("Play catch up") and render interpolation by `lag / MS_PER_UPDATE` ("Stuck in the middle"), and names Fiedler's article as the classic reference ([`game-loop.markdown#L373-L470`, `#L667`][nystrom]).

Driver (app layer):

```ts
frame(rawDeltaMs) {
  if (this.paused) return;                                    // paused: the clock is frozen
  this.remainderMs += rawDeltaMs * this.speed;                 // speed ∈ {1,2,3,4}
  const whole = Math.floor(this.remainderMs / TICK_MS);
  this.pendingTicks += whole;                                  // owed ticks, never dropped silently
  this.remainderMs -= whole * TICK_MS;                         // fractional part, always < TICK_MS
  const r = this.sim.advance(Math.min(this.pendingTicks, MAX_TICKS_PER_BATCH));
  this.pendingTicks -= r.ticksRun;
  if (r.stoppedFor === 'awaitingInput') { this.pendingTicks = 0; this.remainderMs = 0; } // discard time spent waiting
  this.alpha = this.remainderMs / TICK_MS;                     // always in [0, 1)
}
```

*(Corrected: the original sample subtracted capped ticks but never clamped, so alpha could exceed 1, and it kept accumulating while paused. Whole pending ticks are now kept apart from the fractional remainder, and `advance` reports how many ticks it ran and why it stopped. See ADR 0001, "Time and the driver".)*

Speed only changes how many ticks run per frame. The tick length is a sim constant. **Proposed `TICK_MS = 50` (20 Hz):** it is an integer number of milliseconds, durations and cooldowns can be stored as integer tick counts, and 4x speed is 80 ticks/s. Fast projectiles need swept hit tests so they do not tunnel; homing alone does not prevent it *(corrected)*. Write tuning data in per-second units and convert at load, so that changing `TICK_MS` later does not change game balance. Rates that don't divide evenly into 20 ticks per second carry a fractional remainder between ticks *(corrected)*.

### Determinism (same machine, same build)

- JS `Number` arithmetic is IEEE 754 binary64 ([ECMA-262 Number type][ecma-number]). `+ - * /` and `Math.sqrt` are exactly specified, and the same engine on the same machine gives the same results. The spec leaves `sin`, `cos`, `atan2`, `exp`, `pow`, `log` and the rest "implementation-approximated" ([ECMA-262 §21.3.2 note][ecma-math]), so **cross-browser** replays can diverge. Same-machine replay is safe. To keep the cross-machine option open (world simulation, shared seeds), route those calls through one `simMath` module that can later be swapped for portable implementations or a lookup table.
- `Math.random` uses an implementation-defined algorithm and cannot be seeded ([ECMA-262 Math.random][ecma-random]). It is banned in `src/sim`. So are `Date`, `performance` and `setTimeout`. The sim's only clock is its tick counter.
- Iterate arrays in id order. Never sort with a comparator that can return 0 for distinct entities unless ties break by id. Never let sim outcomes depend on object identity or hash order.

### PRNG

**sfc32.** PractRand's author lists sfc32 as "best speed" among the generators recommended for 32-bit use, with no known drawbacks for the 32/64-bit variants ([PractRand RNG_engines.txt][practrand]). It uses only 32-bit add, xor, shift and rotate, which map exactly onto JS `|0` and `>>>` operations. Its state is 4×uint32, which goes straight into a save. Hand-write it (~15 lines) and seed it with a splitmix32 hash of `(runSeed, streamId)`. Use **one stream per domain** (combat, waves, drafts, adaptation, champions), so adding a random roll to combat does not reshuffle Drafts.

- *mulberry32*: a single 32-bit state gives only a 2^32 period, which is weak for long idle sessions and for world simulation. (Primary source: Tommy Ettinger's gist; the host was blocked, so this is unverified here.)
- *xoshiro/xoroshiro128+*: good quality but built on 64-bit operations, which are awkward in JS. `pure-rand@8.4.2` implements xoroshiro128+ with a pure/immutable API and recommends it ([pure-rand README][purerand]). It is a reasonable dependency if we want ready-made distributions. Rejected only to stay dependency-free and keep the state shape trivial.

### ECS or plain objects

bitECS (0.4.0) is a data-oriented ECS with typed-array storage and serialisation ([README][bitecs]). miniplex (2.0.0) uses plain objects as entities and indexes queries, but entities must change components through the world API or the queries go stale ([README][miniplex]). Neither earns its place at a few hundred entities. A brute-force nearest-target scan is about 300 checks per tick, and projectile against enemy checks are about 90k per tick at worst, which still needs no spatial structure. Add a uniform grid if profiling says so.

**Recommendation:** `state.enemies: Enemy[]` and `state.projectiles: Projectile[]` of plain typed records, a monotonically increasing `nextId`, stable compaction on removal (keeping ascending id order, which targeting, random draws and collisions depend on; swap-remove would break that) *(corrected)*, and Traits as data (`traits: TraitId[]` plus a rules table) rather than as component types. Revisit this if the living-war simulation reaches thousands of simulated units.

## 3. Testing

### Vitest (sim)

- Vitest 5.1.2 requires Vite ≥ 6.4 and Node ≥ 22.12 ([guide][vitest-guide]). Its default `environment` is `'node'` ([config][vitest-env]), which is exactly what a pure sim needs. If a sim test passes there, that also shows the sim has no DOM dependency.
- Enforce purity at compile time: `tsconfig.sim.json` with `"lib": ["ES2023"]` and `"types": []`, so any reference to `window` or `document` fails `tsc` ([TS `lib`][ts-lib]). Add ESLint `no-restricted-imports: ['phaser']` and `no-restricted-globals/properties` for `Math.random`, `Date` and `performance` within `src/sim/**`.
- Core test kinds:
  - behaviour tests through `submit`, `advance` and `snapshot`;
  - **golden determinism:** seed plus a scripted command list for N ticks, then hash `drainEvents()`. Run it twice and check it against a committed hash;
  - **save round-trip:** run, `serialize()`, restore, continue. The result must equal the uninterrupted run;
  - **migration fixtures:** a committed save file for each past version.

### Playwright (e2e)

- Serve the **built** page: `webServer: { command: 'npm run build:e2e && npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173/games/songbird/', reuseExistingServer: !process.env.CI }` ([Playwright web server][pw-webserver]). `vite preview` serves `dist` for local checks ([Vite static deploy][vite-static-preview]).
- **Test hook gated by mode:** Vite statically replaces `import.meta.env.*` at build time, so dead branches are tree-shaken, and `vite build --mode <name>` sets `MODE` ([Vite env and modes][vite-env]). `if (import.meta.env.MODE === 'e2e') installHook(window, driver, sim)` exposes `__songbird = { snapshot(), events(), submit(cmd), pause(), resume(), advance(ticks), setSpeed() }`. Tests call it through `page.evaluate` ([Playwright evaluating][pw-evaluating]).
- **Pause the sim driver, not Phaser.** Phaser keeps rendering, so the page stays live and screenshots still work. Only the hook advances ticks, which makes e2e tests deterministic and lets them skip minutes of game time instantly. Assert on the snapshot, not on pixels.
- Drive real input where it matters, such as clicking a Shop button. Prefer DOM-overlay UI for menus, the Shop and the Directive editor, so Playwright can use role and label locators instead of canvas coordinates.
- **Playwright Clock** can override `Date`, `performance`, timers and `requestAnimationFrame`, with `install`, `pauseAt`, `fastForward` and `runFor` ([Playwright clock][pw-clock]). Use it only for wall-clock features (offline catch-up after "8 hours away"), not for routine fast-forward.
- Cost of a mode-gated hook: e2e tests run against a build that differs from production by the hook alone. Add one smoke test against the production build (page loads, canvas present, no console errors).

## 4. Persistence

### Findings

- `localStorage` is per **origin**, and string-only (UTF-16) ([MDN localStorage][mdn-localstorage]). Quotas apply to the whole origin even when it hosts several sites such as `/site1/` and `/site2/`. Browsers allow about **5 MiB** of localStorage per origin ([MDN quotas][mdn-quotas]). `https://<user>.github.io` is shared by every Pages site of that user, so this budget and the key space are shared with every other game in this repo and with the user's other repos.
- Failure modes:
  - accessing `localStorage` throws `SecurityError` if storage is blocked by policy, for example cookies disabled ([MDN localStorage][mdn-localstorage]);
  - `setItem` throws `QuotaExceededError` ([MDN setItem][mdn-setitem]);
  - private-browsing data is cleared when the last private tab closes;
  - Safari proactively deletes script-written data for an origin with no user interaction in 7 days of browser use ([MDN quotas, Proactive eviction][mdn-quotas-evict]). That matters for an idle game whose players step away.
  - `navigator.storage.persist()` opts out of eviction under storage pressure ([MDN quotas][mdn-quotas]). Whether it protects against Safari's proactive eviction is not stated.

### Recommendation

- `interface StorageAdapter { load(key): string | null; save(key, value): void; remove(key): void }` with `MemoryStorage` and `LocalStorageAdapter`. The localStorage adapter catches both exceptions and reports a `persistenceUnavailable` status to the UI rather than crashing. Keys: `songbird:save`, `songbird:save.bak`.
- Envelope: `{ format: 'songbird', version: 3, savedAt: <epoch ms>, data }`. On load: parse JSON, check `format`, then apply `migrations[v]` (v → v+1) in sequence. Once a migration ships, never edit it. Then validate against the current schema with a hand-written `parseSaveV<n>()` type guard. Swap in a schema library later if the save grows. Migrations live in the sim, which owns the data shape. The app layer only moves strings around.
- If the save's `version` is newer than the code supports, refuse to load and **do not overwrite** (a stale tab can be open alongside a new deploy). If the save is invalid or corrupt, fall back to `.bak`, which is the last save that loaded and validated, and tell the player.
- *(Corrected: the first slices save only Meta-progression, per #5. Every persistent change is saved, including Directive edits, not only Essence changes. Writes check the stored revision first so a stale tab can't overwrite a newer save. Full-state `serialize()` exists for tests and future mid-Run saves.)* Save Meta-progression at every Essence change. Save mid-Run state as `sim.serialize()` (full state including RNG stream states), not as seed plus command log: replaying grows with Run length and breaks whenever rules change. Keep the command log for debugging and golden tests only.
- Offer export/import of the save as a string, as a backup against eviction. Call `navigator.storage.persist()` opportunistically.

## 5. Project setup and deploy

### Findings

- Official template: [`phaserjs/template-vite-ts`][tpl] (v1.4.0, "updated for Phaser 4", `phaser: 4.0.0`). Its pinned `vite: ^6.3.1` is below what Vitest 5.1 needs. Its default `dev`/`build` scripts run `log.js`, which sends a GET to `gryzor.co` ([`log.js`][tpl-log]). Use it as a reference, not as a fork: take the scene layout and drop `log.js`. *(Corrected: don't copy its object-form `manualChunks`; Vite 8 rejects it. Start with default chunking, and use Rolldown's chunk groups if splitting is needed later.)*
- Phaser 4 deprecates the Canvas renderer ([4.0.0 changelog][phaser-v4-changelog]). Minor versions carry behaviour changes (4.3.0 lists "Breaking Changes" [here][phaser-430]), so pin an exact version. Phaser ships agent "skills" for v4 in `node_modules/phaser/skills/`, because models tend to write v3 code ([README][phaser-readme]). Point agents at `phaser4-core`.
- Current versions (npm registry, 2026-12-18): phaser 4.3.0, vite 8.4.4, vitest 5.1.2, @playwright/test 1.66.1, typescript 7.1.2.
- Vite `base`: for `https://<user>.github.io/<repo>/`, use `'/<repo>/'` ([Vite GitHub Pages][vite-ghpages]). Asset URLs are rewritten for `base`. URLs built at runtime must use `import.meta.env.BASE_URL` ([Vite build, Public Base Path][vite-base]). For Phaser, that means `this.load.setBaseURL(import.meta.env.BASE_URL)` for `public/` assets. `'./'` (relative base) is the alternative ([same][vite-base]).
- Pages deploy: set Settings → Pages → Source to "GitHub Actions". Vite's maintained sample workflow uses `checkout@v7.0.1`, `setup-node@v7.2.0`, `configure-pages@v6.0.0`, `upload-pages-artifact@v5.0.0` and `deploy-pages@v5.0.1`, pinned by SHA, with `permissions: { contents: read, pages: write, id-token: write }`, `concurrency: pages`, and environment `github-pages` ([sample][vite-ghpages-yaml]). GitHub's docs require `pages: write` and `id-token: write`, and `needs:` on the build job when build and deploy are split ([GitHub Docs][gh-custom-workflows]). Those docs still show `@v4`; both actions' latest tags are `v5.0.1` ([deploy-pages][deploy-pages], [upload-pages-artifact][upload-pages-artifact]).
- A Pages site has **one** artifact. To publish several games under `/games/`, one workflow must assemble them all into a single directory.
- Playwright on GitHub Actions: `npx playwright install --with-deps`, then `npx playwright test`, and upload the report `if: !cancelled()` ([Playwright CI][pw-ci]).

### Recommendation

```
songbird/                      # self-contained npm package
  package.json  package-lock.json
  vite.config.ts               # base: process.env.BASE_PATH ?? '/games/songbird/'
  tsconfig.json  tsconfig.sim.json  vitest.config.ts  playwright.config.ts
  src/sim/  src/app/  src/game/  public/assets/  e2e/
.github/workflows/pages.yml    # repo root
site/index.html                # landing page listing games
```

`pages.yml`: runs on every `push` and `pull_request`, plus `workflow_dispatch` *(corrected: checks run on every push and PR, as #6 requires; only deployment is limited to `main`)*.

- **`test`** job, per game, with `working-directory: songbird` and `cache-dependency-path: songbird/package-lock.json`: `npm ci`, lint, typecheck of the whole app and of `tsconfig.sim.json`, `vitest run`, `npx playwright install --with-deps chromium`, `npx playwright test`, and a smoke test against the production build that asserts the test hook is absent.
- **`build`** job, `needs: test`, on `main` only: build each game into `_site/<game>/`, copy `site/` to `_site/`, then run `upload-pages-artifact@v5` with `path: _site`.
- **`deploy`** job, `needs: build`, with `environment: github-pages`, `pages: write` and `id-token: write`: run `deploy-pages@v5`.

Pin actions by SHA as Vite's sample does.

---

## Decisions for the ADR

1. **Engine:** Phaser 4 (exact pin, currently 4.3.0), WebGL renderer. Phaser is confined to `src/game/`, and only for rendering and input.
2. **Sim boundary:** `src/sim/` is pure TypeScript with no imports from Phaser, the DOM, `src/app` or `src/game`. It is enforced by a no-DOM `tsconfig.sim.json`, lint rules, and Vitest's node environment.
3. **Sim interface:** `createSim({meta, seed} | {restore})`, `submit(Command)`, `advance(ticks)`, `snapshot()`, `drainEvents()`, `serialize()`. Commands and events are serialisable discriminated unions. Directives issue commands through the same path as the UI.
4. **Time:** fixed `TICK_MS` (proposed 50 ms) owned by the sim. An app-layer driver runs an accumulator over `loop.rawDelta`. Game speed multiplies elapsed time into ticks per frame. Tick length never changes at runtime. Tuning data is written per second.
5. **Determinism:** sfc32 PRNG, one stream per domain derived from the Run seed. No ambient randomness or clocks in the sim. Transcendental math goes through `simMath`. Guaranteed: same build + same machine + same seed + same commands ⇒ identical event stream.
6. **State model:** plain typed records in arrays with stable numeric ids. No ECS library.
7. **Rendering contract:** each frame the view reconciles sprites against `snapshot()` and interpolates `prev → curr` by `alpha`. `drainEvents()` drives transient effects only.
8. **Persistence:** injected `StorageAdapter`. Namespaced keys (`songbird:*`). Versioned envelope, sequential forward migrations, validation after migrating, last-good backup. Refuse to load or overwrite newer-version saves. Mid-Run saves serialise full sim state, including RNG state.
9. **Testing:** Vitest against the sim interface, including golden event hashes and save round-trips. Playwright against `vite preview` of a `--mode e2e` build with a mode-gated `window.__songbird` hook. E2E tests pause the sim driver (not Phaser) and advance ticks through the hook. One smoke test runs against the production build.
10. **Repo and deploy:** each game is a self-contained package in its own folder. One root Pages workflow tests every game, then builds it with `base: '/games/<game>/'`, assembles a single `_site/`, and deploys with `upload-pages-artifact` and `deploy-pages`.

## Open questions / risks

- *(Resolved in ADR 0001: a hidden but open tab catches up; a closed tab or reload earns nothing.)*
- **Shared origin:** any other `<user>.github.io` site can read and clobber these keys and spend the 5 MiB budget. Adding a custom domain later changes the origin and orphans existing saves, so a migration path (export/import) is needed before that.
- **Safari 7-day eviction** for idle players who return after a break. It is unclear whether `persist()` helps; export/import is the mitigation.
- **Cross-machine determinism** (world simulation, shared seeds, Champions simulated elsewhere) would need portable `simMath` or fixed-point arithmetic. Deferred, but `simMath` keeps the option open.
- **Snapshot as a live read-only view** saves allocations but can be mutated through `as` casts. Tests and the hook should deep-copy.
- **Headless sim throughput** is unmeasured. Add a benchmark early: one hour of game time with ~300 Enemies, in a Vitest bench.
- **WebGL in headless Chromium on CI** (software GL) is unverified. If it fails, run e2e with `--headed` under xvfb or allow Canvas for the e2e build.
- **Phaser 4 minor releases change behaviour.** Upgrade deliberately, and read the changelog first.
- **TypeScript 7.x** with Vite 8 and Vitest 5 is assumed compatible but was not verified.
- Mode-gated hook means e2e tests do not exercise the exact production bundle (mitigated by the smoke test).

## Sources

Read 2026-12-18. Repo commits are pinned in the URLs.

- `phaser-readme`: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/README.md (Phaser 4.3.0)
- `phaser-canvasfeatures`: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/device/CanvasFeatures.js#L75
- `phaser-createrenderer`: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/CreateRenderer.js#L48-L108
- `phaser-game-headless`: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/Game.js#L649
- `phaser-game-hidden`: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/Game.js#L697
- `phaser-timestep-raw`: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/TimeStep.js#L420-L431
- `phaser-timestep-smooth`: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/TimeStep.js#L594-L672
- `phaser-timestep-step`: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/TimeStep.js#L746-L779
- `phaser-v4-changelog`: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/changelog/v4/4.0/CHANGELOG-v4.0.0.md#L90-L94 (4.0.0, 10 Apr 2026)
- `phaser-430`: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/changelog/v4/4.3/CHANGELOG-v4.3.0.md
- Phaser 3.90.0 (last v3, 23 May 2025): https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/changelog/v3/3.90/CHANGELOG-v3.90.md; release dates from `npm view phaser time`.
- `tpl`: https://github.com/phaserjs/template-vite-ts/tree/d1d7d58acfcf47f97642bcb8b4967071b85f8db9 (v1.4.0)
- `tpl-main`: https://github.com/phaserjs/template-vite-ts/blob/d1d7d58acfcf47f97642bcb8b4967071b85f8db9/src/game/main.ts
- `tpl-log`: https://github.com/phaserjs/template-vite-ts/blob/d1d7d58acfcf47f97642bcb8b4967071b85f8db9/log.js
- `tpl-viteprod`: https://github.com/phaserjs/template-vite-ts/blob/d1d7d58acfcf47f97642bcb8b4967071b85f8db9/vite/config.prod.mjs
- `nystrom`: https://github.com/munificent/game-programming-patterns/blob/898b1f2e1818c80d7eed5eba98e9903ec13b7771/book/game-loop.markdown#L373-L470 (and L667 for the Fiedler reference)
- Glenn Fiedler, "Fix Your Timestep!": https://gafferongames.com/post/fix_your_timestep/ (not fetched; host blocked)
- `ecma-number`: https://github.com/tc39/ecma262/blob/448ad87fe4ba07287d18e56065ba27408385ed35/spec.html#L1707
- `ecma-math`: https://github.com/tc39/ecma262/blob/448ad87fe4ba07287d18e56065ba27408385ed35/spec.html#L33251-L33252
- `ecma-random`: https://github.com/tc39/ecma262/blob/448ad87fe4ba07287d18e56065ba27408385ed35/spec.html#L33671-L33675
- `practrand`: https://pracrand.sourceforge.net/RNG_engines.txt (PractRand docs, fetched 2026-12-18)
- `purerand`: https://www.npmjs.com/package/pure-rand (8.4.2, README in package tarball)
- `bitecs`: https://github.com/NateTheGreatt/bitECS/blob/1585cdb4ae9a6586aef5e4d9d30d7039e22cd543/README.md (npm 0.4.0)
- `miniplex`: https://github.com/hmans/miniplex/blob/7d1ff8fd499a465225e45fbd896a746dcd18ffb0/packages/core/README.md (npm 2.0.0)
- `vitest-guide`: https://github.com/vitest-dev/vitest/blob/5859d37dcdb3b5c82798bcd02378c7eb62dfbfed/docs/guide/index.md#L55 (vitest 5.1.2)
- `vitest-env`: https://github.com/vitest-dev/vitest/blob/5859d37dcdb3b5c82798bcd02378c7eb62dfbfed/docs/config/environment.md
- `ts-lib`: https://github.com/microsoft/TypeScript-Website/blob/0f42ac73308b35e5d595f1a6d8c593e59be05054/packages/tsconfig-reference/copy/en/options/lib.md
- `pw-webserver`: https://github.com/microsoft/playwright/blob/74b29298955d1c2f1142c88e5ee5cfca945357c8/docs/src/test-webserver-js.md (@playwright/test 1.66.1)
- `pw-clock`: https://github.com/microsoft/playwright/blob/74b29298955d1c2f1142c88e5ee5cfca945357c8/docs/src/clock.md#L9-L36
- `pw-evaluating`: https://github.com/microsoft/playwright/blob/74b29298955d1c2f1142c88e5ee5cfca945357c8/docs/src/evaluating.md
- `pw-ci`: https://github.com/microsoft/playwright/blob/74b29298955d1c2f1142c88e5ee5cfca945357c8/docs/src/ci.md#L84-L115
- `vite-env`: https://github.com/vitejs/vite/blob/e89f649086e1fe3b5a8fa73185bffafdae01ed41/docs/guide/env-and-mode.md#L3-L9 (and L175-L190 for modes; vite 8.4.4)
- `vite-base`: https://github.com/vitejs/vite/blob/e89f649086e1fe3b5a8fa73185bffafdae01ed41/docs/guide/build.md#L31-L45
- `vite-static-preview`: https://github.com/vitejs/vite/blob/e89f649086e1fe3b5a8fa73185bffafdae01ed41/docs/guide/static-deploy.md#L56-L62
- `vite-ghpages`: https://github.com/vitejs/vite/blob/e89f649086e1fe3b5a8fa73185bffafdae01ed41/docs/guide/static-deploy.md#L76-L98
- `vite-ghpages-yaml`: https://github.com/vitejs/vite/blob/e89f649086e1fe3b5a8fa73185bffafdae01ed41/docs/guide/static-deploy-github-pages.yaml
- `gh-custom-workflows`: https://github.com/github/docs/blob/39be701b04a1ad5054fcecf0a2e81b229f135997/content/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages.md#L46-L66
- `deploy-pages`: https://github.com/actions/deploy-pages/tree/v5.0.1
- `upload-pages-artifact`: https://github.com/actions/upload-pages-artifact/tree/v5.0.1
- `mdn-localstorage`: https://github.com/mdn/content/blob/aeb8b2d5bd7da28b36bb337d8fcf87ad6a0466e2/files/en-us/web/api/window/localstorage/index.md
- `mdn-setitem`: https://github.com/mdn/content/blob/aeb8b2d5bd7da28b36bb337d8fcf87ad6a0466e2/files/en-us/web/api/storage/setitem/index.md#L33-L36
- `mdn-quotas`: https://github.com/mdn/content/blob/aeb8b2d5bd7da28b36bb337d8fcf87ad6a0466e2/files/en-us/web/api/storage_api/storage_quotas_and_eviction_criteria/index.md#L17-L72
- `mdn-quotas-evict`: https://github.com/mdn/content/blob/aeb8b2d5bd7da28b36bb337d8fcf87ad6a0466e2/files/en-us/web/api/storage_api/storage_quotas_and_eviction_criteria/index.md#L174-L176
- `mdn-visibility`: https://github.com/mdn/content/blob/aeb8b2d5bd7da28b36bb337d8fcf87ad6a0466e2/files/en-us/web/api/page_visibility_api/index.md#L33-L40
- Spike (not committed): Node 22.23, phaser 4.3.0, jsdom 31.3.0. Plain import failed with `window is not defined`; under jsdom it failed in `getContext()` without the native canvas package.

[phaser-readme]: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/README.md
[phaser-canvasfeatures]: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/device/CanvasFeatures.js#L75
[phaser-createrenderer]: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/CreateRenderer.js#L48-L108
[phaser-game-headless]: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/Game.js#L649
[phaser-game-hidden]: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/Game.js#L697
[phaser-timestep-raw]: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/TimeStep.js#L420-L431
[phaser-timestep-smooth]: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/TimeStep.js#L594-L672
[phaser-timestep-step]: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/src/core/TimeStep.js#L746-L779
[phaser-v4-changelog]: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/changelog/v4/4.0/CHANGELOG-v4.0.0.md#L90-L94
[phaser-430]: https://github.com/phaserjs/phaser/blob/f23171b8caf432b53c2600fe4bfdb40a608ea08e/changelog/v4/4.3/CHANGELOG-v4.3.0.md
[tpl]: https://github.com/phaserjs/template-vite-ts/tree/d1d7d58acfcf47f97642bcb8b4967071b85f8db9
[tpl-main]: https://github.com/phaserjs/template-vite-ts/blob/d1d7d58acfcf47f97642bcb8b4967071b85f8db9/src/game/main.ts
[tpl-log]: https://github.com/phaserjs/template-vite-ts/blob/d1d7d58acfcf47f97642bcb8b4967071b85f8db9/log.js
[tpl-viteprod]: https://github.com/phaserjs/template-vite-ts/blob/d1d7d58acfcf47f97642bcb8b4967071b85f8db9/vite/config.prod.mjs
[nystrom]: https://github.com/munificent/game-programming-patterns/blob/898b1f2e1818c80d7eed5eba98e9903ec13b7771/book/game-loop.markdown#L373-L470
[ecma-number]: https://github.com/tc39/ecma262/blob/448ad87fe4ba07287d18e56065ba27408385ed35/spec.html#L1707
[ecma-math]: https://github.com/tc39/ecma262/blob/448ad87fe4ba07287d18e56065ba27408385ed35/spec.html#L33251-L33252
[ecma-random]: https://github.com/tc39/ecma262/blob/448ad87fe4ba07287d18e56065ba27408385ed35/spec.html#L33671-L33675
[practrand]: https://pracrand.sourceforge.net/RNG_engines.txt
[purerand]: https://www.npmjs.com/package/pure-rand
[bitecs]: https://github.com/NateTheGreatt/bitECS/blob/1585cdb4ae9a6586aef5e4d9d30d7039e22cd543/README.md
[miniplex]: https://github.com/hmans/miniplex/blob/7d1ff8fd499a465225e45fbd896a746dcd18ffb0/packages/core/README.md
[vitest-guide]: https://github.com/vitest-dev/vitest/blob/5859d37dcdb3b5c82798bcd02378c7eb62dfbfed/docs/guide/index.md#L55
[vitest-env]: https://github.com/vitest-dev/vitest/blob/5859d37dcdb3b5c82798bcd02378c7eb62dfbfed/docs/config/environment.md
[ts-lib]: https://github.com/microsoft/TypeScript-Website/blob/0f42ac73308b35e5d595f1a6d8c593e59be05054/packages/tsconfig-reference/copy/en/options/lib.md
[pw-webserver]: https://github.com/microsoft/playwright/blob/74b29298955d1c2f1142c88e5ee5cfca945357c8/docs/src/test-webserver-js.md
[pw-clock]: https://github.com/microsoft/playwright/blob/74b29298955d1c2f1142c88e5ee5cfca945357c8/docs/src/clock.md#L9-L36
[pw-evaluating]: https://github.com/microsoft/playwright/blob/74b29298955d1c2f1142c88e5ee5cfca945357c8/docs/src/evaluating.md
[pw-ci]: https://github.com/microsoft/playwright/blob/74b29298955d1c2f1142c88e5ee5cfca945357c8/docs/src/ci.md#L84-L115
[vite-env]: https://github.com/vitejs/vite/blob/e89f649086e1fe3b5a8fa73185bffafdae01ed41/docs/guide/env-and-mode.md#L3-L9
[vite-base]: https://github.com/vitejs/vite/blob/e89f649086e1fe3b5a8fa73185bffafdae01ed41/docs/guide/build.md#L31-L45
[vite-static-preview]: https://github.com/vitejs/vite/blob/e89f649086e1fe3b5a8fa73185bffafdae01ed41/docs/guide/static-deploy.md#L56-L62
[vite-ghpages]: https://github.com/vitejs/vite/blob/e89f649086e1fe3b5a8fa73185bffafdae01ed41/docs/guide/static-deploy.md#L76-L98
[vite-ghpages-yaml]: https://github.com/vitejs/vite/blob/e89f649086e1fe3b5a8fa73185bffafdae01ed41/docs/guide/static-deploy-github-pages.yaml
[gh-custom-workflows]: https://github.com/github/docs/blob/39be701b04a1ad5054fcecf0a2e81b229f135997/content/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages.md#L46-L66
[deploy-pages]: https://github.com/actions/deploy-pages/tree/v5.0.1
[upload-pages-artifact]: https://github.com/actions/upload-pages-artifact/tree/v5.0.1
[mdn-localstorage]: https://github.com/mdn/content/blob/aeb8b2d5bd7da28b36bb337d8fcf87ad6a0466e2/files/en-us/web/api/window/localstorage/index.md
[mdn-setitem]: https://github.com/mdn/content/blob/aeb8b2d5bd7da28b36bb337d8fcf87ad6a0466e2/files/en-us/web/api/storage/setitem/index.md#L33-L36
[mdn-quotas]: https://github.com/mdn/content/blob/aeb8b2d5bd7da28b36bb337d8fcf87ad6a0466e2/files/en-us/web/api/storage_api/storage_quotas_and_eviction_criteria/index.md#L17-L72
[mdn-quotas-evict]: https://github.com/mdn/content/blob/aeb8b2d5bd7da28b36bb337d8fcf87ad6a0466e2/files/en-us/web/api/storage_api/storage_quotas_and_eviction_criteria/index.md#L174-L176
[mdn-visibility]: https://github.com/mdn/content/blob/aeb8b2d5bd7da28b36bb337d8fcf87ad6a0466e2/files/en-us/web/api/page_visibility_api/index.md#L33-L40
