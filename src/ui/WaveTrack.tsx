import {
  bossWave,
  chapterSize,
  stepMs,
  waveLabel,
  maxWave,
} from "../content/rules";
import { full, nextBattle, type command, type State } from "../core/game";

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
      {pending ? (
        <button onClick={() => send({ type: "selectWave", wave: pending })}>
          {waveLabel(pending)} の準備
          {!full(s, pending) && s.restart > 0 && (
            <span className="wave-countdown">
              {Math.ceil((s.restart * stepMs) / 1000)}秒
            </span>
          )}
        </button>
      ) : (
        <button
          className={
            !fighting && s.preparing && hasArmy ? "suggest" : undefined
          }
          disabled={
            fighting ||
            full(s, s.wave) ||
            ((s.preparing || s.result === "lost") && !hasArmy)
          }
          onClick={() => send({ type: "wave", wave: s.wave })}
        >
          {fighting ? "出撃中" : "出撃"}
        </button>
      )}
      <button aria-pressed={s.repeat} onClick={() => send({ type: "repeat" })}>
        自動周回 {s.repeat ? "ON" : "OFF"}
      </button>
    </>
  );
}
