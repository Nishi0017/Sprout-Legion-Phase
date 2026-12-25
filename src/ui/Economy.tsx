import { SkillTree } from "./SkillTree";
import { hasSkill } from "../core/skills";
import { frontier, frontierBlock, frontierCost } from "../core/frontier";
import { displayGold } from "../core/gold";
import { lifetimeBonus } from "../core/allies";
import { Bestiary } from "./Bestiary";
import { EconomyStats } from "./EconomyStats";
import { labRules, processing } from "../content/life";
import { collectionFull, groundMaterials } from "../core/drops";
import { Requirements, type Travel } from "./Requirements";
import { missingAmount } from "../core/requirements";
import { Village } from "./Village";
import { useState } from "react";
import type { State, command } from "../core/game";
import { cartCapacity, stockLimit, upgradeCost } from "../core/estate";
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
  initialTab = "在庫",
}: {
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
  go: Travel;
  place: (method: Method) => void;
  portrait: (kind: Species) => string | undefined;
  initialTab?: string;
}) {
  const [tab, choose] = useState(initialTab);
  const [showLab, setShowLab] = useState(false);
  const material = groundMaterials(s);
  return (
    <>
      <h2 title={s.money + " G"}>経営　{displayGold(s.money)} G</h2>
      <div className="economy-navigation" role="group" aria-label="経営の操作">
        {["在庫", "スキルツリー", "研究", "里", "図鑑", "統計"].map((name) => (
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
      </div>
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
      {tab === "統計" && <EconomyStats s={s} />}
      {tab === "里" && (
        <Village
          s={s}
          send={send}
          go={go}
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
              倉庫 {s.stock}/{stockLimit(s)}　運搬中 {s.cart.load}/
              {cartCapacity(s)}　未回収 {material}/{fieldCapacity(s.wave)}
            </p>
            {s.discardedMaterials > 0 && (
              <p>満杯・期限切れで失った素材 {s.discardedMaterials}個</p>
            )}
            {collectionFull(s) && (
              <p className="economy-warning">
                倉庫満杯。売却・加工・倉庫増設で回収を再開できます。
              </p>
            )}
            {s.lab.auto && (
              <p>自動売却中。倉庫の素材を{labRules.keep}個残します。</p>
            )}
            <div className="economy-navigation">
              <button onClick={() => go("battle")}>戦場へ</button>
              <button
                disabled={!s.stock}
                onClick={() => send({ type: "sell" })}
              >
                倉庫素材を売却 ＋{s.stock * economy.sale} G
              </button>
            </div>
          </div>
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
              <p>仲間の攻撃と最大HPが毎段階およそ2倍</p>
              {!hasSkill(s, "frontier") ? (
                <button onClick={() => choose("スキルツリー")}>
                  解放条件をスキルツリーで確認
                </button>
              ) : (
                <>
                  <p>
                    研究ポイント {s.lab.points} / 必要 {frontier.pointCost} pt
                  </p>
                  {frontierBlock(s) && (
                    <p className="economy-warning">{frontierBlock(s)}</p>
                  )}
                  <button
                    disabled={!!frontierBlock(s)}
                    onClick={() => send({ type: "frontierStudy" })}
                  >
                    研究 {displayGold(frontierCost(s))} G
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
            火 → 草 → 水 → 火 の順で有利。攻撃は有利で1.5倍、不利で0.75倍です。
          </p>
          {s.unlocked.map((k) => (
            <div key={k} className="row">
              {crops[k].name}　{affinity[k]}　攻撃{" "}
              {crops[k].damage + s.power + s.frontierLevel}
            </div>
          ))}
        </>
      )}
    </>
  );
}
