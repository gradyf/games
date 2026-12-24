# Songbird in the Shadows

- Route every external gameplay change through a simulation command.
- Draw randomness only from the simulation’s seeded streams.
- Advance gameplay in whole fixed ticks, independent of frame rate.
- Assert gameplay through public snapshots and ordered events. Browser smoke checks also verify the visible interface.
- A PR that changes gameplay numbers (health, damage, speed, spawn counts, costs) puts `npm run balance` output from before and after in its body, with a sentence on whether the shift is intended.

# AoM

- Route every gameplay change through `sim.submit`. The view only reads the simulation.
- Nothing in `AoM/sim/` uses nodes, input, rendering or the wall clock. All randomness comes from the map seed.
- Every feature works with a gamepad alone, and with a mouse and keyboard alone. Text is at least 17 px at 1280×800.
- Run `AoM/tests/all.sh` and `AoM/tests/ui.sh` before pushing.
