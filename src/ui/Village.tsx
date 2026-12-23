import { Lab } from "./Lab";
import {
  waveLabel,
  methods,
  specialists,
  creatures,
  villageRules as rules,
} from "../content/rules";
import { locked, taskLabel, shortage, capacity } from "../core/village";
import type { State, command } from "../core/game";

export function Village({
  s,
  send,
}: {
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
}) {
  if (!s.advanced)
    return (
      <>
        <h3>時代進化　生き物の里</h3>
        <p>
          牧場・池・釣り場の研究を解放します。資金、建物、軍団を引き継ぎます。
        </p>
        <p>
          最高 Wave {s.best ? waveLabel(s.best) : "—"} / {waveLabel(rules.wave)}
          　マッシュ研究 {s.unlocked.includes("mash") ? "済" : "未"}
        </p>
        <button disabled={locked(s)} onClick={() => send({ type: "advance" })}>
          生き物の里に進む
        </button>
      </>
    );
  return (
    <>
      <h3>
        生き物の里　<small>倉庫素材 {s.stock}</small>
      </h3>
      <Lab s={s} send={send} />
      <p>
        倉庫の敵素材1個を加工します。餌・釣具は各{rules.limit}
        個まで保管できます。
      </p>
      <div className="beds">
        {(["feed", "gear"] as const).map((k) => (
          <button key={k} onClick={() => send({ type: "craft", item: k })}>
            {k === "feed" ? "餌" : "釣具"} {s[k]}　＋{rules[k]}
          </button>
        ))}
      </div>
      {specialists.map((kind) => {
        const def = methods[kind];
        const known = s.studies.includes(kind);
        const sites = s.sites.filter((b) => b.kind === kind);
        return (
          <div className="method" key={kind}>
            <h3>
              {def.name}　
              <small>
                {def.job} {s.workers.filter((w) => w.job === kind).length}人
              </small>
            </h3>
            <p>
              {kind === "ranch"
                ? "取り置いたマッシュを親にし、餌1個で岩イノシシを育てます。親は繰り返し繁殖できます。"
                : kind === "pond"
                  ? "稚体をまとめて購入し、1体に餌1個で水属性の泡ウミガメを育てます。"
                  : "釣具1個で飛び魚を釣ります。紅蓮鯉の確率は" +
                    rules.rare +
                    "％です。"}
            </p>
            {!known ? (
              <button onClick={() => send({ type: "study", method: kind })}>
                {def.name}研究 {def.research} G
              </button>
            ) : !sites.length ? (
              <small>「建設」の空きマスから設置　{def.cost} G</small>
            ) : (
              sites.map((b) => {
                const p = b.batch!,
                  tile = b.tile;
                return (
                  <div key={tile} className="facility">
                    <small>
                      マス {tile + 1}　Lv.{b.level}　育成枠 {capacity(b)}　完成{" "}
                      {p.ready.length} {p.parent ? "・親あり" : ""}
                    </small>
                    <div className="row">
                      <button
                        disabled={!!p.remaining}
                        onClick={() => send({ type: "tend", tile })}
                      >
                        {taskLabel(b)}
                      </button>
                      <button onClick={() => send({ type: "pauseSite", tile })}>
                        {p.paused ? "係を再開" : "係を停止"}
                      </button>
                    </div>
                    {!p.remaining && <small>{shortage(s, b)}</small>}
                    {p.parent && !p.remaining && !p.ready.length && (
                      <button onClick={() => send({ type: "retire", tile })}>
                        親を取り置きに戻す
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        );
      })}
      <h3>回収した魂</h3>
      {Object.entries(creatures).map(([k, d]) => (
        <p key={k}>
          {d.name}　{d.role}　HP {d.hp}　攻撃 {d.damage + s.power}　魂{" "}
          {s.souls[k as keyof typeof creatures]}
        </p>
      ))}
    </>
  );
}
