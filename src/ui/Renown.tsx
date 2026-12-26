import {
  passiveIds,
  passiveRules,
  passives,
  tapRules,
} from "../content/renown";
import type { State, command } from "../core/game";
import { displayGold, goldValue } from "../core/gold";
import {
  passivePercent,
  proofBalance,
  tapCost,
  tapDamage,
} from "../core/renown";

export function Renown({
  s,
  send,
}: {
  s: State;
  send: (a: Parameters<typeof command>[1]) => boolean;
}) {
  const points = proofBalance(s);
  return (
    <>
      <h2 id="renown-heading">永続強化</h2>
      <p>討伐の証 {points} pt</p>
      <p>各ボスの初回討伐で1 pt。1 ptで強化を1レベル上げられます。</p>
      <section className="economy-card">
        <h3>タップ攻撃研究</h3>
        <p>
          Lv {s.renown.tapLevel}/{tapRules.maxLevel}　威力 {tapDamage(s)}
          　再使用 {tapRules.cooldownMs / 1000}秒
        </p>
        <p>戦闘中に敵をクリック・タップすると攻撃できます。</p>
        <button
          disabled={
            s.renown.tapLevel >= tapRules.maxLevel ||
            goldValue(s.money) < goldValue(tapCost(s))
          }
          onClick={() => send({ type: "studyTap" })}
        >
          タップ攻撃を研究 {displayGold(tapCost(s))} G
        </button>
      </section>
      <section className="economy-card">
        <h3>パッシブ強化</h3>
        {passiveIds.map((id) => {
          const level = s.renown.levels[id] ?? 0;
          const sign = id === "construction" || id === "hire" ? "−" : "＋";
          return (
            <div className="row" key={id}>
              <span>
                {passives[id]}　Lv {level}/{passiveRules.cap}（{sign}
                {passivePercent(s, id)}%）
              </span>
              <button
                aria-label={`${passives[id]}を強化`}
                disabled={!points || level >= passiveRules.cap}
                onClick={() => send({ type: "trainPassive", id })}
              >
                1 ptで強化
              </button>
            </div>
          );
        })}
        <button
          disabled={
            !Object.keys(s.renown.levels).length ||
            goldValue(s.money) < BigInt(passiveRules.resetGold)
          }
          onClick={() => {
            if (
              window.confirm(
                `${passiveRules.resetGold} Gで全ポイントを振り直しますか？`,
              )
            )
              send({ type: "resetPassives" });
          }}
        >
          振り直す {passiveRules.resetGold} G
        </button>
      </section>
    </>
  );
}
