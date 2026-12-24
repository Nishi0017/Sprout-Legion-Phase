import { skills } from "../content/skills";
import { eras, recipes } from "../content/life";
import {
  affinity,
  crops,
  fighters,
  methods,
  upgrades,
  type Species,
} from "../content/rules";
import type { State, command } from "../core/game";

type Action = Parameters<typeof command>[1];

export type Milestone = {
  kind: "discovery" | "rare" | "research" | "automation";
  title: string;
  detail: string;
  species?: Species;
};

export function discoveryMilestone(species: Species, total: number): Milestone {
  return {
    kind: species === "koi" ? "rare" : "discovery",
    title: fighters[species].name,
    detail: `${affinity[species]}属性 ・ ${fighters[species].role}　発見 ${total}/${Object.keys(fighters).length}種`,
    species,
  };
}

export function commandMilestone(
  s: State,
  action: Action,
  hadAutomation: boolean,
): Milestone | undefined {
  if (action.type === "hire" && !hadAutomation && s.stats.automationReached)
    return {
      kind: "automation",
      title: "畑の管理を自動化",
      detail: "種まき・水やり・収穫を係に任せられます",
    };
  switch (action.type) {
    case "unlockSkill":
      return {
        kind: "research",
        title: skills[action.id].name,
        detail: skills[action.id].effect,
      };
    case "frontierStudy":
      return {
        kind: "research",
        title: `継続軍団研究 Lv.${s.frontierLevel}`,
        detail: "仲間の攻撃 +1 ・ 最大HP +2",
      };
    case "research":
      return {
        kind: "research",
        title: crops[action.crop].name,
        detail: "栽培設定でこの作物を選べます",
        species: action.crop,
      };
    case "study":
      return {
        kind: "research",
        title: methods[action.method].name,
        detail: "建設と専任の係の雇用が解放されました",
      };
    case "upgrade":
      return {
        kind: "research",
        title: `${upgrades[action.key].name} ・ Lv.${s[action.key]}`,
        detail: "全体強化が反映されました",
      };
    case "advance":
      return {
        kind: "research",
        title: eras[0],
        detail: "里の施設研究と生命研究所を解放",
      };
    case "lab": {
      if (action.task !== "study") return;
      const unlocked = Object.entries(recipes)
        .filter(([, recipe]) => recipe.era === s.lab.era)
        .map(([kind]) => fighters[kind as keyof typeof recipes].name);
      return {
        kind: "research",
        title: eras[s.lab.era],
        detail: unlocked.join("・") + "の生産を解放",
      };
    }
  }
}

const captions = {
  discovery: "図鑑に初登録",
  rare: "希少種を初発見",
  research: "研究完了",
  automation: "自動化達成",
};

export function MilestoneNotice({
  item,
  art,
}: {
  item: Milestone;
  art?: string;
}) {
  return (
    <div className="milestone-notice" data-kind={item.kind}>
      <span className="milestone-icon" aria-hidden="true">
        {art ? (
          <img src={art} alt="" />
        ) : item.kind === "automation" ? (
          "✓"
        ) : (
          "◆"
        )}
      </span>
      <div>
        <span className="milestone-caption">{captions[item.kind]}</span>
        <b>{item.title}</b>
        <small>{item.detail}</small>
      </div>
    </div>
  );
}
