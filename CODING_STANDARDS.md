# Songbird in the Shadows

- Route every external gameplay change through a simulation command.
- Draw randomness only from the simulation’s seeded streams.
- Advance gameplay in whole fixed ticks, independent of frame rate.
- Assert gameplay through public snapshots and ordered events. Browser smoke checks also verify the visible interface.
- A PR that changes gameplay numbers (health, damage, speed, spawn counts, costs) puts `npm run balance` output from before and after in its body, with a sentence on whether the shift is intended.
