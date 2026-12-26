import { receiveMaterial } from "./materials";
import type { State } from "./game";
import { funds } from "./statistics";

export const refundableResources = [
  "gold",
  "stock",
  "feed",
  "gear",
  "parts",
  "fluid",
] as const;
export type RefundableResource = (typeof refundableResources)[number];
export type ProductionCost = Partial<
  Record<RefundableResource | "slimeSoul", number>
>;

// Shares are kept in twelfths, exactly divisible by every supported batch size (1–4).
export const costScale = 12;
export const refundScale = costScale * 2;

export function shareCost(cost: ProductionCost, batchSize = 1): ProductionCost {
  return Object.fromEntries(
    Object.entries(cost).map(([key, amount]) => [
      key,
      (amount * costScale) / batchSize,
    ]),
  );
}

export function refundProduction(s: State, cost: ProductionCost) {
  const overflowBefore = s.refundOverflow;
  for (const resource of refundableResources) {
    if (!cost[resource]) continue;
    const total = (s.refundRemainder[resource] ?? 0) + cost[resource];
    const amount = Math.floor(total / refundScale);
    s.refundRemainder[resource] = total % refundScale;
    if (resource === "gold") {
      funds(s, "refund", amount);
      continue;
    }
    if (!amount) continue;
    const accepted = receiveMaterial(s, resource, amount);
    s.refundOverflow += amount - accepted;
  }
  if (s.refundOverflow > overflowBefore) {
    s.notice = "保管上限により一部の還元素材が失われました";
    s.noticeUntil = s.clock + 35;
  }
}
