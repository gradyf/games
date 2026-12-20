import Phaser from "phaser";
import { range as initialRange, type Snapshot } from "../app";

const gold = 0xffd48a,
  teal = 0x6edfcc,
  wounded = 0xffd9b0;
const sprites = ["tower", "enemy", "bolt"] as const;

// Champion and shield overlays wait for #21 and #23.
export function preloadInk(scene: Phaser.Scene) {
  for (const key of sprites)
    scene.load.svg(key, `${import.meta.env.BASE_URL}assets/ink/${key}.svg`);
}
function point(degrees: number, r: number) {
  const a = (degrees * Math.PI) / 180;
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
}

function appearance(enemy: Snapshot["enemies"][number]) {
  if (enemy.boss) return { size: 60, tint: gold };
  if (enemy.dart) return { size: 24, tint: 0xc78cff };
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
    const w = width / (2 * scale),
      h = height / (2 * scale);
    for (let x = -Math.floor(w / 36) * 36; x < w; x += 36) {
      for (let y = -Math.floor(h / 36) * 36; y < h; y += 36) {
        grid.fillStyle(0x8ebfd6, 0.18).fillCircle(x, y, 1);
      }
    }
    for (const radius of [84, range, 220, 264]) {
      grid
        .lineStyle(
          1,
          radius === range ? teal : 0x59829c,
          radius === range ? 0.52 : 0.28,
        )
        .strokeCircle(0, 0, radius);
    }
    grid.fillStyle(teal, 0.04).fillCircle(0, 0, range);
    for (let a = 0; a < 360; a += 3) {
      const major = a % 45 === 0;
      const p = point(a, 264),
        q = point(a, major ? 250 : 260);
      grid
        .lineStyle(major ? 2 : 1, major ? gold : 0x71baca, 0.65)
        .lineBetween(p.x, p.y, q.x, q.y);
      if (major) grid.lineStyle(1, teal, 0.12).lineBetween(0, 0, q.x, q.y);
    }
  }
  layout();
  scene.scale.on("resize", layout);
  const units = scene.add.container();
  const tower = scene.add.image(0, 0, "tower").setDisplaySize(96, 96);
  const bolt = scene.add.image(0, 0, "bolt").setDisplaySize(24, 8);
  const impact = scene.add.graphics();
  const moths = new Map<number, Phaser.GameObjects.Image>();
  units.add([tower, bolt, impact]);
  let beam: { x: number; y: number; tick: number } | undefined;
  return {
    shot(enemy: Snapshot["enemies"][number], tick: number) {
      beam = { ...point(enemy.angle, enemy.distance), tick };
    },
    draw(previous: Snapshot, state: Snapshot, alpha: number) {
      if (range !== state.shop.range.value) {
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
      for (const e of state.enemies) {
        const { size, tint } = appearance(e);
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
        // The moth faces +X; point it inward at the Tower.
        moth
          .setPosition(x, y)
          .setRotation(((e.angle + 180) * Math.PI) / 180)
          .setTint(tint);
      }
      impact.clear();
      const age = beam ? state.tick - beam.tick + alpha : Infinity;
      bolt.setVisible(!!beam && age >= 0 && age < 2);
      if (beam && bolt.visible) {
        const t = age / 2;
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
