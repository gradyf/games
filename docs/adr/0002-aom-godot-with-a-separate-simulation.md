---
status: accepted
---

# AoM uses Godot 4, with the simulation separate from the view

AoM is a full classic RTS that must run on Steam Deck and Mac. The owner chose Godot 4 over the browser stack Songbird uses, a full classic RTS over a smaller one, and the core loop as the first playable version.

1. **Engine:** Godot 4.6.1, GDScript, native builds for Linux x86-64 (Steam Deck) and macOS (Apple silicon and Intel). CI pins the version.
2. **Renderer:** Compatibility (OpenGL). It is the lightest on the Deck's battery, and CI can run it without a GPU. Switching later to Mobile or Forward+ is a project setting plus a visual check.
3. **Layers:** `sim/` holds all rules and has no nodes, input, rendering or clock. `view/` reads its state, and changes it only by submitting commands. The computer opponent submits the same commands at the same costs.
4. **Time:** 20 fixed ticks a second. The view interpolates between ticks.
5. **Input:** gamepad and mouse are equals. On a gamepad the cursor stays at the screen's centre and the stick moves the map.

The same seed and commands replay identically on one machine. Positions are floating point, so this is not guaranteed between different processors. Lockstep multiplayer between a Mac and a Deck would need that solved first.
