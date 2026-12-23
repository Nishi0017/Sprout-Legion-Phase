import { waveLabel } from "../content/rules";
import type { Victory } from "../core/battleEvents";

export function BattleReward({
  reward,
  dismiss,
}: {
  reward: Victory;
  dismiss: () => void;
}) {
  const wave = "Wave " + waveLabel(reward.wave);
  if (!reward.first) {
    return (
      <div
        className="battle-reward repeat-reward"
        aria-live="polite"
        aria-atomic="true"
      >
        {wave} 勝利 <b>＋{reward.bounty} G</b>
      </div>
    );
  }
  return (
    <div
      className="battle-reward first-reward"
      role="region"
      aria-label="初攻略の報酬"
    >
      <div className="reward-title">
        <div aria-live="polite" aria-atomic="true">
          <b>{wave} 初攻略</b> <span>＋{reward.bounty + reward.bonus} G</span>
        </div>
        <button onClick={dismiss} aria-label="攻略報酬を閉じる">
          ×
        </button>
      </div>
      <dl>
        <div>
          <dt>討伐 {reward.defeated}体</dt>
          <dd>＋{reward.bounty} G</dd>
        </div>
        <div>
          <dt>初攻略ボーナス</dt>
          <dd>＋{reward.bonus} G</dd>
        </div>
      </dl>
    </div>
  );
}
