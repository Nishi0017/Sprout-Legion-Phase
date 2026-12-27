import { discountedCost } from "../core/renown";
import { displayGold as formatHireGold } from "../core/gold";
import { stepMs } from "../content/rules";
import {
  eras,
  labRules,
  life,
  processing,
  products,
  recipes,
  research,
} from "../content/life";
import { factories, factoryKinds } from "../content/factories";
import { factoryBuildEra } from "../core/factories";
import { dispatchBlock, type LabAction } from "../core/life";
import { missingAmount } from "../core/requirements";
import type { State, command } from "../core/game";
import { Requirements } from "./Requirements";

function unlocks(era: number) {
  return [
    ...factoryKinds
      .filter((kind) => factoryBuildEra(kind) === era)
      .map((kind) => factories[kind].name),
    ...products
      .filter((id) => recipes[id].era === era)
      .map((id) => life[id].name),
    ...Object.values(processing)
      .filter((recipe) => recipe.era === era)
      .map((recipe) => recipe.name + "レシピ"),
    ...factoryKinds
      .filter(
        (kind) => factoryBuildEra(kind) < era && factories[kind].era === era,
      )
      .map((kind) => factories[kind].job),
  ].join("・");
}

export function Lab({
  s,
  send,
  openByDefault,
}: {
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
  openByDefault: boolean;
}) {
  const l = s.lab;
  const act = (task: LabAction["task"]) => send({ type: "lab", task });
  const departure = dispatchBlock(s);
  const hire = {
    resource: "gold",
    amount: discountedCost(s, labRules.hire, "hire"),
  } as const;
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
      <p>新規生産・加工は「経営 → 生産施設」から行います。</p>
      {l.product && (
        <div className="economy-card lab-product">
          <h4>旧生産枠・{life[l.product].name}</h4>
          {l.left > 0 && <p>生産中　残り {Math.ceil(l.left / 10)} 秒</p>}
          {!l.left && departure && <p>{departure}</p>}
          <button disabled={!!departure} onClick={() => act("collect")}>
            {life[l.product].name}出撃
          </button>
        </div>
      )}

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
              住み込み研究員を雇用 {formatHireGold(hire.amount)} G
            </button>
          </>
        )}
        {research[l.era] ? (
          <>
            <p>次の時代で解放　{unlocks(l.era + 1)}</p>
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
            倉庫素材を{s.logistics.minimum.stock ?? 0}個残して自動売却　
            {l.auto ? "ON" : "OFF"}
          </button>
        )}
      </div>
    </details>
  );
}
