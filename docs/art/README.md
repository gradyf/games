# Songbird in the Shadows · The last belfry

A bell tower keeps its light above a night battlefield. At a glance the player should see where the Tower stands, what is closing in and which Enemy deserves attention. The wings of the Tower echo the moths drawn to it. Use broad areas of ink, cut edges and one bright interior detail per silhouette.

![Phaser study showing the Tower, moth, shielded Champion and projectile at combat scale](field-guide.png)

This is a static Phaser 4.3.0 study. The numbers and ring spacing illustrate layout only. The game title remains *Songbird in the Shadows*.

## Reading the field

| Role | Shape and palette | Display size in CSS pixels |
| --- | --- | --- |
| Field | Midnight #091320 with fine #214153 range marks | Keep marks behind all units |
| Tower | Upright, symmetrical belfry with a jade #60E2CE lantern and brass #C58A46 plinth | 96–110 square |
| Enemy | Split coral #FF7669 wings, pale eye pointing toward the Tower | 28–36 square |
| Projectile | Cream #FFFDE0 needle with amber #E29140 edge | 24 × 8 |
| Champion | Gold #FFDA80 crown above the Enemy | Overlay 1.67× Enemy width |
| Shield Trait | Open violet #CEBAFF brackets around the Enemy | Same overlay box as crown |

**Army identity.** Pair a wing cut with a colour. The first Army uses the forked moth. Reserve a blunt, solid fan for another Army. Preserve that silhouette when promoted. Test the distinction in greyscale. Keep the crown exclusive to Champions, including when the Boss is present. Identify the Boss separately with size and a labelled health bar.

**Traits and identity.** Keep the crown and brackets upright while the moth turns. Use the crown and the most relevant defensive Trait on the field. On hover or keyboard focus show the name, Army and every Trait in text, with a short explanation of what countered the player. Reuse the named portrait in the Chronicle. Give scars a permanent notch in that portrait. Leave names off the crowded field.

**Interface.** Use Georgia or a local serif for titles, system sans for controls and tabular digits for changing amounts. Use pale #FFF3CE type on midnight. Give Tower health both a number and a bar. Keep the Wave counter on a quiet edge. A true range ring tracks the simulated range. Leave decorative rings out if they could be mistaken for targeting information. Reveal controls only with their systems. Provide visible keyboard focus and text alternatives for status icons. Keep controls in the DOM.

**Motion.** Interpolate positions from the last two snapshots. Hold the Tower upright. A hit can briefly lighten the target for 80 ms. Under reduced motion omit flashes and keep the health change. Suppress historical effects during catch-up and draw the reconciled state on return.

## Phaser integration for #6

The [five source SVGs](../../songbird-in-the-shadows/public/assets/ink/) are transparent and self-contained. Load once per game. Rasterise at the intrinsic dimensions, then scale sprites for display. Use one base path, even on GitHub Pages.

```ts
// Scene.preload, with the loader's default empty base URL
for (const key of ['tower', 'enemy', 'bolt', 'champion', 'shield']) {
  this.load.svg(key, import.meta.env.BASE_URL + 'assets/ink/' + key + '.svg')
}

// Scene.create, once per Tower
const tower = this.add.image(x, y, 'tower').setDisplaySize(104, 104)
```

If the loader already sets BASE_URL, pass only the relative asset path. Sprites use a centre origin. Enemy and bolt face positive X. Use Math.atan2(dy, dx) on the visual direction in screen coordinates. Align the centre with the snapshot and leave hit tests in the simulation. Reconcile by entity ID. Clear overlays on reuse and remove sprites on despawn. Draw field, units, shots, Trait markers, crowns and HUD in that order.

For #6 use only Tower, Enemy and bolt. Add overlays when #21 and #23 expose the relevant data. In a real Wave check inward flight from every quadrant, readable HP at 1280 × 720, no missing assets under the deployed path and no stale sprites after restart. Compare fixed-seed gameplay events before and after the skin change.
