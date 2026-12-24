import { allyLife, type Species } from "../content/rules";
import { maxAllyHP } from "./frontier";
import type { State, Unit } from "./game";

export const lifetimeTicks = (s: State) =>
  allyLife.baseTicks + s.longevity * allyLife.perLevel;

export function newAlly(s: State, crop: Species, x: number, y: number): Unit {
  return {
    id: s.nextId++,
    crop,
    x,
    y,
    hp: maxAllyHP(s, crop),
    cool: 0,
    hit: 0,
    expires: s.clock + lifetimeTicks(s),
  };
}

export function expireAllies(s: State) {
  const expired = (u: Unit) => u.expires !== undefined && u.expires <= s.clock;
  if (s.units.some(expired)) s.units = s.units.filter((u) => !expired(u));
  if (s.held.some(expired)) s.held = s.held.filter((u) => !expired(u));
  for (const { batch } of s.sites)
    if (batch?.parent && expired(batch.parent)) delete batch.parent;
}
