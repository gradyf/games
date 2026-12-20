import Phaser from "phaser";
import {
  baseHp,
  range as initialRange,
  type Snapshot,
  type TraitId,
} from "../app";

const gold = 0xffd48a,
  teal = 0x6edfcc,
  wounded = 0xffd9b0;
const sprites = ["tower", "enemy", "bolt"] as const;

// One mark colour per Trait, shared with the Traits panel.
export const traitColours: Record<TraitId, string> = {
  shielded: "#7fd3ff",
  hardened: "#c9a0ff",
  blastproof: "#ff9a5c",
  armoured: "#d8dde6",
  thickSkinned: "#8ee08a",
  swift: "#fff07a",
  savage: "#ff6f7d",
};
// Champion overlays wait for #23.
export function preloadInk(scene: Phaser.Scene) {
  for (const key of sprites)
    scene.load.svg(key, `${import.meta.env.BASE_URL}assets/ink/${key}.svg`);
}
function point(degrees: number, r: number) {
  const a = (degrees * Math.PI) / 180;
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
}

function appearance(enemy: Snapshot["enemies"][number], heavy: boolean) {
  if (enemy.boss) return { size: 68, tint: gold };
  if (enemy.dart) return { size: 26, tint: 0xf19dff };
  if (heavy) return { size: 41, tint: 0xffc56a };
  return { size: 32, tint: enemy.hp === enemy.maxHp ? 0xffffff : wounded };
}
export function battlefield(scene: Phaser.Scene) {
  const grid = scene.add.graphics();
  let range = initialRange;
  function layout() {
    const { width, height } = scene.scale;
    const scale = Math.min(width, height) / 574;
    grid.setPosition(width / 2, height / 2).setScale(scale);
    grid.clear();
    // A dark dial keeps silhouettes visible over the ridgeline.
    grid
      .fillStyle(0x071526, 0.83)
      .fillCircle(0, 0, 268)
      .lineStyle(1, gold, 0.46)
      .strokeCircle(0, 0, 269)
      .lineStyle(2, gold, 0.26)
      .strokeCircle(0, 0, 256);
    for (let r = 180; r > 0; r -= 12)
      grid.fillStyle(teal, 0.015).fillCircle(0, 0, r);
    for (let i = 1; i <= 160; i++) {
      const star = point(i * 137.5, Math.sqrt(i) * 20);
      grid
        .fillStyle(0x96daef, i % 4 === 0 ? 0.48 : 0.18)
        .fillCircle(star.x, star.y, i % 5 === 0 ? 1.4 : 0.8);
    }
    for (const radius of [55, 62, 100, range, 220, 264]) {
      grid
        .lineStyle(
          1,
          radius === range ? teal : 0x59829c,
          radius === range ? 0.52 : 0.28,
        )
        .strokeCircle(0, 0, radius);
    }
    grid.lineStyle(5, teal, 0.07).strokeCircle(0, 0, range);
    grid.fillStyle(teal, 0.04).fillCircle(0, 0, range);
    for (let a = 0; a < 360; a += 3) {
      const major = a % 45 === 0;
      const p = point(a, 264),
        q = point(a, major ? 250 : 260);
      grid
        .lineStyle(major ? 2 : 1, major ? gold : 0x71baca, 0.65)
        .lineBetween(p.x, p.y, q.x, q.y);
      if (major) {
        grid.lineStyle(1, teal, 0.16).lineBetween(0, 0, q.x, q.y);
        const diamond = [
          point(a, 244),
          point(a + 1.3, 256),
          point(a, 268),
          point(a - 1.3, 256),
        ].map((p) => new Phaser.Math.Vector2(p.x, p.y));
        grid
          .fillStyle(0x112c38)
          .fillPoints(diamond, true)
          .lineStyle(1, gold, 0.9)
          .strokePoints(diamond, true);
        const center = point(a, 256);
        grid.fillStyle(gold).fillCircle(center.x, center.y, 2);
      }
    }
  }
  layout();
  scene.scale.on("resize", layout);
  const units = scene.add.container();
  const tower = scene.add.image(0, 0, "tower").setDisplaySize(96, 96);
  const bolt = scene.add.image(0, 0, "bolt").setDisplaySize(24, 8);
  const impact = scene.add.graphics();
  const moths = new Map<number, Phaser.GameObjects.Image>();
  const effects = scene.add.graphics();
  units.add([effects, tower, bolt, impact]);
  let beam: { x: number; y: number; tick: number } | undefined;
  return {
    shot(enemy: Snapshot["enemies"][number], tick: number) {
      beam = { ...point(enemy.angle, enemy.distance), tick };
    },
    draw(previous: Snapshot, state: Snapshot, alpha: number) {
      if (state.shop && range !== state.shop.range.value) {
        range = state.shop.range.value;
        layout();
      }
      const { width, height } = scene.scale;
      units
        .setPosition(width / 2, height / 2)
        .setScale(Math.min(width, height) / 574);
      // Reconcile by entity ID: one sprite per living Enemy, none left over.
      const living = new Set(state.enemies.map((e) => e.id));
      for (const [id, moth] of moths)
        if (!living.has(id)) {
          moth.destroy();
          moths.delete(id);
        }
      effects.clear();
      const pulse = Math.sin((state.tick + alpha) * 0.11);
      effects
        .lineStyle(2, teal, 0.4 + 0.2 * pulse)
        .strokeCircle(0, 0, 52 + 2 * pulse);
      if (state.health < previous.health)
        effects.lineStyle(6, 0xff7060, 0.8).strokeCircle(0, 0, 52);
      for (const e of state.enemies) {
        const heavy = !e.dart && e.maxHp > baseHp(state.tier ?? 1, state.wave);
        const { size, tint } = appearance(e, heavy);
        let moth = moths.get(e.id);
        if (!moth) {
          moth = scene.add.image(0, 0, "enemy").setDisplaySize(size, size);
          units.addAt(moth, 0);
          moths.set(e.id, moth);
        }
        const old = previous.enemies.find((v) => v.id === e.id) ?? e;
        const { x, y } = point(
          e.angle,
          old.distance + (e.distance - old.distance) * alpha,
        );
        if (e.boss || heavy) {
          effects
            .lineStyle(e.boss ? 2 : 1, gold, 0.9)
            .strokeCircle(x, y, size * 0.55);
        }
        // A ring of marks, one per Trait, larger as it grows.
        const held = Object.entries(e.traits ?? {}) as [TraitId, number][];
        held.forEach(([trait, level], i) => {
          const mark = point(
            e.angle + 90 + (i * 360) / held.length,
            size * 0.5,
          );
          effects
            .fillStyle(Number.parseInt(traitColours[trait].slice(1), 16), 0.95)
            .fillCircle(x + mark.x, y + mark.y, 1.5 + level);
        });
        if (e.dart)
          effects
            .lineStyle(2, 0xe2acff, 0.65)
            .lineBetween(x, y, x * 1.08, y * 1.08);
        if (e.hp < e.maxHp) {
          const w = size * 0.85,
            top = y + size * 0.62;
          effects
            .fillStyle(0x06101b)
            .fillRect(x - w / 2 - 1, top - 1, w + 2, 5)
            .fillStyle(e.boss ? gold : 0xff9382)
            .fillRect(x - w / 2, top, (w * e.hp) / e.maxHp, 3);
        }
        // The moth faces +X; point it inward at the Tower.
        moth
          .setPosition(x, y)
          .setDisplaySize(size, size)
          .setRotation(((e.angle + 180) * Math.PI) / 180)
          .setTint(tint);
      }
      impact.clear();
      const age = beam ? state.tick - beam.tick + alpha : Infinity;
      bolt.setVisible(!!beam && age >= 0 && age < 2);
      if (beam && bolt.visible) {
        const t = age / 2;
        impact
          .lineStyle(4, gold, 0.16)
          .lineBetween(0, 0, beam.x * t, beam.y * t)
          .lineStyle(1, gold, 0.9)
          .lineBetween(0, 0, beam.x * t, beam.y * t);
        bolt
          .setPosition(beam.x * t, beam.y * t)
          .setRotation(Math.atan2(beam.y, beam.x));
      }
      if (beam && age >= 2 && age < 4)
        impact
          .lineStyle(2, gold, 1 - (age - 2) / 2)
          .strokeCircle(beam.x, beam.y, 6 + (age - 2) * 6);
    },
  };
}
