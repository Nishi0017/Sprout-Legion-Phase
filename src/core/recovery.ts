import { stepMs } from "../content/rules";
import { goldValue } from "./gold";
import type { State } from "./game";

export const recoveryModes = ["manual", "fallback", "retry", "pause"] as const;
export type RecoveryMode = (typeof recoveryModes)[number];
export type RecoveryPolicy = { mode: RecoveryMode; minimum: number };
export const defaultRecovery: RecoveryPolicy = { mode: "manual", minimum: 4 };
export const recoveryMaximum = 100;

export function recoveryWave(s: State) {
  if (s.result !== "lost" || s.sortieStopped || s.sortieMode === "single")
    return 0;
  if (!s.best) return 1;
  return Math.min(s.best, Math.max(1, s.wave - 1));
}

export function purchasesPaused(s: State) {
  return (
    s.recovery.mode === "pause" &&
    (s.sortieStopped || s.sortieMode === "single") &&
    (s.preparing || s.result === "lost")
  );
}

// Keep the next purchase's cost in reserve while existing production can replenish the army.
export function hasReinforcements(s: State) {
  return (
    s.units.some((u) => u.ranch === undefined) ||
    s.plots.some((p) => p.stage !== "empty") ||
    s.sites.some(
      ({ batch }) =>
        batch &&
        ((batch.remaining > 0 && !batch.nursery) || batch.ready.length > 0),
    )
  );
}

export function preservesProductionFunds(s: State, cost: number) {
  return (
    cost > 0 && goldValue(s.money) < BigInt(cost * 2) && hasReinforcements(s)
  );
}

export const recoveryWaitLimit = 150_000 / stepMs;
export type RecoveryWait = { ticks: number; peak: number };

export function sortieCount(s: State) {
  let count = 0;
  for (const ally of s.units) if (ally.ranch === undefined) count++;
  return count;
}

export const recoveryStalled = (s: State) =>
  (s.recoveryWait?.ticks ?? 0) >= recoveryWaitLimit;
