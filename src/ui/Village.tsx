import { PriorityControl, Reservation } from "./Logistics";
import { siteKey } from "../core/allocation";
import { allyAttack, maxAllyHP } from "../core/frontier";
import { Lab } from "./Lab";
import { Requirements, type Travel } from "./Requirements";
import {
  type Method,
  methods,
  specialists,
  creatures,
  villageRules as rules,
} from "../content/rules";
import { taskLabel, shortage, capacity, facilityInputs } from "../core/village";
import type { State, command } from "../core/game";

export function Village({
  onlyTile,
  s,
  send,
  go,
  place,
  showLab,
  showSkills,
}: {
  onlyTile?: number;
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
  go: Travel;
  place: (method: Method) => void;
  showLab: boolean;
  showSkills: () => void;
}) {
  if (!s.advanced)
    return (
      <>
        <h3>時代進化　生き物の里</h3>
        <p>
          加工場と牧場・池・釣り場の研究を解放します。資金、建物、軍団を引き継ぎます。
        </p>
        <button onClick={showSkills}>里の解放条件をスキルツリーで確認</button>
      </>
    );
  const selected = s.sites.find((site) => site.tile === onlyTile);
  const inbound = new Set(
    s.units.flatMap((u) => (u.ranch === undefined ? [] : [u.ranch])),
  );
  return (
    <>
      {!selected && (
        <>
          <h3>
            生き物の里　<small>倉庫素材 {s.stock}</small>
          </h3>
          <Lab s={s} send={send} openByDefault={showLab} />
          <div className="economy-card">
            <h4>基礎資材</h4>
            <p>加工場で敵素材から餌と釣り具を自動生産できます。</p>
            <button onClick={() => go("processing")}>加工場の管理へ</button>
          </div>
        </>
      )}
      {specialists
        .filter((kind) => !selected || selected.kind === kind)
        .map((kind) => {
          const def = methods[kind];
          const known = s.studies.includes(kind);
          const sites = s.sites.filter(
            (b) => b.kind === kind && (!selected || selected === b),
          );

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
                  ? "牧畜員がマッシュを親に迎え、加工場の餌を使って岩イノシシを育てます。"
                  : kind === "pond"
                    ? "養殖員が稚体を購入し、加工場の餌を使って泡ウミガメを育てます。"
                    : "釣り人が加工場の釣り具を使って飛び魚を釣ります。紅蓮鯉の確率は" +
                      rules.rare +
                      "％です。"}
              </p>
              {!known ? (
                <button onClick={showSkills}>{def.name}の解放条件を確認</button>
              ) : (
                <>
                  {!selected && (
                    <button onClick={() => place(kind)}>
                      {def.name}を建設 {def.cost} G
                    </button>
                  )}
                  {sites.map((b) => {
                    const p = b.batch!,
                      tile = b.tile;
                    const needs = facilityInputs(b);
                    const block = shortage(s, b);
                    const staffed =
                      !p.paused && s.workers.some((w) => w.job === kind);
                    return (
                      <div key={tile} className="facility">
                        <small>
                          マス {tile + 1}　Lv.{b.level}　育成枠 {capacity(b)}
                          　完成 {p.ready.length}{" "}
                          {p.parent
                            ? "・親あり"
                            : inbound.has(tile)
                              ? "・親を予約・搬送中"
                              : ""}
                        </small>
                        {staffed && (
                          <small>
                            専任NPCが稼働中
                            {kind === "ranch" &&
                            !p.parent &&
                            !p.remaining &&
                            !p.ready.length
                              ? " ・ 親用マッシュ待ち"
                              : ""}
                          </small>
                        )}
                        <div className="row">
                          <button
                            disabled={
                              !!p.remaining ||
                              (!!block && (!needs.length || p.paused))
                            }
                            onClick={() => send({ type: "tend", tile })}
                          >
                            {taskLabel(b)}
                          </button>
                          <button
                            onClick={() => send({ type: "pauseSite", tile })}
                          >
                            {p.paused ? "係を再開" : "係を停止"}
                          </button>
                        </div>
                        {!staffed && !p.remaining && !p.ready.length && (
                          <p>{p.paused ? "停止中" : "担当NPC不在"}</p>
                        )}
                        {block && !p.remaining && <p>{block}</p>}
                        <details>
                          <summary>素材配分の設定</summary>
                          <PriorityControl
                            value={p.priority ?? "normal"}
                            change={(priority) =>
                              send({
                                type: "productionPriority",
                                tile,
                                priority,
                              })
                            }
                          />
                          {kind === "ranch" && (
                            <label>
                              親の確保{" "}
                              <select
                                value={p.sendAll ? "send" : "auto"}
                                onChange={(e) =>
                                  send({
                                    type: "parentMode",
                                    tile,
                                    sendAll: e.target.value === "send",
                                  })
                                }
                              >
                                <option value="auto">自動</option>
                                <option value="send">すべて出撃</option>
                              </select>
                            </label>
                          )}
                        </details>
                        <Reservation s={s} owner={siteKey(b)} />
                        <Requirements s={s} needs={needs} go={go} />
                        {p.parent && !p.remaining && !p.ready.length && (
                          <button
                            onClick={() => send({ type: "retire", tile })}
                          >
                            親を出撃させる
                          </button>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          );
        })}
      <h3>回収した魂</h3>
      <p>
        等倍攻撃には恒常強化を反映します。属性相性・支援・秘薬は戦闘中に適用されます。
      </p>
      {Object.entries(creatures).map(([k, d]) => (
        <p key={k}>
          {d.name}　{d.role}　HP {maxAllyHP(s, k as keyof typeof creatures)}
          　等倍攻撃 {allyAttack(s, k as keyof typeof creatures)}　魂{" "}
          {s.souls[k as keyof typeof creatures]}
        </p>
      ))}
    </>
  );
}
