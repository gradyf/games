import Phaser from "phaser";
import { driver, observe, totalWaves } from "./app";
import { battlefield, preloadInk } from "./game/field";
const testing = import.meta.env.MODE === "e2e";
const app = driver(
  testing ? 5 : crypto.getRandomValues(new Uint32Array(1))[0],
  testing,
);
const get = (selector: string) =>
  document.querySelector<HTMLElement>(selector)!;
const pause = get("#pause");
pause.onclick = () => {
  const stopped = app.pause();

  pause.ariaLabel = stopped ? "Resume" : "Pause";
};
get("#speed").onclick = () => (get("#speed").textContent = app.faster() + "×");
get("#restart").onclick = () => app.restart();
function create(this: Phaser.Scene) {
  const field = battlefield(this);
  if (testing) {
    window.songbird = observe(app);
    pause.ariaLabel = "Resume";
  }
  let last = app.snapshot();
  app.subscribe((events) => {
    for (const event of events)
      if (event.type === "shot") {
        const enemy = last.enemies.find((e) => e.id === event.id);
        if (enemy) field.shot(enemy, event.tick);
      }
  });
  this.events.on("update", () => {
    const { previous, current, alpha, catchingUp } = app.frame();
    field.draw(previous, current, alpha);
    if (last !== current) {
      get("#catchup").hidden = !catchingUp;
      for (const control of document.querySelectorAll(".controls button"))
        (control as HTMLButtonElement).disabled =
          catchingUp || current.phase !== "running";
      const waveName = current.wave === totalWaves ? "Boss Wave" : "Wave";
      const progress = current.wave + " / " + totalWaves;
      get(".wave span").textContent = waveName;
      get(".wave strong").textContent = progress;
      get("section small").textContent = waveName + " " + progress;
      get("#health").textContent = current.health + " / 100";
      document.querySelector("progress")!.value = current.health;
      get("#kills").textContent = String(current.kills);
      get("section").hidden = current.phase === "running";
      get("h2").textContent =
        current.phase === "won" ? "Run won" : "Tower fallen";
      last = current;
    }
  });
}
new Phaser.Game({
  type: Phaser.WEBGL,
  parent: "field",
  transparent: true,
  scale: { mode: Phaser.Scale.RESIZE },
  scene: {
    preload(this: Phaser.Scene) {
      preloadInk(this);
    },
    create,
  },
});
