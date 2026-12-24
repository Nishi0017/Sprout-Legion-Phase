import { displayGold } from "../core/gold";
import type { State } from "../core/game";
import {
  available,
  missingAmount,
  type Requirement,
  type Resource,
} from "../core/requirements";

export type SupplyRoute = "battle" | "reserve" | "processing";
export type Travel = (place: Exclude<SupplyRoute, "processing">) => void;

const resources: Record<
  Resource,
  { name: string; unit: string; source: string; route?: SupplyRoute }
> = {
  gold: { name: "資金", unit: " G", source: "敵を倒す・倉庫の素材を売る" },
  stock: {
    name: "敵素材",
    unit: "個",
    source: "戦場で敵を倒し、落とした素材を回収",
    route: "battle",
  },
  points: {
    name: "研究ポイント",
    unit: " pt",
    source: "生命研究所の研究員が時間経過で生産",
  },
  parts: {
    name: "部品",
    unit: "個",
    source: "生命研究所の「加工」で敵素材から作る",
    route: "processing",
  },
  fluid: {
    name: "培養液",
    unit: "個",
    source: "生命研究所の「加工」で敵素材から作る",
    route: "processing",
  },
  feed: {
    name: "餌",
    unit: "個",
    source: "里の「餌・釣具の加工」で敵素材から作る",
  },
  gear: {
    name: "釣具",
    unit: "個",
    source: "里の「餌・釣具の加工」で敵素材から作る",
  },
  slime: {
    name: "取り置きスライム",
    unit: "体",
    source: "建設モードで畑の取り置き目標を上げて収穫",
    route: "reserve",
  },
  mash: {
    name: "取り置きマッシュ",
    unit: "体",
    source: "マッシュの畑で取り置き目標を上げて収穫",
    route: "reserve",
  },
  slimeSoul: {
    name: "スライム魂",
    unit: "個",
    source: "戦闘で倒れた味方スライムの魂を回収",
    route: "battle",
  },
};

const routeLabel: Record<SupplyRoute, string> = {
  battle: "戦場へ",
  reserve: "取り置き設定へ",
  processing: "加工へ",
};

export function Requirements({
  s,
  needs,
  go,
  sources = true,
}: {
  s: State;
  needs: Requirement[];
  go?: (place: SupplyRoute) => void;
  sources?: boolean;
}) {
  if (!needs.length) return null;
  const links = new Set<SupplyRoute>();
  return (
    <dl className="requirements" aria-label="必要な資源">
      {needs.map((input) => {
        const { name, unit, source, route } = resources[input.resource];
        const missing = missingAmount(s, input);
        const link =
          sources && missing > 0 && route && go && !links.has(route)
            ? route
            : null;
        if (link) links.add(link);
        return (
          <div className="requirement" key={input.resource}>
            <dt>{name}</dt>
            <dd>
              <span>
                所持{" "}
                {input.resource === "gold"
                  ? displayGold(s.money)
                  : available(s, input.resource)}
                {unit} / 必要 {input.amount}
                {unit}
                {!!input.reserve && (
                  <>
                    {" "}
                    ＋予備{input.reserve}
                    {unit}
                  </>
                )}
              </span>
              {missing > 0 && (
                <strong>
                  不足 {missing}
                  {unit}
                </strong>
              )}
              {sources && <small>{source}</small>}
              {link && go && (
                <button type="button" onClick={() => go(link)}>
                  {routeLabel[link]}
                </button>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
