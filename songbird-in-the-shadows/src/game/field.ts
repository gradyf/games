import Phaser from "phaser";
import { range, type Snapshot } from "../app";

const gold = 0xffd48a,
  teal = 0x6edfcc,
  red = 0xff6c67;
function point(degrees: number, r: number) {
  const a = (degrees * Math.PI) / 180;
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
}

export function battlefield(scene: Phaser.Scene) {
  const grid = scene.add.graphics();
  const units = scene.add.graphics();
  function layout() {
    const { width, height } = scene.scale;
    const scale = Math.min(width, height) / 574;
    for (const g of [grid, units])
      g.setPosition(width / 2, height / 2).setScale(scale);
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
  let beam: { x: number; y: number; tick: number } | undefined;
  return {
    shot(enemy: Snapshot["enemies"][number], tick: number) {
      beam = { ...point(enemy.angle, enemy.distance), tick };
    },
    draw(previous: Snapshot, state: Snapshot, alpha: number) {
      const g = units.clear();
      for (const e of state.enemies) {
        const old = previous.enemies.find((v) => v.id === e.id) ?? e;
        const { x, y } = point(
          e.angle,
          old.distance + (e.distance - old.distance) * alpha,
        );
        g.fillStyle(red, 0.09).fillCircle(x, y, 19);
        g.save()
          .translateCanvas(x, y)
          .rotateCanvas((e.angle * Math.PI) / 180);
        g.fillStyle(e.hp === 2 ? red : gold).fillTriangle(
          -13,
          0,
          9,
          -10,
          9,
          10,
        );
        g.fillStyle(0x501f38).fillTriangle(0, 0, 10, -5, 10, 5);
        g.restore();
      }
      if (beam && state.tick >= beam.tick && state.tick - beam.tick < 4) {
        g.lineStyle(7, gold, 0.25).lineBetween(0, 0, beam.x, beam.y);
        g.lineStyle(2, 0xfff5cc).lineBetween(0, 0, beam.x, beam.y);
        g.lineStyle(2, gold).strokeCircle(
          beam.x,
          beam.y,
          6 + (state.tick - beam.tick) * 4,
        );
      }
      g.fillStyle(gold, 0.08).fillCircle(0, 0, 43);
      g.fillStyle(0x112239).fillCircle(0, 0, 30);
      g.lineStyle(2, gold).strokeCircle(0, 0, 30);
      for (let a = 0; a < 360; a += 45) {
        const p = point(a, a % 90 ? 20 : 37),
          q = point(a - 45, 11),
          r = point(a + 45, 11);
        g.fillStyle(gold).fillTriangle(p.x, p.y, q.x, q.y, r.x, r.y);
      }
      g.fillStyle(0xfffbe1).fillCircle(0, 0, 8);
    },
  };
}
