import { gate } from "../content/rules";
import type { Unit } from "../core/game";

const limit = 120;
const marching = (ally: Unit) => ally.x < gate.x || ally.ranch !== undefined;

export function visibleAllies(allies: Unit[]) {
  if (allies.length <= limit) return allies;
  const visible: Unit[] = [];
  // The newest arrivals start on the farm and would otherwise miss the budget.
  for (let i = allies.length - 1; i >= 0 && visible.length < limit; i--)
    if (marching(allies[i])) visible.push(allies[i]);
  visible.reverse();
  for (let i = 0; i < allies.length && visible.length < limit; i++)
    if (!marching(allies[i])) visible.push(allies[i]);
  return visible;
}
