import { sortieCount } from "../core/recovery";
import { useState } from "react";
import {
  bossWave,
  chapterSize,
  stepMs,
  waveLabel,
  maxWave,
} from "../content/rules";
import {
  scheduledBattle,
  type SortieMode,
  type command,
  type State,
} from "../core/game";

const modeOptions = {
  single: ["1戦のみ", "勝敗にかかわらず1戦で停止"],
  advance: ["自動攻略", "勝利すると次のWaveへ"],
  repeat: ["同じWaveを周回", "選んだWaveを繰り返す"],
} satisfies Record<SortieMode, [string, string]>;

export function WaveTrack({
  s,
  send,
}: {
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
}) {
  const [choosing, choose] = useState(false);
  const army = sortieCount(s);
  const enoughForNext = army >= (s.result === "lost" ? s.recovery.minimum : 1);
  const fighting = s.result === "fight";
  const start = Math.floor((s.wave - 1) / chapterSize) * chapterSize + 1;
  const pending = scheduledBattle(s);
  const upcoming = Math.min(maxWave, s.best + 1);
  const active = fighting || s.restart > 0;
  const move = (offset: number) =>
    send({ type: "selectWave", wave: s.wave + offset });

  return (
    <>
      <div className="waveTrack" role="group" aria-label="Wave選択">
        <button
          type="button"
          aria-label="前のWave"
          disabled={fighting || s.wave === 1}
          onClick={() => move(-1)}
        >
          ‹
        </button>
        <div className="waveProgress">
          <div className="waveLabel">Wave {waveLabel(s.wave)}</div>
          <ol className="waveDots" aria-label="章内の進行">
            {Array.from(
              { length: Math.min(chapterSize, maxWave - start + 1) },
              (_, i) => {
                const wave = start + i;
                const status =
                  wave <= s.best
                    ? "攻略済み"
                    : wave === upcoming
                      ? "最新の未攻略"
                      : "未解放";
                return (
                  <li
                    key={wave}
                    className={bossWave(wave) ? "bossDot" : undefined}
                    aria-current={s.wave === wave ? "step" : undefined}
                    data-cleared={wave <= s.best}
                    data-frontier={wave === upcoming && wave > s.best}
                    data-tip={`Wave ${waveLabel(wave)} · ${status}`}
                    aria-label={waveLabel(wave) + " " + status}
                  />
                );
              },
            )}
          </ol>
        </div>
        <button
          type="button"
          aria-label="次のWave"
          disabled={fighting || s.wave >= Math.min(maxWave, s.best + 1)}
          onClick={() => move(1)}
        >
          ›
        </button>
      </div>
      <button
        aria-label="出撃モード"
        aria-expanded={choosing && !fighting}
        disabled={fighting}
        onClick={() => choose(!choosing)}
      >
        {modeOptions[s.sortieMode][0]} <span aria-hidden="true">▾</span>
      </button>
      {choosing && !fighting && (
        <div
          className="mode-popover"
          role="dialog"
          aria-label="出撃モードを選択"
        >
          <div className="panel-heading">
            <b>出撃モード</b>
            <button
              className="cross"
              aria-label="出撃モードを閉じる"
              onClick={() => choose(false)}
            >
              ×
            </button>
          </div>
          {(Object.keys(modeOptions) as SortieMode[]).map((mode) => (
            <button
              key={mode}
              aria-pressed={s.sortieMode === mode}
              onClick={() => {
                send({ type: "sortieMode", mode });
                choose(false);
              }}
            >
              <b>{modeOptions[mode][0]}</b>
              <small>{modeOptions[mode][1]}</small>
            </button>
          ))}
        </div>
      )}
      {!fighting && s.lastDefeatedWave > 0 && (
        <small className="sortie-status">
          前回の敗北 Wave {waveLabel(s.lastDefeatedWave)} ・ 次回 Wave{" "}
          {waveLabel(pending ?? s.wave)}
        </small>
      )}
      {pending && s.restart > 0 && (
        <span className="wave-countdown">
          Wave {waveLabel(pending)}{" "}
          {enoughForNext
            ? `まで ${Math.ceil((s.restart * stepMs) / 1000)}秒`
            : "の補充待ち"}
        </span>
      )}
      <button
        className={active ? "stop-sortie" : "start-sortie"}
        disabled={active ? s.sortieStopped : !army}
        onClick={() =>
          send(active ? { type: "stopSortie" } : { type: "wave", wave: s.wave })
        }
      >
        {active ? (s.sortieStopped ? "停止予約中" : "出撃停止") : "出撃開始"}
      </button>
      {s.sortieStopped && fighting && (
        <small className="sortie-status" role="status">
          戦闘終了後に停止
        </small>
      )}
    </>
  );
}
