import { groundMaterials } from "../core/drops";
import { command, nextBattle, tick, type State } from "../core/game";
import { stepMs, economy, waveDelay, waves } from "../content/rules";
import type { Save } from "./save";

export function elapsed(savedAt: number, now: number) {
  return Math.floor(
    Math.min(86400000, Math.max(0, now - savedAt)) / (stepMs * 2),
  );
}
function materials(s: State) {
  return s.stock + s.cart.load;
}
function losses(s: State) {
  return s.fallen;
}
// Run only on an isolated snapshot. The caller commits the result before displaying it.
export function resume(save: Save, now: number) {
  const s = save.state;
  const steps = elapsed(save.savedAt, now);
  const wave =
    s.preparing || s.result === "lost"
      ? 0
      : s.awayWave === -1
        ? s.lastCleared || s.best
        : s.awayWave;
  const money = Number(s.money),
    stock = materials(s),
    dead = losses(s);
  const previous = {
    wave: s.wave,
    result: s.result,
    gateHP: s.gateHP,
    enemies: s.enemies,
    restart: s.restart,
    preparing: s.preparing,
  };
  const switched = wave > 0 && wave !== s.wave && steps > 0;
  const repeat = s.repeat;
  if (wave && steps) s.repeat = true;
  const beforeId = s.nextId;
  if (switched) {
    s.enemies = [];
    s.wave = wave;
    s.result = "idle";
    s.restart = 0;
  }
  // Keep space for every pending drop of the suspended encounter.
  const reserved = switched ? previous.enemies.length : 0;
  for (let i = 0; i < steps; i++) {
    if (
      wave &&
      !s.restart &&
      s.result !== "fight" &&
      s.result !== "lost" &&
      s.units.length &&
      groundMaterials(s) + reserved + waves[wave - 1].count <= economy.buffer
    ) {
      command(s, { type: "wave", wave });
    }
    const idle =
      !wave ||
      (s.result !== "fight" &&
        (!s.restart ||
          groundMaterials(s) + reserved + waves[wave - 1].count >
            economy.buffer));
    tick(s, idle);
  }
  if (switched) Object.assign(s, previous);

  if (
    !wave &&
    !s.preparing &&
    s.nextId > beforeId &&
    s.units.length &&
    s.result === "idle"
  )
    s.restart = 1;
  s.repeat = repeat;
  if (steps && wave && !switched && s.result === "won")
    s.restart = nextBattle(s) ? waveDelay : 0;
  save.savedAt = Math.max(save.savedAt, now);
  return {
    save,
    steps,
    wave,
    switched,
    gold: Number(s.money) - money,
    materials: materials(s) - stock,
    losses: losses(s) - dead,
  };
}
