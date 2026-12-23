import { collectionFull, groundMaterials } from "../core/drops";
import { Village } from "./Village";
import { useState } from "react";
import type { State, command } from "../core/game";
import { cartCapacity, stockLimit, holdLimit } from "../core/estate";
import { crops, economy, upgrades, affinity } from "../content/rules";

export function Economy({
  s,
  send,
}: {
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
}) {
  const [tab, choose] = useState("在庫");
  return (
    <>
      <h2>経営　{s.money} G</h2>
      <div className="row">
        {["在庫", "研究", "里"].map((name) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => choose(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === "里" && <Village s={s} send={send} />}
      {tab === "在庫" && (
        <>
          <h3>敵素材　単価 {economy.sale} G</h3>
          <p>
            未回収 {groundMaterials(s)}/{economy.buffer}　運搬中 {s.cart.load}/
            {cartCapacity(s)}
            　倉庫 {s.stock}/{stockLimit(s)}
          </p>
          <p>
            未回収の魂 {s.drops.length - groundMaterials(s)}
            　光をタップするか回収係を待ってください。
          </p>
          {collectionFull(s) && (
            <p>
              倉庫に空きがありません。売却・加工・倉庫の増設で回収を再開します。
            </p>
          )}
          <button disabled={!s.stock} onClick={() => send({ type: "sell" })}>
            倉庫素材を売却 ＋{s.stock * economy.sale} G
          </button>
          <h3>
            取り置き {s.held.length}/{holdLimit(s)}
          </h3>
          <p>建設で畑を選び、目標を下げると出撃します。</p>
          {s.unlocked.map((k) => (
            <div className="row" key={k}>
              {crops[k].name}　保管 {s.held.filter((u) => u.crop === k).length}
              　魂 {s.souls[k]}
            </div>
          ))}
        </>
      )}
      {tab === "研究" && (
        <>
          {(["power", "army", "haul"] as const).map((key) => (
            <div className="row" key={key}>
              {upgrades[key].name} Lv.{s[key]}
              <button
                disabled={s[key] >= economy.maxLevel}
                onClick={() => send({ type: "upgrade", key })}
              >
                {s[key] >= economy.maxLevel
                  ? "完了"
                  : upgrades[key].cost * (1 + s[key]) + " G"}
              </button>
            </div>
          ))}
          <p>
            火 → 草 → 水 → 火 の順で有利。攻撃は有利で1.5倍、不利で0.75倍です。
          </p>
          {s.unlocked.map((k) => (
            <div key={k} className="row">
              {crops[k].name}　{affinity[k]}　攻撃 {crops[k].damage + s.power}
            </div>
          ))}
        </>
      )}
    </>
  );
}
