import { useEffect, useRef } from "react";
import { fighters, waveLabel } from "../content/rules";
import { potions } from "../content/potions";
import { displayGold, goldValue } from "../core/gold";
import type { AwayReport } from "../persistence/session";

export function AwayResult({
  report,
  close,
}: {
  report: AwayReport;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const signed = (value: string | number) =>
    (goldValue(value) >= 0n ? "+" : "") + displayGold(value);
  const wholeSeconds = Math.floor(report.awayMs / 1000);
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor(wholeSeconds / 60) % 60;
  const souls = Object.entries(report.souls);
  const problems = [
    report.defeats ? `敗北 ${report.defeats}回` : "",
    report.fundsPaused ? "資金温存で自動購入を一時停止" : "",
    report.recoveryDelay
      ? `敗北後に150ゲーム秒以上補充待ち。必要 ${report.recoveryDelay.minimum} 体に対し待機中の最大 ${report.recoveryDelay.peak} 体。復帰人数に届きにくい可能性があります`
      : report.waitingForAllies
        ? "仲間の補充待ち"
        : "",
    report.refundOverflow ? `還元超過で消失 ${report.refundOverflow}個` : "",
    report.discarded ? `未回収素材の消失 ${report.discarded}個` : "",
    ...report.shortages,
  ].filter(Boolean);
  const path =
    report.waves.length > 6
      ? `${waveLabel(report.waves[0])} → ${waveLabel(report.waves.at(-1)!)}（${report.waves.length} Wave）`
      : report.waves.map(waveLabel).join(" → ");
  return (
    <dialog
      ref={dialog}
      className="away-result"
      aria-labelledby="away-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="panel-heading">
        <h2 id="away-title">おかえりなさい！</h2>
        <button
          className="cross"
          aria-label="離席リザルトを閉じる"
          onClick={close}
          autoFocus
        >
          ×
        </button>
      </div>
      <p>
        離席時間 {hours ? `${hours}時間` : ""}
        {hours || minutes ? `${minutes}分` : `${wholeSeconds}秒`}
      </p>
      <dl className="result-grid">
        <div className="result-gold">
          <dt>資金収支</dt>
          <dd title={report.gold + " G"}>{signed(report.gold)} G</dd>
        </div>
        <div>
          <dt>生産</dt>
          <dd>{report.produced.toLocaleString()}体</dd>
        </div>
        <div>
          <dt>討伐</dt>
          <dd>{report.kills.toLocaleString()}体</dd>
        </div>
        <div>
          <dt>敵素材の収支</dt>
          <dd>{signed(report.materials)}個</dd>
        </div>
        <div>
          <dt>研究</dt>
          <dd>+{report.points.toLocaleString()} RP</dd>
        </div>
        <div>
          <dt>魂</dt>
          <dd>
            +{souls.reduce((sum, [, n]) => sum + n, 0).toLocaleString()}個
          </dd>
        </div>
        <div>
          <dt>勝利</dt>
          <dd>{report.wins.toLocaleString()}回</dd>
        </div>
      </dl>
      <p>{path ? `周回 Wave ${path}` : report.reason || "戦闘なし"}</p>
      {report.capped && <p>進行を計算する離席時間は最大24時間です。</p>}
      {problems.length > 0 && <p role="status">{problems.join("・")}</p>}
      <details>
        <summary>内訳</summary>
        <p>戦死 {report.losses.toLocaleString()}体</p>
        {souls.length > 0 && (
          <p>
            {souls
              .map(
                ([kind, n]) =>
                  `${fighters[kind as keyof typeof fighters].name} +${n}`,
              )
              .join("・")}
          </p>
        )}
        {goldValue(report.mining) !== 0n && (
          <p>採掘 {signed(report.mining)} G</p>
        )}
        {goldValue(report.refundGold) !== 0n && (
          <p>還元資金 {signed(report.refundGold)} G</p>
        )}
        {report.boosts.length > 0 && (
          <p>
            有効だった強化{" "}
            {report.boosts.map((id) => potions[id].name).join("・")}
          </p>
        )}
        {report.discoveries.length > 0 && (
          <p>
            図鑑登録{" "}
            {report.discoveries.map((kind) => fighters[kind].name).join("・")}
          </p>
        )}
        {report.switched && <p>元のWaveに復帰しました。</p>}
      </details>
    </dialog>
  );
}
