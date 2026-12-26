import { materialHelp } from "../content/help";
import { useState } from "react";
import {
  allocations,
  autoSelling,
  priorities,
  type Priority,
} from "../core/allocation";
import {
  materials,
  materialCount,
  materialLimits,
  saleLots,
} from "../core/materials";
import type { State, command } from "../core/game";
import { displayGold } from "../core/gold";

export const materialNames = {
  stock: "敵素材",
  feed: "餌",
  gear: "釣り具",
  parts: "部品",
  fluid: "培養液",
  slimeSoul: "スライム魂",
} as const;
const priorityNames = { high: "高", normal: "標準", low: "低" } as const;
export function PriorityControl({
  value,
  change,
}: {
  value: Priority;
  change: (value: Priority) => void;
}) {
  return (
    <label>
      生産優先度{" "}
      <select
        value={value}
        onChange={(e) => change(e.target.value as Priority)}
      >
        {priorities.map((id) => (
          <option key={id} value={id}>
            {priorityNames[id]}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Reservation({ s, owner }: { s: State; owner: string }) {
  const row = allocations(s).rows.get(owner);
  if (!row) return null;
  return (
    <p>
      {row.granted ? "素材を予約済み" : "素材を確保中"}　
      {Object.entries(row.need)
        .filter(([, n]) => n > 0)
        .map(
          ([key, n]) =>
            `${materialNames[key as keyof typeof materialNames]} ${row.held[key as keyof typeof row.held] ?? 0}/${n}`,
        )
        .join("・")}
    </p>
  );
}

type Send = (a: Parameters<typeof command>[1]) => void;
export function MaterialSales({ s, send }: { s: State; send: Send }) {
  const [changes, edit] = useState<
    Partial<Record<(typeof materials)[number], string>>
  >({});
  const { total } = allocations(s);
  return (
    <section className="economy-card">
      <h3>素材の販売設定</h3>
      <p>自動販売では生産用の予約と最低保管数を残します。</p>
      {materials
        .filter((id) => id === "stock" || s.advanced)
        .map((id) => {
          const count = materialCount(s, id);
          const reserved = total[id] ?? 0;
          const minimum = s.logistics.minimum[id] ?? 0;
          const draft = changes[id] ?? String(minimum);
          const enabled = autoSelling(s, id);
          const name = materialNames[id];
          const { qty, gold } = saleLots[id];
          const lots = Math.floor((count - reserved) / qty);
          return (
            <div className="facility" key={id}>
              <h4 data-tip={materialHelp[id]}>
                {name} {count}
                {Number.isFinite(materialLimits[id])
                  ? `/${materialLimits[id]}`
                  : "（上限なし）"}
                　予約 {reserved}
              </h4>
              <label>
                {name}の最低保管数{" "}
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={draft}
                  onChange={(e) =>
                    edit((old) => ({ ...old, [id]: e.target.value }))
                  }
                />
              </label>
              <button
                disabled={
                  draft === "" ||
                  !Number.isSafeInteger(Number(draft)) ||
                  Number(draft) < 0
                }
                onClick={() =>
                  send({
                    type: "saleSetting",
                    material: id,
                    enabled,
                    minimum: Number(draft),
                  })
                }
              >
                保管数を保存
              </button>
              <button
                aria-pressed={enabled}
                onClick={() =>
                  send({
                    type: "saleSetting",
                    material: id,
                    enabled: !enabled,
                    minimum,
                  })
                }
              >
                {name}の自動販売 {enabled ? "ON" : "OFF"}
              </button>
              {id !== "stock" && (
                <button
                  disabled={!lots}
                  onClick={() => send({ type: "sell", material: id })}
                >
                  {name}を売却 ＋{displayGold(BigInt(lots) * BigInt(gold))} G
                </button>
              )}
            </div>
          );
        })}
    </section>
  );
}
