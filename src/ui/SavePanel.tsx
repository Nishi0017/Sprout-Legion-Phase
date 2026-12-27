import { displayGold } from "../core/gold";
import { lastStoryWave, waveLabel } from "../content/rules";
import { decode, key } from "../persistence/save";
import type { Session } from "../persistence/session";
import { useLayoutEffect, useRef, useState } from "react";
import { soundEnabled, toggleSound } from "./sound";
function SoundButton() {
  const [enabled, setEnabled] = useState(soundEnabled);
  return (
    <button
      aria-pressed={enabled}
      onClick={async () => {
        try {
          await toggleSound();
        } finally {
          setEnabled(soundEnabled());
        }
      }}
    >
      効果音 {enabled ? "ON" : "OFF"}
    </button>
  );
}

function Import({ session }: { session: Session }) {
  return (
    <label className="file">
      JSONを読み込む
      <input
        type="file"
        accept=".json,application/json"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            if (file.size > 2000000) throw Error();
            const snapshot = decode(await file.text());
            if (
              confirm(
                "所持金 " +
                  displayGold(snapshot.state.money) +
                  " G、最高Wave " +
                  (snapshot.state.best
                    ? waveLabel(snapshot.state.best)
                    : "未攻略") +
                  " の記録に置き換えますか？",
              )
            )
              session.replace(snapshot);
          } catch {
            alert("ファイルの形式または内容を確認してください。");
          }
        }}
      />
    </label>
  );
}
export function Recovery({ session }: { session: Session }) {
  const status = session.status;
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    modal.current?.showModal();
  }, []);
  const seconds = Math.floor(session.awayMs / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return (
    <div className="shade">
      <dialog
        ref={modal}
        className="panel save recovery-dialog"
        aria-label="保存・復帰"
        onCancel={(event) => event.preventDefault()}
      >
        {status === "damaged" ? (
          <>
            <h2>保存データを読み込めません</h2>
            <button
              onClick={() => session.download(localStorage.getItem(key) ?? "")}
            >
              元データを退避
            </button>
            <button onClick={() => session.recover()}>
              前回の保存から復元
            </button>
            <Import session={session} />
            <button onClick={() => session.reset()}>最初から始める</button>
          </>
        ) : status === "conflict" ? (
          <>
            <h2>別のタブで記録が更新されました</h2>
            <button onClick={() => location.reload()}>最新の記録を開く</button>
          </>
        ) : status === "failed" ? (
          <>
            <h2>保存・復帰に失敗しました</h2>
            <p>ブラウザの保存権限と空き容量を確認してください。</p>
            <button onClick={() => session.retry()}>再試行</button>
            <button onClick={() => session.download()}>
              現在の状態を書き出す
            </button>
          </>
        ) : (
          <>
            <h2>離席中の結果を計算中…</h2>
            <p>
              離席時間 {hours ? `${hours}時間` : ""}
              {minutes}分{seconds % 60}秒
            </p>
            <progress
              aria-label="離席計算の進捗"
              max={100}
              value={session.progress}
            />
            <span className="recovery-percent">{session.progress}%</span>
          </>
        )}
      </dialog>
    </div>
  );
}
export function SavePanel({
  session,
  select,
}: {
  session: Session;
  select: (wave: number) => void;
}) {
  const s = session.game;
  const [chosenWave, chooseWave] = useState("");
  const n = Number(chosenWave);
  const validWave =
    /^\d+$/.test(chosenWave) && Number.isSafeInteger(n) && n > 0 && n <= s.best;
  const availableWaves = new Set(
    Array.from({ length: Math.min(lastStoryWave, s.best) }, (_, i) => i + 1),
  );
  if (s.best > lastStoryWave)
    for (let i = Math.max(lastStoryWave + 1, s.best - 9); i <= s.best; i++)
      availableWaves.add(i);
  if (s.awayWave > 0) availableWaves.add(s.awayWave);
  return (
    <>
      <h2>保存と遊び方</h2>
      <p>
        端末内に15秒ごとに自動保存　
        {new Date(session.savedAt).toLocaleTimeString("ja-JP")}
      </p>
      <div className="save">
        <button onClick={() => session.save()}>今すぐ保存</button>
        <button onClick={() => session.download()}>JSONを書き出す</button>
        <Import session={session} />
        <label>
          離席中の戦闘　
          <select
            value={s.awayWave}
            onChange={(e) => select(Number(e.target.value))}
          >
            <option value={-1}>安定Waveを自動選択</option>
            <option value={0}>農場のみ</option>
            {[...availableWaves]
              .sort((a, b) => a - b)
              .map((wave) => (
                <option key={wave} value={wave}>
                  Wave {waveLabel(wave)}
                </option>
              ))}
          </select>
        </label>
        {s.best > lastStoryWave && (
          <>
            <label>
              攻略済みの通算Wave番号
              <input
                inputMode="numeric"
                value={chosenWave}
                onChange={(e) => chooseWave(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && validWave) select(n);
                }}
              />
            </label>
            <button disabled={!validWave} onClick={() => select(n)}>
              このWaveを離席中に周回
            </button>
          </>
        )}
        <small>
          最大24時間を反映。生産・戦闘・物流は50％、研究は20％。自動選択は自動戦闘で3連勝した攻略済みWaveを優先し、敗北後は低いWaveへ移ります。
        </small>
        <SoundButton />
      </div>
      <h3>最初の出撃</h3>
      <p>
        畑に種をまき、水をやります。5秒後に収穫すると自動出撃します。ドラッグで移動、ピンチで拡大できます。
      </p>
      <p>
        4体で自動周回を始め、135 G
        を目安に3職種を雇いましょう。素材が満杯なら「経営 →
        在庫」で売却できます。
      </p>
      <button onClick={() => session.reset()}>データを初期化</button>
    </>
  );
}
