import { useState } from "react";
import { eras, labRules, recipes, type Life } from "../content/life";
import {
  affinity,
  crops,
  fighters,
  methods,
  stepMs,
  villageRules,
  waveLabel,
  type Crop,
  type Method,
  type Species,
} from "../content/rules";
import type { State } from "../core/game";
import { recipeInputs } from "../core/life";
import { lifetimeTicks } from "../core/allies";
import { Requirements } from "./Requirements";

const species = Object.keys(fighters) as Species[];
const fields = {
  boar: ["ranch", "取り置きマッシュを親にし、餌で育てる"],
  turtle: ["pond", "稚体を購入し、餌で育てる"],
  fin: ["pier", "釣具を使って釣る"],
  koi: ["pier", `釣具を使って釣る（出現率 ${villageRules.rare}%）`],
} satisfies Record<string, [Method, string]>;

function acquisition(kind: Species) {
  if (Object.hasOwn(crops, kind)) {
    const crop = kind as Crop;
    const price = crops[crop].research;
    return {
      source: "畑で栽培",
      condition: price ? `作物研究 ${price} Gで解放` : "最初から栽培可能",
      action: `種 ${crops[crop].price} G。水やりから ${(crops[crop].grow * stepMs) / 1000} 秒で収穫可能（畑Lv.1）。`,
    };
  }
  if (Object.hasOwn(fields, kind)) {
    const [method, action] = fields[kind as keyof typeof fields];
    return {
      source: methods[method].name,
      condition: `Wave ${waveLabel(villageRules.wave)}攻略・マッシュ研究で里へ昇格し、${methods[method].name}を研究 ${methods[method].research} G。建設 ${methods[method].cost} G。`,
      action,
    };
  }
  const recipe = recipes[kind as Life];
  return {
    source: `生命研究所・${recipe.site}`,
    condition: `里の生命研究所で研究員を雇用し、「${eras[recipe.era]}」に到達。`,
    action: `生産時間 ${(recipe.ticks * stepMs) / 1000} 秒。`,
  };
}

const abilities: Partial<Record<Species, string>> = {
  mash: "前線で敵の攻撃を引き受ける。",
  turtle: "前線で敵の攻撃を引き受ける。",
  fairy: `範囲内の傷ついた味方を ${labRules.heal} HP回復。`,
  queen: `範囲内の傷ついた味方を ${labRules.heal} HP回復。`,
  forge: `前線にいる間、味方の攻撃力 +${labRules.boost}。`,
  mist: `前線にいる間、敵が味方に与える基礎ダメージ −${labRules.weak}。`,
};

export function Bestiary({
  s,
  portrait,
  read,
}: {
  s: State;
  portrait: (kind: Species) => string | undefined;
  read: (kind: Species) => void;
}) {
  const [foundOnly, setFoundOnly] = useState(false);
  return (
    <section aria-label="モンスター図鑑" className="records">
      <div className="records-heading">
        <h3>モンスター図鑑</h3>
        <span>
          発見 {s.stats.discovered.length}/{species.length} 種
        </span>
      </div>
      <progress
        className="catalog-progress"
        aria-label="図鑑の発見数"
        value={s.stats.discovered.length}
        max={species.length}
      />
      <p>能力は基礎値です。名前を開くと入手条件を確認できます。</p>
      <label className="catalog-filter">
        <input
          type="checkbox"
          checked={foundOnly}
          onChange={(e) => setFoundOnly(e.target.checked)}
        />
        発見済みのみ表示
      </label>
      {foundOnly && !s.stats.discovered.length && (
        <p>仲間を生産すると図鑑に記録されます。</p>
      )}
      {species.map((kind) => {
        const discovered = s.stats.discovered.includes(kind);
        const unread = s.stats.unreadDiscoveries.includes(kind);
        if (foundOnly && !discovered) return null;
        const art = portrait(kind);
        if (!discovered)
          return (
            <article
              className="economy-card catalog-card catalog-hidden"
              key={kind}
              aria-label="未発見"
            >
              {art && (
                <span className="catalog-silhouette">
                  <img src={art} alt="" />
                </span>
              )}
              <span>未発見</span>
            </article>
          );
        const fighter = fighters[kind];
        const access = acquisition(kind);
        return (
          <article
            className="economy-card catalog-card"
            key={kind}
            aria-label={fighter.name}
          >
            <details
              onToggle={(event) => {
                if (unread && event.currentTarget.open) read(kind);
              }}
            >
              <summary>
                {art && <img src={art} alt="" />}
                <span>
                  <b>{fighter.name}</b>
                  {unread && <span className="catalog-new">NEW</span>}
                  <small>
                    {fighter.role} ・ {affinity[kind]}属性
                  </small>
                </span>
                <span className="catalog-state">発見済み</span>
              </summary>
              <p>
                <b>{access.source}</b>　{access.condition}
              </p>
              <p>{access.action}</p>
              {Object.hasOwn(recipes, kind) && (
                <Requirements
                  s={s}
                  needs={recipeInputs(kind as Life)}
                  sources={false}
                />
              )}
              {abilities[kind] && <p>{abilities[kind]}</p>}
              <p>
                寿命 {(lifetimeTicks(s) * stepMs) / 1000} 秒 ・ 生産{" "}
                {s.stats.produced[kind] ?? 0} 体 ・ 討伐{" "}
                {s.stats.kills[kind] ?? 0} 体
              </p>
            </details>
            <dl className="catalog-metrics">
              <div>
                <dt>HP</dt>
                <dd>{fighter.hp}</dd>
              </div>
              <div>
                <dt>攻撃</dt>
                <dd>{fighter.damage}</dd>
              </div>
              <div>
                <dt>射程</dt>
                <dd>{fighter.range}</dd>
              </div>
              <div>
                <dt>攻撃間隔</dt>
                <dd>{(fighter.interval * stepMs) / 1000}秒</dd>
              </div>
            </dl>
          </article>
        );
      })}
    </section>
  );
}
