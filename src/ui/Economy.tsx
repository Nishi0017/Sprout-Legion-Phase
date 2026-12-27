import { Factories } from "./Factories";
import type { FactoryKind } from "../content/factories";
import { MaterialSales } from "./Logistics";
import { freeIngredient } from "../core/allocation";
import { Mines } from "./Mines";
import { SkillTree } from "./SkillTree";
import { hasSkill } from "../core/skills";
import {
  allyAttack,
  frontier,
  frontierBlock,
  frontierCost,
  frontierLimit,
} from "../core/frontier";
import { displayGold } from "../core/gold";
import { lifetimeBonus } from "../core/allies";
import { Bestiary } from "./Bestiary";
import { EconomyStats } from "./EconomyStats";
import { labRules, processing } from "../content/life";
import { groundMaterials } from "../core/drops";
import { Requirements, type Travel } from "./Requirements";
import { missingAmount } from "../core/requirements";
import { Village } from "./Village";
import { useState } from "react";
import type { State, command } from "../core/game";
import {
  cartCapacity,
  collectorCount,
  transitMaterials,
  upgradeCost,
} from "../core/estate";
import {
  crops,
  economy,
  fieldCapacity,
  upgrades,
  affinity,
  fighters,
  type Method,
  type Species,
} from "../content/rules";

