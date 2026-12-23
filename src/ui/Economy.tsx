import { collectionFull, groundMaterials } from "../core/drops";
import { Village } from "./Village";
import { special } from "../content/rules";
import { useState } from "react";
import type { State, command } from "../core/game";
import {
  cartCapacity,
  beds,
  residents,
  price,
  stockLimit,
  holdLimit,
} from "../core/estate";
import {
  buildings,
  crops,
  economy,
  upgrades,
  affinity,
  type Building,
} from "../content/rules";

export function Economy({
  s,
  send,
}: {
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
}) {
  const [tab, choose] = useState("建設");
  const [tile, select] = useState(0);
  const [source, move] = useState<number | null>(null);
  const site = s.sites.find((b) => b.tile === tile);
  const index = s.plots.findIndex((p) => p.tile === tile);
  const plot = s.plots[index];
  return (
    <>
      <h2>経営　{s.money} G</h2>
      <div className="row">
        {["建設", "在庫", "研究", "里"].map((name) => (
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
      {tab === "建設" && (
        <>
          <p>
            {source === null
              ? "区画を選択　住宅 " + residents(s) + "/" + beds(s) + " 人"
              : "移動先の空きマスを選択"}
          </p>
          <div className="land">
            {Array.from({ length: s.lots * 64 }, (_, n) => {
              const b = s.sites.find((b) => b.tile === n);
              return (
                <button
                  key={n}
                  aria-label={"マス " + (n + 1)}
                  aria-pressed={tile === n}
                  className={b?.kind}
                  disabled={n === economy.exit}
                  onClick={() => select(n)}
                >
                  {n === economy.exit
                    ? "門"
                    : b
                      ? b.kind === "bed"
                        ? "畑" + (s.plots.findIndex((p) => p.tile === n) + 1)
                        : buildings[b.kind].name[0]
                      : "·"}
                </button>
              );
            })}
          </div>
          {source !== null ? (
            <div className="row">
              <button onClick={() => move(null)}>取消</button>
              <button
                disabled={!!site}
                onClick={() => {
                  send({ type: "move", tile: source, to: tile });
                  move(null);
                }}
              >
                ここに移動
              </button>
            </div>
          ) : site ? (
            <>
              <h3>
                {buildings[site.kind].name} Lv.{site.level}
              </h3>
              <div className="row">
                <button onClick={() => move(tile)}>移動</button>
                <button onClick={() => send({ type: "remove", tile })}>
                  撤去
                </button>
                {site.level < economy.maxLevel && (
                  <button onClick={() => send({ type: "level", tile })}>
                    強化 {buildings[site.kind].cost * site.level} G
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="beds">
              {(Object.keys(buildings) as Building[])
                .filter((k) => !special(k) || s.studies.includes(k))
                .map((kind) => (
                  <button
                    key={kind}
                    onClick={() => send({ type: "build", tile, kind })}
                  >
                    {buildings[kind].name} {buildings[kind].cost} G
                  </button>
                ))}
            </div>
          )}
          {plot && source === null && (
            <>
              <h3>畑 {index + 1} の取り置き目標</h3>
              {s.unlocked.map((crop) => (
                <div className="row" key={crop}>
                  <span>
                    {crops[crop].name}　
                    {
                      s.held.filter((u) => u.home === tile && u.crop === crop)
                        .length
                    }{" "}
                    / {plot.targets[crop]}
                  </span>
                  {[-1, 1].map((d) => (
                    <button
                      key={d}
                      disabled={plot.targets[crop] + d < 0}
                      onClick={() =>
                        send({
                          type: "reserve",
                          index,
                          crop,
                          count: plot.targets[crop] + d,
                        })
                      }
                    >
                      {d === 1 ? "＋" : "−"}
                    </button>
                  ))}
                </div>
              ))}
            </>
          )}
          {s.lots < economy.maxLots && (
            <button onClick={() => send({ type: "land" })}>
              南の土地を購入 {price(s)} G
            </button>
          )}
        </>
      )}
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
