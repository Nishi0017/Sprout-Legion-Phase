import { stepMs } from "../content/rules";
import { useState } from "react";
import {
  eras,
  labRules,
  life,
  processing,
  products,
  recipes,
  research,
  type Life,
} from "../content/life";
import {
  dispatchBlock,
  recipeBlock,
  recipeInputs,
  type LabAction,
} from "../core/life";
import { missingAmount } from "../core/requirements";
import type { State } from "../core/game";
import { Requirements, type SupplyRoute, type Travel } from "./Requirements";

const sections = ["時代研究", "加工", "生産"] as const;
const unlocks = [
  "祭壇と召喚",
  "工房・部品加工・自動売却",
  "培養槽・培養液加工・上位レシピ",
];
const slots = [
  { key: "parts", ...processing.parts },
  { key: "fluid", ...processing.fluid },
] as const;

export function Lab({
  s,
  send,
  go,
  openByDefault,
}: {
  s: State;
  send: (a: LabAction) => void;
  go: Travel;
  openByDefault: boolean;
}) {
  const l = s.lab;
  const [tab, choose] = useState<(typeof sections)[number]>("時代研究");
  const [recipe, select] = useState<Life>("fairy");
  const act = (task: LabAction["task"]) => send({ type: "lab", task });
  const route = (place: SupplyRoute) =>
    place === "processing" ? choose("加工") : go(place);
  const selected = recipes[recipe];
  const block = recipeBlock(s, recipe);
  const departure = dispatchBlock(s);
  const hire = { resource: "gold", amount: labRules.hire } as const;
  const nextResearch = research[l.era];
  const untilResearch =
    nextResearch && l.scientist && l.points < nextResearch
      ? Math.ceil(
          (((nextResearch - l.points) * labRules.period - l.progress) *
            stepMs) /
            1000,
        )
      : 0;
  return (
    <details className="life-lab" open={openByDefault || undefined}>
      <summary>生命研究所　{eras[l.era]}</summary>
      <div
        className="economy-navigation"
        role="group"
        aria-label="生命研究所の操作"
      >
        {sections.map((name) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => choose(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {l.product && (
        <div className="economy-card lab-product">
          <h4>{life[l.product].name}</h4>
          {l.left > 0 && <p>生産中　残り {Math.ceil(l.left / 10)} 秒</p>}
          {!l.left && departure && <p>{departure}</p>}
          <button disabled={!!departure} onClick={() => act("collect")}>
            {life[l.product].name}出撃
          </button>
        </div>
      )}
      {tab === "時代研究" && (
        <div className="economy-card">
          <h4>{eras[l.era]}</h4>
          {l.scientist ? (
            <p>
              研究員 1人　{l.points} pt（{(labRules.period * stepMs) / 1000}
              秒ごとに＋1、上限 {labRules.cap}）
            </p>
          ) : (
            <>
              <Requirements s={s} needs={[hire]} />
              <button
                disabled={!!missingAmount(s, hire)}
                onClick={() => act("hire")}
              >
                住み込み研究員を雇用 {labRules.hire} G
              </button>
            </>
          )}
          {research[l.era] ? (
            <>
              <p>次の時代で解放　{unlocks[l.era]}</p>
              <Requirements
                s={s}
                needs={[{ resource: "points", amount: research[l.era] }]}
              />
              {untilResearch > 0 && (
                <p>次の研究に必要なポイントまで約 {untilResearch} 秒</p>
              )}
              <button
                disabled={l.points < research[l.era]}
                onClick={() => act("study")}
              >
                {eras[l.era + 1]}へ進む {research[l.era]} pt
              </button>
            </>
          ) : (
            <p>すべての時代を研究済み</p>
          )}
          {l.era >= 2 && (
            <button onClick={() => act("auto")}>
              倉庫素材を{labRules.keep}個残して自動売却　{l.auto ? "ON" : "OFF"}
            </button>
          )}
        </div>
      )}
      {tab === "加工" &&
        slots.map((def) => {
          const need = { resource: "stock", amount: def.cost } as const;
          const locked = l.era < def.era,
            full = l[def.key] >= labRules.cap;
          return (
            <div className="economy-card" key={def.key}>
              <h4>
                {def.name}{" "}
                <small>
                  保管 {l[def.key]}/{labRules.cap}
                </small>
              </h4>
              <Requirements s={s} needs={[need]} go={route} />
              {locked && <p>{eras[def.era]}で解放</p>}
              {full && <p>保管上限です</p>}
              <button
                disabled={locked || full || !!missingAmount(s, need)}
                onClick={() => act(def.key)}
              >
                {def.name}を加工（素材{def.cost}）
              </button>
            </div>
          );
        })}
      {tab === "生産" && (
        <div className="economy-card">
          <label className="recipe-picker">
            生産レシピ
            <select
              value={recipe}
              onChange={(e) => select(e.target.value as Life)}
            >
              {products.map((product) => (
                <option key={product} value={product}>
                  {life[product].name}（{life[product].role}）
                  {l.era < recipes[product].era ? "・未解放" : ""}
                </option>
              ))}
            </select>
          </label>
          <h4>
            {selected.site}・{life[recipe].name}
          </h4>
          <p>
            {life[recipe].role}　生産時間 {selected.ticks / 10} 秒
          </p>
          <Requirements s={s} needs={recipeInputs(recipe)} go={route} />
          {l.era < selected.era ? (
            <p>{eras[selected.era]}で解放</p>
          ) : l.product ? (
            <p>
              生産枠を「{life[l.product].name}
              」が使用中です。完成した仲間が出撃すると次の生産を始められます。
            </p>
          ) : null}
          <button disabled={!!block} onClick={() => act(recipe)}>
            {selected.site}・{life[recipe].name}（{life[recipe].role}）を生産
          </button>
        </div>
      )}
    </details>
  );
}
