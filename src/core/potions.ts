import { potions, type Potion } from "../content/potions";

export function shop() {
  return {
    medals: 0,
    owned: {} as Partial<Record<Potion, number>>,
    purchased: {} as Partial<Record<Potion, number>>,
    used: {} as Partial<Record<Potion, number>>,
    expires: {} as Partial<Record<Potion, number>>,
    productionCarry: 0,
    researchCarry: 0,
    bountyCarry: 0,
  };
}
type Shop = ReturnType<typeof shop>;

export function buyPotion(s: Shop, id: Potion) {
  if (!Object.hasOwn(potions, id)) return "アイテムを確認してください";
  const { price } = potions[id];
  if (s.medals < price) return "芽吹きメダルが不足しています";
  s.medals -= price;
  s.owned[id] = (s.owned[id] ?? 0) + 1;
  s.purchased[id] = (s.purchased[id] ?? 0) + 1;
  return "";
}

export function usePotion(s: Shop, id: Potion, now: number) {
  if (!Object.hasOwn(potions, id)) return "アイテムを確認してください";
  const count = s.owned[id] ?? 0;
  if (!count) return "この秘薬を所持していません";
  const expires = Math.max(s.expires[id] ?? 0, now) + potions[id].durationMs;
  if (!Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(expires))
    return "効果時間を設定できません";
  s.owned[id] = count - 1;
  s.used[id] = (s.used[id] ?? 0) + 1;
  s.expires[id] = expires;
  return "";
}

export function boost(s: Shop, id: Potion, now: number) {
  return now < (s.expires[id] ?? 0) ? potions[id].percent : 0;
}

export function productionSteps(s: Shop, now: number, passive = 0) {
  const percent = boost(s, "harvest", now) + passive;
  if (!percent) return 1;
  const total = s.productionCarry + percent;
  s.productionCarry = total % 100;
  return 1 + Math.floor(total / 100);
}
