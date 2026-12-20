# Songbird in the Shadows

Use Node 24. Run `npm ci` and `npm run dev`, then open the Vite URL at
`/games/songbird-in-the-shadows/`. The Tower fires automatically. Pause or
change speed with the footer controls once speed appears. A fresh save
reveals the Shop after one Wave and speed after two. See [Unfolding](RUNS.md#unfolding)
for later milestones. After 21 lifetime Wave clears, open **Directives**
in the footer to automate Abilities, held items and targeting. Start a new Run after victory or defeat.

Run `npm run typecheck`, `npm run lint`, and `npm test`. Install Chromium with
`npx playwright install chromium` or set `CHROMIUM` to an installed executable.
`npm run e2e` builds and tests production and paused test versions separately.
Only the latter exposes `window.songbird` with snapshot(), advance(ticks)
and drainEvents(). It starts at tick zero with seed 6 (a loss followed by a win without purchases).

Select GitHub Actions as the Pages source. After checks pass on a push to
main, the workflow publishes the production build at
https://gradyf.github.io/games/songbird-in-the-shadows/.

Each cleared Wave banks 1 Essence. Higher Tiers pay extra as you progress.
Victory adds 10, bringing the total to 30 plus one per Tier above 1.
Spend surplus Gold on Boss damage before the final Wave. Buy permanent max health
or range after a Run, and buy Cards for your Collection. Every 5 Waves a Draft
offers three Cards from the Collection, and the one you keep lasts the Run:
Effects change how the Tower fights and Abilities (Bomb, Freeze, Heal) act on
a cooldown, both offered once per Run; Boosts raise a Shop stat by more than a
purchase. Click a ready Ability to cast it, or tick Auto to let it fire on its
own. Use **Export Run logs** in the header to download recent
history for analysis. [Progress and Run history](RUNS.md) covers save recovery,
the export schema, example queries and the issue #9 handoff.
