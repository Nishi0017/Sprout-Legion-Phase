import { goldValue } from "./gold";
import type { State } from "./game";
import { gate, jobs } from "../content/rules";
import { beds, buildCost } from "./estate";
export const modes = ["intro", "follow", "manual", "skip", "done"] as const;
export type Tutorial = (typeof modes)[number];
type Guidance = {
  target: string;
  stage?: State["plots"][number]["stage"];
  text: string;
};

export function guidance(s: State): Guidance | null {
  if (s.tutorial === "skip" || s.tutorial === "done") return null;
  if (s.best && s.result !== "lost" && !s.preparing) {
    const needHouse = !beds(s);
    const cost = needHouse ? buildCost(s, "house") : jobs.plant.cost;
    if (goldValue(s.money) < cost) {
      if (s.stock)
        return {
          target: "economy",
          text: "雇用資金は「経営」→ 在庫で素材を売却",
        };
      if (s.units.length)
        return s.result === "fight"
          ? { target: "battle", text: "雇用資金を集めよう。戦闘は自動です" }
          : {
              target: "wave",
              text: "攻略済み Wave を選んで出撃し、雇用資金を集めよう",
            };
    } else if (needHouse)
      return {
        target: "build",
        text: `「建設」で住宅を建てよう（${cost} G）。空きマスを押して確認し、もう一度押すと建設できます。`,
      };
    else
      return {
        target: "staff",
        text:
          s.result === "won"
            ? "初勝利！「雇用」で種まき係を雇おう"
            : "「雇用」で種まき係を雇おう",
      };
  }
  if ((s.preparing || s.result === "lost") && s.units.length)
    return {
      target: "deploy",
      text: "仲間が揃ったら「出撃」を押して再挑戦しよう",
    };
  if (s.units.length && s.result === "fight") {
    if (s.plots.some((p) => p.stage === "ready"))
      return {
        target: "harvest",
        stage: "ready",
        text: "「収穫」で残りの仲間も出撃できます",
      };
    if (s.tutorial === "follow" && s.units[0].x < gate.x)
      return { target: "follow", text: "初出撃！ ドラッグで追跡解除" };
    return {
      target: "battle",
      text:
        s.tutorial === "follow"
          ? "自動戦闘中。ドラッグで追跡解除"
          : "「戦場」で自動戦闘を見よう",
    };
  }
  if (s.plots.some((p) => p.stage === "ready"))
    return {
      target: "harvest",
      stage: "ready",
      text: "「収穫」→ 黄色い枠の仲間を出撃",
    };
  if (s.plots.some((p) => p.stage === "seed"))
    return {
      target: "water",
      stage: "seed",
      text: "「水やり」→ 黄色い枠の種に水をあげよう",
    };
  if (s.plots.some((p) => p.stage === "wet"))
    return {
      target: "wait",
      stage: "wet",
      text: "成長中。青いゲージが満ちるまで待とう",
    };
  if (s.held.length && !s.units.length)
    return {
      target: "economy",
      text: "農場マップの「建設」で畑の取り置きを減らすと出撃",
    };
  return {
    target: "plant",
    stage: "empty",
    text: "「種まき」→ 黄色い枠の畑を押そう",
  };
}
