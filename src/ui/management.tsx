import { collectorHelp, jobHelp } from "../content/help";
import { factoryKinds } from "../content/factories";
import { factoryWorkerUnlocked } from "../core/factories";
import { Automation } from "./Automation";
import { guidance } from "../core/tutorial";
import {
  activeCarts,
  beds,
  buildCost,
  collectorCost,
  residents,
} from "../core/estate";
import { useState } from "react";
import { crops, type Crop } from "../content/rules";
import { facilityJob, hireCost, jobName } from "../core/workers";
import { displayGold } from "../core/gold";
import type { State, Job, command } from "../core/game";

type Props = { s: State; send: (a: Parameters<typeof command>[1]) => void };
export function Staff({
  s,
  send,
  buildHouse,
}: Props & { buildHouse: () => void }) {
  const roles: Job[] = [
    "farmer",
    ...s.studies,
    ...factoryKinds.filter((kind) => factoryWorkerUnlocked(s, kind)),
  ];
  return (
    <>
      <h2>
        住宅　{residents(s)} / {beds(s)} 人
      </h2>
      {!beds(s) && (
        <div className="row">
          <span>雇用には住宅が必要です</span>
          <button onClick={buildHouse}>
            住宅を建てる {displayGold(buildCost(s, "house"))} G
          </button>
        </div>
      )}
      {guidance(s)?.target === "staff" && (
        <p className="lesson">畑の管理人に種まき・水やり・収穫を任せよう。</p>
      )}
      {s.tutorial === "done" && s.workers.length === 1 && (
        <p className="lesson">
          初勝利・雇用達成！ 次は「経営」のスキルツリーで生産の枝を広げよう。
        </p>
      )}
      <Automation s={s} send={send} />
      {roles.map((job) => (
        <div className="row" key={job}>
          <span>
            {jobName(job)}{" "}
            <small>× {s.workers.filter((w) => w.job === job).length}</small>
          </span>
          <button
            disabled={residents(s) >= beds(s)}
            className={
              job === "farmer" && guidance(s)?.target === "staff"
                ? "suggest"
                : undefined
            }
            data-tip={jobHelp[job]}
            aria-label={jobName(job) + "を雇用"}
            onClick={() => send({ type: "hire", job })}
          >
            雇用 {displayGold(hireCost(s, job))} G
          </button>
        </div>
      ))}
      <div className="row">
        <span>
          回収係 <small>台車に専任・住宅1枠</small>
        </span>
        <button
          disabled={residents(s) >= beds(s)}
          data-tip={collectorHelp}
          onClick={() => send({ type: "hireCollector" })}
        >
          回収係を雇用 {displayGold(collectorCost(s))} G
        </button>
      </div>
      {activeCarts(s).map((cart, index) => (
        <div className="row" key={index}>
          <span>
            回収係 {index + 1}　
            {cart.load
              ? `積載 ${cart.load} 個`
              : cart.target !== undefined
                ? "素材へ移動"
                : "待機・帰還"}
          </span>
          <button
            aria-label={index ? `回収係 ${index + 1}を解雇` : "回収係を解雇"}
            onClick={() => send({ type: "fireCollector", index })}
          >
            解雇
          </button>
        </div>
      ))}
      {!!beds(s) && residents(s) >= beds(s) && <p>住宅が満員です</p>}
      {s.workers.length > 0 && (
        <h3>
          勤務中 <small>解雇時の返金なし</small>
        </h3>
      )}
      {s.workers.map((w) => (
        <div className="row" key={w.id}>
          <span>
            {jobName(w.job)}
            <br />
            <small>
              {w.blocked ||
                (w.target === null
                  ? "待機中"
                  : facilityJob(w.job)
                    ? w.work
                      ? "作業中"
                      : "移動中"
                    : "畑 " +
                      (w.target + 1) +
                      (w.work ? " で作業中" : " へ移動中"))}
            </small>
          </span>
          <button
            aria-label={jobName(w.job) + "を解雇"}
            onClick={() => send({ type: "fire", id: w.id })}
          >
            解雇
          </button>
        </div>
      ))}
    </>
  );
}
export function Plans({
  s,
  send,
  selectOnMap,
  showSkills,
}: Props & { selectOnMap: (crop: Crop) => void; showSkills: () => void }) {
  const [kind, select] = useState<Crop>("slime");
  return (
    <>
      <h2>栽培指定</h2>
      {(Object.keys(crops) as Crop[]).map((k) => {
        const def = crops[k],
          known = s.unlocked.includes(k);
        return (
          <div key={k} className="row">
            <span>
              {def.name} <small>{def.role}</small>
              <br />
              <small>
                種 {def.price} G ・ {def.grow / 10}秒
              </small>
            </span>
            <button
              aria-label={def.name + (known ? "を選択" : "を研究")}
              aria-pressed={known && kind === k}
              onClick={() => {
                if (!known) showSkills();
                if (s.unlocked.includes(k)) {
                  select(k);
                }
              }}
            >
              {known ? (kind === k ? "選択中" : "選択") : "スキルツリーへ"}
            </button>
          </div>
        );
      })}
      <h3>
        次に植える種　<small>{crops[kind].name}</small>
      </h3>
      <p>農場マップで範囲を選びます。育成中の作物はそのままです。</p>
      <div className="row">
        <button onClick={() => selectOnMap(kind)}>
          マップで栽培範囲を指定
        </button>
        <button
          onClick={() =>
            send({ type: "plan", crop: kind, from: 0, to: 0, all: true })
          }
        >
          全畑に指定
        </button>
      </div>
    </>
  );
}
