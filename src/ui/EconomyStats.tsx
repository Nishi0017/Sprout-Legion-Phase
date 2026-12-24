import { displayGold, goldValue } from "../core/gold";
import { useEffect, useState } from "react";
import { labRules } from "../content/life";
import {
  buildings,
  economy,
  fighters,
  jobs,
  methods,
  special,
  type Species,
} from "../content/rules";
import { collectionFull } from "../core/drops";
import { active, cartCapacity, point, stockLimit } from "../core/estate";
import type { State } from "../core/game";
import {
  expenseKinds,
  incomeKinds,
  recentActivity,
  recentSeconds,
} from "../core/statistics";
import { shortage } from "../core/village";

const incomeNames = {
  bounty: "討伐報酬",
  bonus: "初攻略報酬",
  sale: "素材売却",
};
const expenseNames = {
  seed: "種・稚体",
  hire: "雇用",
  research: "研究・強化",
  construction: "建設・改築",
  land: "土地拡張",
};
const species = Object.keys(fighters) as Species[];

function sumFunds(values: string[]) {
  return values.reduce((total, value) => total + goldValue(value), 0n);
}

function Row({ title, value }: { title: string; value: string }) {
  return (
    <div className="economy-card-row">
      <dt>{title}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Balance({ income, expense }: { income: string; expense: string }) {
  const net = goldValue(income) - goldValue(expense);
  return (
    <dl className="catalog-metrics balance">
      <div>
        <dt>収入</dt>
        <dd>{displayGold(income)} G</dd>
      </div>
      <div>
        <dt>支出</dt>
        <dd>{displayGold(expense)} G</dd>
      </div>
      <div>
        <dt>差引</dt>
        <dd>
          {net > 0n ? "+" : ""}
          {displayGold(net)} G
        </dd>
      </div>
    </dl>
  );
}

function Operations({ s }: { s: State }) {
  const carts = s.cart;
  const cartState = !s.collector
    ? "未雇用"
    : collectionFull(s)
      ? "倉庫満杯・回収停止"
      : carts.load
        ? "運搬中"
        : carts.field || carts.progress || carts.tile !== economy.exit
          ? "移動中"
          : "待機中";
  return (
    <section className="economy-card" aria-label="稼働状況">
      <h4>稼働状況</h4>
      <dl>
        <Row
          title="畑"
          value={`成長中 ${s.plots.filter((p) => p.stage === "wet").length} / 収穫可 ${s.plots.filter((p) => p.stage === "ready").length} / 全 ${s.plots.length}`}
        />
        <Row
          title="出撃中"
          value={`${s.units.length}/${active(s)} 体 ・ 出撃待ち ${s.queue.length} 体`}
        />
        <Row title="倉庫" value={`${s.stock}/${stockLimit(s)} 個`} />
        <Row
          title="回収係"
          value={`${cartState} ・ 積載 ${carts.load}/${cartCapacity(s)}`}
        />
        {!s.workers.length && <Row title="農作業・施設の係" value="未雇用" />}
        {s.workers.map((w) => (
          <Row
            key={w.id}
            title={special(w.job) ? methods[w.job].job : jobs[w.job].name}
            value={
              w.progress || w.route.length
                ? "移動中"
                : w.work
                  ? "作業中"
                  : w.blocked || "待機中"
            }
          />
        ))}
        {s.sites.map((b) => {
          const batch = b.batch;
          if (!batch) return null;
          const [x, y] = point(b.tile);
          const status = batch.remaining
            ? "生産中"
            : batch.paused
              ? "自動作業停止"
              : shortage(s, b) ||
                (batch.ready.length
                  ? `出撃可 ${batch.ready.length} 体`
                  : "作業待ち");
          return (
            <Row
              key={b.tile}
              title={`${buildings[b.kind].name}（${x + 1}, ${y + 1}）`}
              value={status}
            />
          );
        })}
        {s.advanced && (
          <Row
            title="生命研究所"
            value={
              s.lab.product
                ? `${fighters[s.lab.product].name} ・ ${s.lab.left ? "生産中" : "完成"}`
                : s.lab.scientist
                  ? `研究ポイント ${s.lab.points}/${labRules.cap}`
                  : "研究員未雇用"
            }
          />
        )}
      </dl>
    </section>
  );
}

export function EconomyStats({ s }: { s: State }) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => refresh((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const { income, expense, produced, kills, startedAt } = s.stats;
  const recent = recentActivity(s);
  const producedTotal = Object.values(produced).reduce(
    (count, n) => count + n,
    0,
  );
  const killTotal = Object.values(kills).reduce((count, n) => count + n, 0);
  return (
    <section aria-label="経営統計" className="records">
      <div className="records-heading">
        <h3>経営統計</h3>
      </div>
      {startedAt !== null && <p>旧セーブの移行以降の記録です。</p>}
      <section className="economy-card" aria-label="直近の統計">
        <h4>直近{recentSeconds}秒（ゲーム内時間）</h4>
        <Balance income={recent.income} expense={recent.expense} />
        <dl>
          <Row title="生産" value={`${recent.produced} 体`} />
          <Row title="討伐" value={`${recent.kills} 体`} />
        </dl>
      </section>
      <section className="economy-card" aria-label="累計の統計">
        <h4>累計</h4>
        <Balance
          income={sumFunds(Object.values(income)).toString()}
          expense={sumFunds(Object.values(expense)).toString()}
        />
        <details>
          <summary>収支の内訳</summary>
          <dl>
            {incomeKinds.map((kind) => (
              <Row
                key={kind}
                title={incomeNames[kind]}
                value={`${displayGold(income[kind])} G`}
              />
            ))}
            {expenseKinds.map((kind) => (
              <Row
                key={kind}
                title={expenseNames[kind]}
                value={`${displayGold(expense[kind])} G`}
              />
            ))}
          </dl>
        </details>
        <dl>
          <Row title="生産" value={`${producedTotal} 体`} />
          <Row title="討伐" value={`${killTotal} 体`} />
        </dl>
        {s.stats.discovered.length > 0 && (
          <details>
            <summary>モンスター別の内訳</summary>
            <dl>
              {species
                .filter((kind) => s.stats.discovered.includes(kind))
                .map((kind) => (
                  <Row
                    key={kind}
                    title={fighters[kind].name}
                    value={`生産 ${produced[kind] ?? 0} / 討伐 ${kills[kind] ?? 0}`}
                  />
                ))}
            </dl>
          </details>
        )}
      </section>
      <Operations s={s} />
    </section>
  );
}
