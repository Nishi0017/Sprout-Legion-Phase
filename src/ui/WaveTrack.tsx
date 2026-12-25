import {
  bossWave,
  chapterSize,
  stepMs,
  waveLabel,
  maxWave,
} from "../content/rules";
import {
  nextBattle,
  type SortieMode,
  type command,
  type State,
} from "../core/game";

export function WaveTrack({
  s,
  send,
}: {
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
}) {
  const hasArmy = s.units.some((u) => u.ranch === undefined);
  const fighting = s.result === "fight";
  const start = Math.floor((s.wave - 1) / chapterSize) * chapterSize + 1;
  const pending = s.result === "won" ? nextBattle(s) : null;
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
                return (
                  <li
                    key={wave}
                    className={bossWave(wave) ? "bossDot" : undefined}
                    aria-current={s.wave === wave ? "step" : undefined}
                    data-cleared={wave <= s.best}
                    aria-label={
                      waveLabel(wave) + (wave <= s.best ? " 攻略済み" : "")
                    }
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
      <select
        aria-label="出撃モード"
        value={s.sortieMode}
        disabled={fighting}
        onChange={(event) =>
          send({ type: "sortieMode", mode: event.target.value as SortieMode })
        }
      >
        <option value="single">単発出撃</option>
        <option value="advance">自動攻略</option>
        <option value="repeat">自動周回</option>
      </select>
      {pending && s.restart > 0 && (
        <span className="wave-countdown">
          Wave {waveLabel(pending)}{" "}
          {hasArmy
            ? `まで ${Math.ceil((s.restart * stepMs) / 1000)}秒`
            : "の補充待ち"}
        </span>
      )}
      {s.sortieStopped && fighting && (
        <span aria-live="polite">停止予約中。戦闘終了後に停止します</span>
      )}
      <button
        disabled={active || !hasArmy}
        onClick={() => send({ type: "wave", wave: s.wave })}
      >
        出撃開始
      </button>
      <button
        disabled={!active || s.sortieStopped}
        onClick={() => send({ type: "stopSortie" })}
      >
        {fighting ? "停止予約" : "出撃停止"}
      </button>
    </>
  );
}
