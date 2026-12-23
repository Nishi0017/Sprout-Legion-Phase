import { waveLabel } from "../content/rules";
import { decode, key } from "../persistence/save";
import type { Session } from "../persistence/session";
let audio: AudioContext | undefined;
export function chime(hz: number, delay = 0) {
  if (!audio) return;
  const tone = audio.createOscillator(),
    volume = audio.createGain();
  const start = audio.currentTime + delay;
  tone.frequency.value = hz;
  tone.type = "triangle";
  tone.connect(volume).connect(audio.destination);
  volume.gain.setValueAtTime(0.08, start);
  volume.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
  tone.start(start);
  tone.stop(start + 0.17);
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
                  snapshot.state.money +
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
  return (
    <div className="shade">
      <div className="panel save" role="dialog">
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
          <h2>離席中の結果を計算中…</h2>
        )}
      </div>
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
            <option value={-1}>最後の攻略済みWave</option>
            <option value={0}>農場のみ</option>
            {Array.from({ length: s.best }, (_, i) => (
              <option key={i} value={i + 1}>
                Wave {waveLabel(i + 1)}
              </option>
            ))}
          </select>
        </label>
        <small>
          最大24時間の50％を反映。初勝利前・敗北後・出撃準備中は農場のみ進みます。
        </small>
        <button
          onClick={(e) => {
            if (audio) {
              void audio.close();
              audio = undefined;
            } else {
              audio = new AudioContext();
              chime(660);
            }
            e.currentTarget.textContent = audio ? "効果音 ON" : "効果音 OFF";
          }}
        >
          効果音 {audio ? "ON" : "OFF"}
        </button>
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