export function Economy({
  s,
  send,
  go,
  place,
  portrait,
  renown,
  staff,
  onlyTile,
  tab,
  choose,
  showTabs,
}: {
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
  go: Travel;
  place: (method: Method | "mine" | FactoryKind) => void;
  portrait: (kind: Species) => string | undefined;
  tab: string;
  choose: (tab: string) => void;
  showTabs?: boolean;
  onlyTile?: number;
  renown: () => void;
  staff: () => void;
}) {
  const [showLab, setShowLab] = useState(false);
  const material = groundMaterials(s);
  const sale = freeIngredient(s, "stock");
  const studyBlock = tab === "研究" && s.advanced ? frontierBlock(s) : "";
  return (
    <>
      {showTabs && (
        <div
          className="economy-navigation"
          role="group"
          aria-label="経営の操作"
        >
          {["在庫", "研究", "里", "統計", "採掘所", "生産施設"].map((name) => (
            <button
              key={name}
              aria-pressed={tab === name}
              onClick={() => {
                choose(name);
                setShowLab(false);
              }}
            >
              {name}
              {name === "図鑑" && s.stats.unreadDiscoveries.length > 0 && (
                <span className="catalog-dot" aria-hidden="true" />
              )}
            </button>
          ))}
          <button onClick={renown}>永続強化</button>
        </div>
      )}
      {tab === "スキルツリー" && (
        <SkillTree s={s} unlock={(id) => send({ type: "unlockSkill", id })} />
      )}
      {tab === "図鑑" && (
        <Bestiary
          s={s}
          portrait={portrait}
          read={(species) => send({ type: "readDiscovery", species })}
        />
      )}
      {tab === "生産施設" && (
        <Factories
          onlyTile={onlyTile}
          s={s}
          send={send}
          place={place}
          staff={staff}
        />
      )}
      {tab === "採掘所" && (
        <Mines onlyTile={onlyTile} s={s} build={() => place("mine")} />
      )}
      {tab === "統計" && <EconomyStats s={s} />}
      {tab === "里" && (
        <Village
          onlyTile={onlyTile}
          s={s}
          send={send}
          go={(route) => {
            if (route === "processing" && onlyTile === undefined)
              choose("生産施設");
            else go(route);
          }}
          place={place}
          showLab={showLab}
          showSkills={() => choose("スキルツリー")}
        />
      )}
      {tab === "在庫" && (
        <>
          <div className="economy-card">
            <h3>敵素材</h3>
            <p>
              倉庫 {s.stock}（上限なし）　運搬中 {transitMaterials(s)}/
              {cartCapacity(s) * collectorCount(s)}　未回収 {material}/
              {fieldCapacity(s.wave)}
            </p>
            {s.discardedMaterials > 0 && (
              <p>戦場の上限・期限切れで失った素材 {s.discardedMaterials}個</p>
            )}
            {s.refundOverflow > 0 && (
              <p>保管上限で失った還元素材 {s.refundOverflow}個</p>
            )}
            <div className="economy-navigation">
              <button onClick={() => go("battle")}>戦場へ</button>
              <button disabled={!sale} onClick={() => send({ type: "sell" })}>
                倉庫素材を売却 ＋
                {displayGold(BigInt(sale) * BigInt(economy.sale))} G
              </button>
            </div>
          </div>
          <MaterialSales s={s} send={send} />
          <div className="economy-card">
            <h3>魂</h3>
            <p>戦闘で仲間が倒れると自動で記録されます。</p>
            {(Object.keys(fighters) as Species[])
              .filter((k) => s.souls[k] > 0)
              .map((k) => (
                <div className="economy-card-row" key={k}>
                  <span>{fighters[k].name}</span>
                  <b>{s.souls[k]}個</b>
                </div>
              ))}
          </div>
          {s.advanced && (
            <div className="economy-card">
              <h3>加工品</h3>
              <p>
                餌 {s.feed}個　釣具 {s.gear}個
              </p>
              {s.lab.era >= processing.parts.era && (
                <p>
                  部品 {s.lab.parts}個　培養液 {s.lab.fluid}個
                </p>
              )}
            </div>
          )}
        </>
      )}
      {tab === "研究" && (
        <>
          <h3>全体強化</h3>
          {(["power", "longevity", "haul"] as const).map((key) => {
            const max = s[key] >= economy.maxLevel;
            const need = {
              resource: "gold",
              amount: upgradeCost(s, key),
            } as const;
            return (
              <div className="economy-card" key={key}>
                <h4>
                  {upgrades[key].name}{" "}
                  <small>
                    Lv.{s[key]}/{economy.maxLevel}
                  </small>
                </h4>
                {key === "haul" && <p>現在の積載量　{cartCapacity(s)}個</p>}
                {key === "longevity" && (
                  <p>新しく迎える仲間の寿命に +{lifetimeBonus(s)} 秒</p>
                )}
                {!max && <Requirements s={s} needs={[need]} sources={false} />}
                <button
                  disabled={max || !!missingAmount(s, need)}
                  onClick={() => send({ type: "upgrade", key })}
                >
                  {max ? "強化完了" : `強化 ${displayGold(need.amount)} G`}
                </button>
              </div>
            );
          })}
          {s.advanced && (
            <div className="economy-card">
              <h4>
                継続軍団研究 <small>Lv.{s.frontierLevel}</small>
              </h4>
              <p>能力上限までは仲間の攻撃と最大HPが毎段階およそ2倍</p>
              {!hasSkill(s, "frontier") ? (
                <button onClick={() => choose("スキルツリー")}>
                  解放条件をスキルツリーで確認
                </button>
              ) : (
                <>
                  <p>
                    研究ポイント {s.lab.points} / 必要 {frontier.pointCost} pt
                  </p>
                  {studyBlock && (
                    <p className="economy-warning">{studyBlock}</p>
                  )}
                  <button
                    disabled={!!studyBlock}
                    onClick={() => send({ type: "frontierStudy" })}
                  >
                    {frontierLimit(s)
                      ? "継続軍団研究"
                      : `研究 ${displayGold(frontierCost(s))} G`}
                  </button>
                </>
              )}
            </div>
          )}
          <div className="economy-card">
            <h4>時代研究と施設</h4>
            <p>
              {s.advanced
                ? "研究ポイントで時代を進め、新しい加工・生産方法を解放します。"
                : "生産・討伐の実績で里を解放します。"}
            </p>
            <button
              onClick={() => {
                choose(s.advanced ? "里" : "スキルツリー");
                setShowLab(s.advanced);
              }}
            >
              {s.advanced ? "生命研究所へ" : "里の解放条件へ"}
            </button>
          </div>
          <p>
            火 → 草 → 水 → 火
            の順で有利。攻撃は有利で1.5倍、不利で0.75倍です。等倍攻撃には恒常強化を反映し、支援・秘薬は戦闘中に適用されます。
          </p>
          {s.unlocked.map((k) => (
            <div key={k} className="row">
              {crops[k].name}　{affinity[k]}　等倍攻撃 {allyAttack(s, k)}
            </div>
          ))}
        </>
      )}
    </>
  );
}
