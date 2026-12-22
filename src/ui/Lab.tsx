import {
  eras,
  labRules as rules,
  life,
  processing,
  products,
  recipes,
  research,
} from "../content/life";
import type { State } from "../core/game";
import type { LabAction } from "../core/life";
export function Lab({ s, send }: { s: State; send: (a: LabAction) => void }) {
  const l = s.lab;
  const act = (task: LabAction["task"]) => send({ type: "lab", task });
  return (
    <details>
      <summary>生命研究所　{eras[l.era]}</summary>
      {l.scientist ? (
        <p>
          研究員 1人　研究 {l.points} pt（3秒ごとに＋1、上限 {rules.cap}）
        </p>
      ) : (
        <button onClick={() => act("hire")}>
          住み込み研究員を雇用 {rules.hire} G
        </button>
      )}
      {research[l.era] && (
        <button
          disabled={l.points < research[l.era]}
          onClick={() => act("study")}
        >
          {eras[l.era + 1]}へ進む {research[l.era]} pt
        </button>
      )}
      <p>
        魔法農業で祭壇、魔導産業で工房と自動売却、未来生命工学で培養槽を解放します。
      </p>
      {l.era >= 2 && (
        <button onClick={() => act("auto")}>
          倉庫素材を{rules.keep}個残して自動売却　{l.auto ? "ON" : "OFF"}
        </button>
      )}
      {(["parts", "fluid"] as const).map(
        (k) =>
          l.era >= processing[k].era && (
            <button key={k} onClick={() => act(k)}>
              {processing[k].name}を加工（素材{processing[k].cost}）
            </button>
          ),
      )}
      <p>
        素材 {s.stock}　部品 {l.parts}　培養液 {l.fluid}
        <br />
        スライム魂 {s.souls.slime}　取り置きスライム{" "}
        {s.held.filter((u) => u.crop === "slime").length}体
      </p>
      <p>
        戦闘で倒れたスライムの魂を使用。畑で取り置きを設定し、必要数＋1体を用意してください。開始時に消費し、同時に1体だけ育成できます。
      </p>
      {l.product && (
        <button disabled={!!l.left} onClick={() => act("collect")}>
          {life[l.product].name}　
          {l.left ? "残り" + Math.ceil(l.left / 10) + "秒" : "出撃"}
        </button>
      )}
      {products.map((k) => {
        const r = recipes[k],
          d = life[k];
        return (
          l.era >= r.era && (
            <div key={k}>
              <button disabled={!!l.product} onClick={() => act(k)}>
                {r.site}・{d.name}（{d.role}）
              </button>
              <p>
                {r.ticks / 10}秒　素材{r.stock}
                {r.souls ? " 魂" + r.souls + " 取り置き" + r.held : ""}
                {r.parts ? " 部品" + r.parts : ""}
                {r.fluid ? " 培養液" + r.fluid : ""}
              </p>
            </div>
          )
        );
      })}
    </details>
  );
}
