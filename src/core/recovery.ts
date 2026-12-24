import type { State } from "./game";

export const recoveryModes = ["manual", "fallback", "retry", "pause"] as const;
export type RecoveryMode = (typeof recoveryModes)[number];
export type RecoveryPolicy = { mode: RecoveryMode; minimum: number };
export const defaultRecovery: RecoveryPolicy = { mode: "manual", minimum: 4 };
export const recoveryMaximum = 100;

export function recoveryWave(s: State) {
  if (s.result !== "lost") return 0;
  if (s.recovery.mode === "retry") return s.wave;
  if (s.recovery.mode === "fallback" && s.best)
    return Math.min(s.best, Math.max(1, s.wave - 1));
  return 0;
}

export function purchasesPaused(s: State) {
  return s.recovery.mode === "pause" && (s.preparing || s.result === "lost");
}
