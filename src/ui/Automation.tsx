import { jobs, waveLabel } from "../content/rules";
import { active } from "../core/estate";
import type { State, Tool, command } from "../core/game";
import {
  purchasesPaused,
  recoveryModes,
  recoveryWave,
  type RecoveryMode,
} from "../core/recovery";

const titles = {
  manual: "手動で再挑戦",
  fallback: "前の攻略済みWaveに戻る",
  retry: "戦力をためて再挑戦",
  pause: "出撃まで自動購入を止める",
};

export const farmJobs = Object.keys(jobs) as Tool[];

export function Automation({
  s,
  send,
}: {
  s: State;
  send: (action: Parameters<typeof command>[1]) => void;
}) {
  const staffed = farmJobs.map((job) => s.workers.some((w) => w.job === job));
  const count = staffed.filter(Boolean).length;
  const { mode, minimum } = s.recovery;
  const automatic = mode === "fallback" || mode === "retry";
  const target = recoveryWave(s);
  return (
    <div className="economy-card">
      <h3>
        農場の自動化 {count}/{farmJobs.length}
      </h3>
      <ul className="farm-automation" aria-label="係の配置状況">
        {farmJobs.map((job, index) => (
          <li key={job} data-staffed={staffed[index]}>
            {jobs[job].name}{" "}
            <small>
              {staffed[index]
                ? job === "plant" && purchasesPaused(s)
                  ? "購入停止中"
                  : "雇用済み"
                : "手動"}
            </small>
          </li>
        ))}
      </ul>
      <details className="battle-recovery">
        <summary>敗北後の復帰設定</summary>
        <label>
          敗北時の行動
          <select
            value={mode}
            onChange={(e) =>
              send({
                type: "recovery",
                mode: e.target.value as RecoveryMode,
                minimum,
              })
            }
          >
            {recoveryModes.map((value) => (
              <option
                key={value}
                value={value}
                disabled={value === "fallback" && !s.best}
              >
                {titles[value]}
              </option>
            ))}
          </select>
        </label>
        {automatic && (
          <label>
            再出撃に必要な仲間
            <select
              value={minimum}
              onChange={(e) =>
                send({
                  type: "recovery",
                  mode,
                  minimum: Number(e.target.value),
                })
              }
            >
              {Array.from({ length: active(s) }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1} 体
                </option>
              ))}
            </select>
          </label>
        )}
        <p>
          {mode === "fallback"
            ? "前の攻略済みWaveで自動周回します。Wave 1-1 の敗北時は同じWaveを選びます。"
            : mode === "retry"
              ? "取り置きを除く仲間が設定数に達すると、敗北したWaveに再出撃します。"
              : mode === "pause"
                ? "出撃待ちの間、NPCの種まきと稚体購入を止めます。水やり・収穫・手動作業は続けられます。"
                : "仲間を育て、「出撃」を押すと再挑戦します。"}
        </p>
        {!s.best && <p>前のWaveへ戻る設定は、初攻略で解放されます。</p>}
        {target > 0 && (
          <p>
            復帰先 Wave {waveLabel(target)} ・ {s.units.length}/{minimum} 体
          </p>
        )}
        {automatic && (
          <p>
            離席中は「保存・案内」で許可した攻略済みWaveだけ自動再出撃します。
          </p>
        )}
      </details>
    </div>
  );
}
