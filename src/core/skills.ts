import { freeIngredient } from "./allocation";
import { preserveAllyWounds } from "./renown";
import { enemies } from "../content/enemies";
import { eras } from "../content/life";
import { fighters, special } from "../content/rules";
import { skills, type SkillId } from "../content/skills";
import type { State } from "./game";
import { goldValue } from "./gold";
import { funds } from "./statistics";

export function hasSkill(s: State, id: SkillId): boolean {
  if (id === "farm") return true;
  if (id === "mash" || id === "thorn") return s.unlocked.includes(id);
  if (id === "village") return s.advanced;
  if (special(id)) return s.studies.includes(id);
  if (id === "frontier" && s.frontierLevel > 0) return true;
  return s.skills.includes(id);
}

export function skillGoals(s: State, id: SkillId) {
  return skills[id].goals.map((goal) => {
    if ("produce" in goal)
      return {
        label: fighters[goal.produce].name + "を生産",
        count: s.stats.produced[goal.produce] ?? 0,
        need: goal.count,
      };
    if ("defeat" in goal)
      return {
        label: enemies[goal.defeat].name + "を討伐",
        count: s.stats.enemyKills[goal.defeat] ?? 0,
        need: goal.count,
      };
    return {
      label: eras[goal.era] + "に到達",
      count: Number(s.lab.era >= goal.era),
      need: 1,
    };
  });
}

export function skillBlock(s: State, id: SkillId) {
  if (!Object.hasOwn(skills, id)) return "スキルを確認してください";
  if (hasSkill(s, id)) return "解放済みです";
  const def = skills[id];
  const parent = def.parents.find((key) => !hasSkill(s, key));
  if (parent) return skills[parent].name + "を先に解放してください";
  const goal = skillGoals(s, id).find(({ count, need }) => count < need);
  if (goal) return `${goal.label} ${goal.count}/${goal.need}`;
  if (goldValue(s.money) < def.cost) return "研究資金が不足しています";
  if (
    def.soul &&
    (def.soul.species === "slime"
      ? freeIngredient(s, "slimeSoul")
      : s.souls[def.soul.species]) < def.soul.count
  )
    return fighters[def.soul.species].name + "の魂が不足しています";
  return "";
}

export function unlockSkill(s: State, id: SkillId) {
  const error = skillBlock(s, id);
  if (error) return error;
  const { cost, soul } = skills[id];
  funds(s, "research", cost);
  if (soul) s.souls[soul.species] -= soul.count;
  if (id === "mash" || id === "thorn") s.unlocked.push(id);
  else if (id === "village") s.advanced = true;
  else if (special(id)) s.studies.push(id);
  else if (id === "slimeGuard") preserveAllyWounds(s, () => s.skills.push(id));
  else s.skills.push(id);
  return "";
}
