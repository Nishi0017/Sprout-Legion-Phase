import {
  achievementMissions,
  missions,
  type Mission,
} from "../content/missions";
import { labRules } from "../content/life";
import { receiveMaterial } from "./materials";
import type { State } from "./game";
import { funds } from "./statistics";

const entries: readonly (Mission & { series?: string })[] = [
  ...missions,
  ...achievementMissions,
];

export function missionProgress(s: State) {
  let mainOpen = true;
  return entries.map((mission) => {
    const count = Math.min(mission.count(s), mission.goal);
    const available =
      mission.group === "main" ? mainOpen : (mission.available?.(s) ?? true);
    const complete = available && count >= mission.goal;
    if (mission.group === "main") mainOpen = complete;
    return {
      mission,
      count,
      available,
      complete,
      specialClaimed: s.missionClaims[specialKey(mission)] === true,
      claimed: s.missionClaims[normalKey(mission)] === true,
    };
  });
}

// Receipt keys identify reward bundles independently of mission completion.
const normalKey = (mission: Mission) => `${mission.id}:normal`;

const specialKey = (mission: Mission) => `${mission.id}:special`;

export function claimMissions(
  s: State,
  id?: string,
  special?: boolean,
  series?: string,
) {
  let claimed = 0;
  let blocked = 0;
  for (const {
    mission,
    complete,
    claimed: normal,
    specialClaimed,
  } of missionProgress(s)) {
    if (
      !complete ||
      (id !== undefined && mission.id !== id) ||
      (series !== undefined && mission.series !== series)
    )
      continue;

    if (special !== true && !normal) {
      const { stock = 0, points = 0, gold = 0, slimeSoul = 0 } = mission.reward;
      if (points && s.lab.points + points > labRules.cap) blocked++;
      else {
        funds(s, "mission", gold);
        receiveMaterial(s, "stock", stock);
        s.lab.points += points;
        s.souls.slime += slimeSoul;
        s.missionClaims[normalKey(mission)] = true;
        claimed++;
      }
    }
    if (special !== false && !specialClaimed) {
      const { medals, potion } = mission.special;
      s.shop.medals += medals;
      if (potion) s.shop.owned[potion] = (s.shop.owned[potion] ?? 0) + 1;
      s.missionClaims[specialKey(mission)] = true;
      claimed++;
    }
  }
  const waiting = blocked
    ? `保管枠に空きがなく、${blocked}件の報酬が未受取です`
    : "";
  if (!claimed) return waiting || "受け取れるミッション報酬がありません";
  s.notice =
    `${claimed}件の報酬を受け取りました` + (waiting ? `。${waiting}` : "");
  s.noticeUntil = s.clock + 35;
  return "";
}
