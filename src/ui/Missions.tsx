import { potions } from "../content/potions";
import { useState } from "react";
import {
  achievements,
  missionGroups,
  type Mission,
  type MissionGroup,
  type MissionReward,
} from "../content/missions";
import type { State } from "../core/game";
import { missionProgress } from "../core/missions";

const rewardLabels: Record<keyof MissionReward, string> = {
  gold: "資金",
  stock: "敵素材",
  slimeSoul: "芽スライムの魂",
  points: "研究ポイント",
};
type Progress = ReturnType<typeof missionProgress>[number];
const pending = (entry: Progress) =>
  entry.complete && (!entry.claimed || !entry.specialClaimed);

function Rewards({
  mission,
  claimed,
  specialClaimed,
}: {
  mission: Mission;
  claimed: boolean;
  specialClaimed: boolean;
}) {
  return (
    <ul className="mission-rewards">
      <li>
        通常{claimed ? "（受取済み）" : ""}　
        {Object.entries(mission.reward)
          .map(
            ([key, value]) =>
              `${rewardLabels[key as keyof MissionReward]} ${value}`,
          )
          .join("・")}
      </li>
      <li>
        特別{specialClaimed ? "（受取済み）" : ""}　芽吹きメダル{" "}
        {mission.special.medals}枚
        {mission.special.potion && `・${potions[mission.special.potion].name}`}
      </li>
    </ul>
  );
}

export function Missions({
  s,
  claim,
  shop,
}: {
  s: State;
  claim: (id?: string, series?: string) => boolean;
  shop: () => void;
}) {
  const [group, select] = useState<MissionGroup>("main");
  const [feedback, setFeedback] = useState("");
  const entries = missionProgress(s);
  const receive = (id?: string, series?: string) => {
    setFeedback(claim(id, series) ? s.notice : "");
  };

  return (
    <>
      <h2 id="mission-heading">ミッション</h2>
      <button onClick={shop}>芽吹きショップ</button>
      <div
        className="economy-navigation"
        role="group"
        aria-label="ミッションの種類"
      >
        {(Object.keys(missionGroups) as MissionGroup[]).map((key) => {
          const count = entries.filter(
            (entry) => entry.mission.group === key && pending(entry),
          ).length;
          return (
            <button
              key={key}
              aria-pressed={group === key}
              onClick={() => select(key)}
            >
              {missionGroups[key]}
              {count > 0 && <small>未受取 {count}</small>}
            </button>
          );
        })}
      </div>
      <button
        className="mission-receive"
        disabled={!entries.some(pending)}
        onClick={() => receive()}
      >
        一括受取
      </button>
      {feedback && <p role="status">{feedback}</p>}
      {group === "achievement"
        ? Object.entries(achievements).map(([series, definition]) => {
            const levels = entries.filter(
              ({ mission }) => mission.series === series,
            );
            const level = levels.filter(({ complete }) => complete).length;
            const next = levels[level];
            return (
              <section key={series} className="economy-card mission-card">
                <h3>
                  {definition.title}　Lv{level}/{levels.length}
                </h3>
                <p>
                  {definition.hint} {definition.count(s).toLocaleString()}体
                  {next
                    ? `・次の目標 ${next.mission.goal.toLocaleString()}体`
                    : "・全レベル達成"}
                </p>
                {levels.some(pending) && (
                  <button
                    className="mission-receive"
                    aria-label={`${definition.title}の達成済み報酬を受取`}
                    onClick={() => receive(undefined, series)}
                  >
                    受取
                  </button>
                )}
                <details>
                  <summary>全レベルの目標と報酬</summary>
                  <ol>
                    {levels.map((entry) => (
                      <li key={entry.mission.id}>
                        <b>
                          {entry.mission.title} ·{" "}
                          {entry.mission.goal.toLocaleString()}体
                        </b>
                        <Rewards {...entry} />
                      </li>
                    ))}
                  </ol>
                </details>
              </section>
            );
          })
        : entries
            .filter(({ mission }) => mission.group === group)
            .map((entry) => {
              const { mission, available, complete, count } = entry;
              return (
                <section key={mission.id} className="economy-card mission-card">
                  <h3>{mission.title}</h3>
                  {available ? (
                    <>
                      <p>{mission.hint}</p>
                      <p>
                        {complete
                          ? pending(entry)
                            ? "達成・未受取"
                            : "受取済み"
                          : `進捗 ${count} / ${mission.goal}`}
                      </p>
                      <Rewards {...entry} />
                      {pending(entry) && (
                        <button
                          className="mission-receive"
                          aria-label={`${mission.title}の報酬を受取`}
                          onClick={() => receive(mission.id)}
                        >
                          受取
                        </button>
                      )}
                    </>
                  ) : (
                    <p>
                      {group === "main"
                        ? "前のメインミッション達成で解放"
                        : "時代・研究の進行で解放"}
                    </p>
                  )}
                </section>
              );
            })}
    </>
  );
}
