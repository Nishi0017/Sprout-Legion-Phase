import { goldAmount, goldValue } from "../core/gold";
import { recoveryWave } from "../core/recovery";
import { groundMaterials } from "../core/drops";
import { command, nextBattle, tick, type State } from "../core/game";
import { stepMs, economy, waveDelay, waveDefinition } from "../content/rules";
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
  const discoveredBefore = s.stats.discovered.length;
  const recovery = recoveryWave(s);
  const requested =
    s.awayWave === -1
      ? (recovery <= s.best ? recovery : 0) || s.lastCleared || s.best
      : s.awayWave;
  const wave =
    s.result === "lost" || s.preparing
      ? requested === recovery
        ? recovery
        : 0
      : requested;
  const money = goldValue(s.money),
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
  const switched =
    wave > 0 && s.result !== "lost" && wave !== s.wave && steps > 0;
  const repeat = s.repeat;
  let startedFallback = false;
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
  const combatCapacity = wave ? reserved + waveDefinition(wave).count : 0;
  for (let i = 0; i < steps; i++) {
    if (
      wave &&
      !s.restart &&
      s.result !== "fight" &&
      s.result !== "lost" &&
      s.units.some((u) => u.ranch === undefined) &&
      groundMaterials(s) + combatCapacity <= economy.buffer
    ) {
      command(s, { type: "wave", wave });
    }
    const lost = s.result === "lost";
    const idle =
      !wave ||
      (lost
        ? recoveryWave(s) !== wave ||
          groundMaterials(s) + combatCapacity > economy.buffer
        : s.result !== "fight" &&
          (!s.restart ||
            groundMaterials(s) + reserved + waveDefinition(wave).count >
              economy.buffer));
    tick(s, idle, undefined, wave);
    if (
      lost &&
      !switched &&
      (s.result === "fight" || s.result === "won") &&
      s.recovery.mode === "fallback"
    )
      startedFallback = true;
  }
  if (switched) Object.assign(s, previous);

  if (
    !wave &&
    !s.preparing &&
    s.nextId > beforeId &&
    s.units.some((u) => u.ranch === undefined) &&
    s.result === "idle"
  )
    s.restart = 1;
  s.repeat = repeat || startedFallback;
  if (steps && wave && !switched && s.result === "won")
    s.restart = nextBattle(s) ? waveDelay : 0;
  save.savedAt = Math.max(save.savedAt, now);
  return {
    save,
    steps,
    discoveries: s.stats.discovered.slice(discoveredBefore),
    wave,
    switched,
    gold: goldAmount(goldValue(s.money) - money),
    materials: materials(s) - stock,
    losses: losses(s) - dead,
  };
}
