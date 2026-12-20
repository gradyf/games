# Songbird in the Shadows

Use Node 24. Run `npm ci` and `npm run dev`, then open the Vite URL at
`/games/songbird-in-the-shadows/`. The Tower fires automatically. Pause or
change speed with the footer controls. Start a new Run after victory or defeat.

Run `npm run typecheck`, `npm run lint`, and `npm test`. Install Chromium with
`npx playwright install chromium` or set `CHROMIUM` to an installed executable.
`npm run e2e` builds and tests production and paused test versions separately.
Only the latter exposes `window.songbird` with snapshot(), advance(ticks)
and drainEvents(). It starts at tick zero with seed 6.

Select GitHub Actions as the Pages source. After checks pass on a push to
main, the workflow publishes the production build at
https://gradyf.github.io/games/songbird-in-the-shadows/.
