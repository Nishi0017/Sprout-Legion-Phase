import { frontier, frontierBlock, frontierCost } from "../core/frontier";
import { displayGold } from "../core/gold";
import { lifetimeTicks } from "../core/allies";
import { Bestiary } from "./Bestiary";
import { EconomyStats } from "./EconomyStats";
import { labRules, processing } from "../content/life";
import { collectionFull, groundMaterials } from "../core/drops";
import { Requirements, type Travel } from "./Requirements";
import { missingAmount } from "../core/requirements";
import { Village } from "./Village";
import { useState } from "react";
import type { State, command } from "../core/game";
import {
  cartCapacity,
  stockLimit,
  holdLimit,
  upgradeCost,
} from "../core/estate";
import {
  crops,
  economy,
  upgrades,
  affinity,
  fighters,
  lastStoryWave,
  stepMs,
  waveLabel,
  type Method,
  type Species,
} from "../content/rules";

export function Economy({
  s,
  send,
  go,
  place,
  portrait,
}: {
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
  go: Travel;
  place: (method: Method) => void;
  portrait: (kind: Species) => string | undefined;
}) {
  const [tab, choose] = useState("在庫");
  const [showLab, setShowLab] = useState(false);
  const material = groundMaterials(s);
  return (
    <>
      <h2 title={s.money + " G"}>経営　{displayGold(s.money)} G</h2>
      <div className="economy-navigation" role="group" aria-label="経営の操作">
        {["在庫", "研究", "里", "図鑑", "統計"].map((name) => (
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
      {tab === "図鑑" && (
        <Bestiary
          s={s}
          portrait={portrait}
          read={(species) => send({ type: "readDiscovery", species })}
        />
      )}
      {tab === "統計" && <EconomyStats s={s} />}
      {tab === "里" && (
        <Village s={s} send={send} go={go} place={place} showLab={showLab} />
      )}
      {tab === "在庫" && (
        <>
          <div className="economy-card">
            <h3>敵素材</h3>
            <p>
              倉庫 {s.stock}/{stockLimit(s)}　運搬中 {s.cart.load}/
              {cartCapacity(s)}　未回収 {material}/{economy.buffer}
            </p>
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
            <p>戦場の未回収 {s.drops.length - material}個</p>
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
          <div className="economy-card">
            <h3>
              取り置き {s.held.length}/{holdLimit(s)}
            </h3>
            {s.unlocked.map((k) => (
              <div className="economy-card-row" key={k}>
                <span>{crops[k].name}</span>
                <b>{s.held.filter((u) => u.crop === k).length}体</b>
              </div>
            ))}
            <button onClick={() => go("reserve")}>取り置き設定へ</button>
          </div>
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
                  <p>
                    新しく迎える仲間の寿命　{(lifetimeTicks(s) * stepMs) / 1000}{" "}
                    秒
                  </p>
                )}
                {!max && <Requirements s={s} needs={[need]} sources={false} />}
                <button
                  disabled={max || !!missingAmount(s, need)}
                  onClick={() => send({ type: "upgrade", key })}
                >
                  {max ? "強化完了" : `強化 ${need.amount} G`}
                </button>
              </div>
            );
          })}
          {s.advanced && (
            <div className="economy-card">
              <h4>
                継続軍団研究 <small>Lv.{s.frontierLevel}</small>
              </h4>
              <p>仲間の攻撃 +1 ・ 最大HP +{frontier.hpPerLevel}</p>
              {s.lab.era < 3 || s.best < lastStoryWave ? (
                <ul>
                  <li>
                    未来生命工学　{s.lab.era >= 3 ? "研究済み" : "未研究"}
                  </li>
                  <li>
                    Wave {waveLabel(lastStoryWave)}　
                    {s.best >= lastStoryWave ? "攻略済み" : "未攻略"}
                  </li>
                </ul>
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
                : "Wave 1-3攻略とマッシュ研究で里に進めます。"}
            </p>
            <button
              onClick={() => {
                choose("里");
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
