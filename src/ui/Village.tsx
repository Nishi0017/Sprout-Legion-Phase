import { maxAllyHP } from "../core/frontier";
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
  s,
  send,
  go,
  place,
  showLab,
  showSkills,
}: {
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
          牧場・池・釣り場の研究を解放します。資金、建物、軍団を引き継ぎます。
        </p>
        <button onClick={showSkills}>里の解放条件をスキルツリーで確認</button>
      </>
    );
  return (
    <>
      <h3>
        生き物の里　<small>倉庫素材 {s.stock}</small>
      </h3>
      <Lab s={s} send={send} go={go} openByDefault={showLab} />
      <div className="economy-card">
        <h4>餌・釣具の加工</h4>
        <Requirements
          s={s}
          needs={[{ resource: "stock", amount: rules.craftCost }]}
          go={(place) => {
            if (place !== "processing") go(place);
          }}
        />
        {(["feed", "gear"] as const).map((k) => {
          const full = s[k] + rules[k] > rules.limit;
          const label = k === "feed" ? "餌" : "釣具";
          return (
            <div className="economy-card-row" key={k}>
              <span>
                {label}　{full ? "保管上限" : `保管 ${s[k]}/${rules.limit}`}
              </span>
              <button
                disabled={full || s.stock < rules.craftCost}
                onClick={() => send({ type: "craft", item: k })}
              >
                {label}を加工 ＋{rules[k]}
              </button>
            </div>
          );
        })}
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
                ? "牧畜員がマッシュを親に迎え、敵素材から餌を用意して岩イノシシを育てます。"
                : kind === "pond"
                  ? "養殖員が稚体を購入し、敵素材から餌を用意して泡ウミガメを育てます。"
                  : "釣り人が敵素材から釣具を用意して飛び魚を釣ります。紅蓮鯉の確率は" +
                    rules.rare +
                    "％です。"}
            </p>
            {!known ? (
              <button onClick={showSkills}>{def.name}の解放条件を確認</button>
            ) : (
              <>
                <button onClick={() => place(kind)}>
                  {def.name}を建設 {def.cost} G
                </button>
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
                        　完成 {p.ready.length} {p.parent ? "・親あり" : ""}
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
                          disabled={!!block}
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
                      <Requirements
                        s={s}
                        needs={needs}
                        go={(place) => {
                          if (place !== "processing") go(place);
                        }}
                      />
                      {!needs.length && !p.remaining && block && <p>{block}</p>}
                      {p.parent && !p.remaining && !p.ready.length && (
                        <button onClick={() => send({ type: "retire", tile })}>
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
      {Object.entries(creatures).map(([k, d]) => (
        <p key={k}>
          {d.name}　{d.role}　HP {maxAllyHP(s, k as keyof typeof creatures)}
          　攻撃 {d.damage + s.power + s.frontierLevel}　魂{" "}
          {s.souls[k as keyof typeof creatures]}
        </p>
      ))}
    </>
  );
}
