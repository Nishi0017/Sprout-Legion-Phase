import { transitMaterials } from "../core/estate";
import { potionIds } from "../content/potions";
import { boost } from "../core/potions";
import { goldAmount, goldValue } from "../core/gold";
import { recoveryStalled, recoveryWave } from "../core/recovery";
import { nextBattle, stableWave, tick, type State } from "../core/game";
import { advanceResearch } from "../core/life";
import { stepMs, waveDelay } from "../content/rules";
import type { Save } from "./save";

const maxAwayMs = 86_400_000;
const realTicks = (savedAt: number, now: number) =>
  Math.floor(Math.min(maxAwayMs, Math.max(0, now - savedAt)) / stepMs);

export function elapsed(savedAt: number, now: number) {
  return Math.floor(realTicks(savedAt, now) / 2);
}

const total = (values: Record<string, number>) =>
  Object.values(values).reduce((sum, value) => sum + value, 0);

// The caller commits the isolated snapshot before displaying any results.
export function resume(
  save: Save,
  now: number,
  progress?: (percent: number) => void,
) {
  const s = save.state;
  const awayMs = Math.max(0, now - save.savedAt);
  const ticks = realTicks(save.savedAt, now);
  const steps = Math.floor(ticks / 2);
  const foregroundMs = save.foregroundMs ?? 0;
  const foregroundTicks = Math.floor(foregroundMs / stepMs);
  const foregroundAt = save.foregroundAt ?? save.savedAt;
  const totalSteps = foregroundTicks + steps;
  let lastProgress = progress ? performance.now() : 0;
  function publish(index: number) {
    if (!progress) return;
    const time = performance.now();
    if (time - lastProgress >= 250) {
      lastProgress = time;
      progress(Math.floor(((index + 1) * 100) / totalSteps));
    }
  }

  // Restore the already elapsed, unprocessed foreground time before away
  // progression. Only the latter contributes to the away report.
  for (let i = 0; i < foregroundTicks; i++) {
    const at = Math.max(
      0,
      Math.floor(foregroundAt - foregroundMs + (i + 1) * stepMs),
    );
    tick(s, false, undefined, undefined, at);
    if (progress && (i & 1023) === 1023) publish(i);
  }
  const remainder = foregroundMs % stepMs;
  delete save.foregroundAt;
  if (remainder) save.foregroundMs = remainder;
  else delete save.foregroundMs;

  const discoveredBefore = s.stats.discovered.length;
  const requested =
    s.awayWave === -1 ? stableWave(s) || s.lastCleared || s.best : s.awayWave;
  const eligible =
    s.sortieStopped || (s.preparing && s.result !== "lost")
      ? 0
      : Math.min(requested, s.best);
  const recovery = recoveryWave(s);
  let wave =
    s.result === "lost" && eligible
      ? Math.min(eligible, recovery || Math.max(1, s.wave - 1))
      : eligible;
  const startWave = wave;
  const before = {
    gold: goldValue(s.money),
    stock: s.stock + transitMaterials(s),
    losses: s.fallen,
    produced: total(s.stats.produced),
    kills: total(s.stats.kills) + s.stats.tapKills,
    souls: { ...s.souls },
    points: s.lab.points,
    mining: goldValue(s.stats.income.mining),
    refundGold: goldValue(s.stats.income.refund),
    refundOverflow: s.refundOverflow,
    discarded: s.discardedMaterials,
  };
  const suspended =
    s.result === "fight" && wave > 0 && wave !== s.wave && steps > 0
      ? {
          wave: s.wave,
          lastDefeatedWave: s.lastDefeatedWave,
          result: s.result,
          gateHP: s.gateHP,
          enemies: s.enemies,
          restart: s.restart,
          preparing: s.preparing,
          legacyBattle: s.legacyBattle,
          automaticBattle: s.automaticBattle,
          tappedBattle: s.tappedBattle,
          battleBountyExtra: s.battleBountyExtra,
        }
      : undefined;
  const mode = s.sortieMode;
  const wasLost = s.result === "lost";
  if (wave && steps && (mode !== "single" || suspended || s.result !== "fight"))
    s.sortieMode = "repeat";
  if (suspended) {
    delete s.legacyBattle;
    delete s.automaticBattle;
    delete s.tappedBattle;
    s.enemies = [];
    s.battleBountyExtra = "0";
    s.wave = wave;
    s.result = "idle";
    s.restart = 0;
  }

  let fundsPaused = false;
  let recoveryDelay: { minimum: number; peak: number } | undefined;
  let wins = 0,
    defeats = 0;
  const visited = new Set<number>();
  if (steps && wave && s.result === "fight") visited.add(s.wave);
  for (let i = 0; i < steps; i++) {
    const fighting = s.result === "fight";
    if (wave && !fighting && !s.sortieStopped) {
      if (s.result === "lost") wave = Math.min(wave, recoveryWave(s) || wave);
      if (!s.restart) s.restart = s.result === "lost" ? waveDelay : 1;
    }
    // Each simulation step covers two real ticks. Research keeps its own
    // one-fifth rate at both samples, including a boundary between them.
    const at = save.savedAt + i * 2 * stepMs;
    const researchBonus =
      boost(s.shop, "wisdom", at) + boost(s.shop, "wisdom", at + stepMs);
    tick(s, !wave || s.sortieStopped, undefined, wave, at, researchBonus);
    if (
      wave &&
      recoveryStalled(s) &&
      s.recoveryWait &&
      recoveryDelay?.peak !== s.recoveryWait.peak
    )
      recoveryDelay = {
        minimum: s.recovery.minimum,
        peak: s.recoveryWait.peak,
      };
    if (wave && !fighting && s.result === "fight") visited.add(s.wave);
    if (fighting && s.result === "won") wins++;
    if (fighting && s.result === "lost") defeats++;
    if (!fundsPaused)
      fundsPaused = s.workers.some((w) => w.blocked === "離席中の資金温存");
    if (progress && ((foregroundTicks + i) & 1023) === 1023)
      publish(foregroundTicks + i);
  }
  if (ticks % 2) {
    const at = save.savedAt + steps * 2 * stepMs;
    advanceResearch(s, 1, boost(s.shop, "wisdom", at));
  }
  const boosts = potionIds.filter(
    (id) =>
      (id === "wisdom" ? ticks : steps) > 0 && boost(s.shop, id, save.savedAt),
  );
  const finalWave = wave;
  const waitingForAllies = Boolean(steps && wave && s.result === "lost");
  if (suspended) Object.assign(s, suspended);
  if (suspended || (!wasLost && finalWave === startWave) || !visited.size)
    s.sortieMode = mode;
  if (steps && wave && !suspended && s.result === "won")
    s.restart = nextBattle(s) ? waveDelay : 0;

  save.savedAt = Math.max(save.savedAt, now);
  const souls = Object.fromEntries(
    Object.entries(s.souls)
      .map(
        ([kind, count]) =>
          [kind, count - before.souls[kind as keyof State["souls"]]] as const,
      )
      .filter(([, count]) => count > 0),
  ) as Partial<State["souls"]>;
  return {
    save,
    awayMs,
    capped: awayMs > maxAwayMs,
    wins,
    defeats,
    steps,
    boosts,
    discoveries: s.stats.discovered.slice(discoveredBefore),
    wave: startWave,
    finalWave,
    waves: [...visited],
    switched: !!suspended,
    gold: goldAmount(goldValue(s.money) - before.gold),
    materials: s.stock + transitMaterials(s) - before.stock,
    losses: s.fallen - before.losses,
    produced: total(s.stats.produced) - before.produced,
    kills: total(s.stats.kills) + s.stats.tapKills - before.kills,
    souls,
    points: s.lab.points - before.points,
    mining: goldAmount(goldValue(s.stats.income.mining) - before.mining),
    refundGold: goldAmount(
      goldValue(s.stats.income.refund) - before.refundGold,
    ),
    refundOverflow: s.refundOverflow - before.refundOverflow,
    discarded: s.discardedMaterials - before.discarded,
    fundsPaused,
    waitingForAllies,
    recoveryDelay,
    shortages: steps
      ? [
          ...new Set(
            s.workers
              .map((w) => w.blocked)
              .filter((reason) => reason && reason !== "離席中の資金温存"),
          ),
        ]
      : [],
    reason: s.sortieStopped
      ? "出撃停止中"
      : !eligible
        ? s.best
          ? "農場のみの設定"
          : "攻略済みWaveなし"
        : "",
  };
}
