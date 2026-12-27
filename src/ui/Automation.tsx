import { waveLabel } from "../content/rules";
import type { State, command } from "../core/game";
import {
  defaultRecovery,
  recoveryStalled,
  sortieCount,
  purchasesPaused,
  recoveryMaximum,
  recoveryWave,
} from "../core/recovery";

export function Automation({
  s,
  send,
}: {
  s: State;
  send: (action: Parameters<typeof command>[1]) => void;
}) {
  const count = s.workers.filter((w) => w.job === "farmer").length;
  const { mode, minimum } = s.recovery;
  const target = recoveryWave(s);
  return (
    <div className="economy-card" data-automated={count > 0}>
      <h3>畑の管理人 {count}人</h3>
      <p>
        {purchasesPaused(s)
          ? "種の購入停止中。水やりと収穫は続けます。"
          : count
            ? "種まき・水やり・収穫を順に行います。"
            : "畑の管理人を雇うと農作業を任せられます。"}
      </p>
      <details className="battle-recovery">
        <summary>敗北後の復帰設定</summary>
        <p>
          自動モードの敗北時は前の攻略済みWaveへ戻り、仲間が揃うと周回します。単発出撃では戦闘後に停止します。
        </p>
        <label>
          再出撃に必要な仲間
          <select
            value={minimum}
            onChange={(e) =>
              send({ type: "recovery", mode, minimum: Number(e.target.value) })
            }
          >
            {Array.from({ length: recoveryMaximum }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1} 体
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={minimum === defaultRecovery.minimum}
          onClick={() =>
            send({ type: "recovery", mode, minimum: defaultRecovery.minimum })
          }
        >
          初期値の4体に戻す
        </button>
        <label>
          <input
            type="checkbox"
            checked={mode === "pause"}
            onChange={(e) =>
              send({
                type: "recovery",
                mode: e.target.checked ? "pause" : "manual",
                minimum,
              })
            }
          />
          手動の出撃待ちにNPCの自動購入を止める
        </label>
        {target > 0 && (
          <p>
            復帰先 Wave {waveLabel(target)} ・ 出撃可能 {sortieCount(s)} 体 /
            必要 {minimum} 体
          </p>
        )}
        {target > 0 && recoveryStalled(s) && (
          <p>
            復帰人数に届きにくい可能性があります。待機中の最大{" "}
            {s.recoveryWait?.peak} 体。
          </p>
        )}
      </details>
    </div>
  );
}
