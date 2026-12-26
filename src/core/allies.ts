import { allyLife, gate, stepMs, type Species } from "../content/rules";
import { maxAllyHP } from "./frontier";
import {
  refundProduction,
  shareCost,
  type ProductionCost,
} from "./productionCost";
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

export function newAlly(
  s: State,
  crop: Species,
  x: number,
  y: number,
  cost?: ProductionCost,
): Unit {
  return {
    id: s.nextId++,
    crop,
    x,
    y,
    hp: maxAllyHP(s, crop),
    cool: 0,
    hit: 0,
    expires: s.clock + lifetimeTicks(s, crop),
    ...(cost && { cost: shareCost(cost) }),
  };
}

export function expireAllies(s: State, fighting: boolean) {
  const expired = (u: Unit) => u.expires !== undefined && u.expires <= s.clock;
  const removeExpired = (u: Unit) => {
    if (!expired(u)) return true;
    if (u.cost && !u.deployed) refundProduction(s, u.cost);
    return false;
  };
  for (const u of s.units) {
    if (
      u.expires === undefined ||
      fighting ||
      u.ranch !== undefined ||
      u.x !== gate.x ||
      u.y !== gate.y
    )
      continue;
    u.waitHalf = !u.waitHalf || undefined;
    if (u.waitHalf) u.expires++;
  }
  if (s.units.some(expired)) s.units = s.units.filter(removeExpired);
  if (s.held.some(expired)) s.held = s.held.filter(removeExpired);
  for (const { batch } of s.sites)
    if (batch?.parent && !removeExpired(batch.parent)) delete batch.parent;
}
