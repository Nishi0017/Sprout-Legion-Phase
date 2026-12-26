import { economy, fieldCapacity, type Species } from "../content/rules";
import { cartCapacity, type Cart } from "./estate";
import { receiveMaterial } from "./materials";
import type { State, Unit } from "./game";

export type Position = { x: number; y: number };
export type Drop = Position & {
  id: number;
  soul: Species | null;
  expires: number;
};

export function drop(s: State, unit: Unit, soul: Species | null) {
  if (soul === null && groundMaterials(s) >= fieldCapacity(s.wave)) {
    s.discardedMaterials++;
    return;
  }
  s.drops.push({
    id: unit.id,
    x: unit.x,
    y: unit.y,
    soul,
    expires: s.clock + economy.dropTicks,
  });
}

export function groundMaterials(s: State) {
  return s.drops.reduce((count, item) => count + Number(item.soul === null), 0);
}

export function collect(s: State, id: number, cart?: Cart) {
  if (cart && cart.load >= cartCapacity(s)) return "運搬容量が上限です";
  const index = s.drops.findIndex(
    (item) => item.id === id && item.expires > s.clock,
  );
  if (index < 0) return "回収物がありません";
  const [item] = s.drops.splice(index, 1);
  if (item.soul) s.souls[item.soul]++;
  else if (cart) cart.load++;
  else receiveMaterial(s, "stock", 1);
  return "";
}

export function distance(a: Position, b: Position) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
