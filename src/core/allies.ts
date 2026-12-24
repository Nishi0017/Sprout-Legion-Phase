import { allyLife, stepMs, type Species } from "../content/rules";
import { maxAllyHP } from "./frontier";
import type { State, Unit } from "./game";

export const lifetimeBonus = (s: State) =>
  s.longevity * allyLife.researchSeconds;

export const lifetimeSeconds = (s: State, crop: Species) =>
  allyLife.seconds[crop] + lifetimeBonus(s);

export const lifetimeTicks = (s: State, crop: Species) =>
  (lifetimeSeconds(s, crop) * 1000) / stepMs;

const lifetimes = Object.values(allyLife.seconds);
const shortest = Math.min(...lifetimes);
const longest = Math.max(...lifetimes);

export function lifetimeRange(s: State) {
  const bonus = lifetimeBonus(s);
  return [shortest + bonus, longest + bonus] as const;
}

export function newAlly(s: State, crop: Species, x: number, y: number): Unit {
  return {
    id: s.nextId++,
    crop,
    x,
    y,
    hp: maxAllyHP(s, crop),
    cool: 0,
    hit: 0,
    expires: s.clock + lifetimeTicks(s, crop),
  };
}

export function expireAllies(s: State) {
  const expired = (u: Unit) => u.expires !== undefined && u.expires <= s.clock;
  if (s.units.some(expired)) s.units = s.units.filter((u) => !expired(u));
  if (s.held.some(expired)) s.held = s.held.filter((u) => !expired(u));
  for (const { batch } of s.sites)
    if (batch?.parent && expired(batch.parent)) delete batch.parent;
}
