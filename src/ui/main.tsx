import { enemies, enemyArea, enemyHP } from "../content/enemies";
import { displayGold } from "../core/gold";
import { lifetimeRange } from "../core/allies";
import { purchasesPaused, recoveryWave } from "../core/recovery";
import {
  commandMilestone,
  discoveryMilestone,
  MilestoneNotice,
  type Milestone,
} from "./Milestone";
import { Construction } from "./Construction";
import { BattleReward } from "./BattleReward";
import type { Victory } from "../core/battleEvents";
import { collectionFull } from "../core/drops";
import { guidance } from "../core/tutorial";
import { Economy } from "./Economy";
import { beds, residents } from "../core/estate";
import { battleDefinition, full, nextBattle } from "../core/game";
import { WaveTrack } from "./WaveTrack";
import { bossWave, lastStoryWave, waveLabel } from "../content/rules";
import Phaser from "phaser";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { command, initial, rescue, type State, type Tool } from "../core/game";
import { Staff, Plans } from "./management";
import {
  economy,
  stepMs,
  gate,
  crops,
  housing,
  type Crop,
  type Building,
} from "../content/rules";
import { MapScene, type FarmFeedback } from "../rendering/map";
import "./style.css";

import { Session } from "../persistence/session";
import { SavePanel, Recovery } from "./SavePanel";
import { playSound } from "./sound";
import { goldEffects } from "./goldEffects";
const s = initial();
const compactCombat = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const session = new Session(s, () => update());
const tools = {
  auto: "おまかせ",
  plant: "種まき",
  water: "水やり",
  harvest: "収穫",
};
const automatic: Record<State["plots"][number]["stage"], Tool | null> = {
  empty: "plant",
  seed: "water",
  wet: null,
  ready: "harvest",
};
const automaticHints = {
  empty: "空いた畑をタップ・なぞって種をまこう",
  seed: "種をまいた畑をタップ・なぞって水やり",
  wet: "成長中。畑をタップすると残り時間を確認できます",
  ready: "育った畑をタップ・なぞって収穫しよう",
};
let tool: keyof typeof tools = "plant",
  message = "",
  until = 0;
let lastReward: { event: Victory; expires: number } | null = null;

function visibleReward() {
  return lastReward && s.clock < lastReward.expires ? lastReward.event : null;
}

function hint() {
  if (s.clock < until) return message;
  if (
    s.result !== "fight" &&
    full(
      s,
      s.result === "won"
        ? (nextBattle(s) ?? s.wave)
        : recoveryWave(s) || s.wave,
    )
  )
    return collectionFull(s)
      ? "倉庫満杯　経営 → 在庫で売却すると回収を再開します"
      : "戦場の素材枠不足　光る素材を回収するか、消滅を待ってください";
  if (rescue(s)) return "緊急種あり！ 空の畑に無料で植えて Wave 1-1 に再挑戦";
  const target = recoveryWave(s);
  if (purchasesPaused(s)) return "出撃待ち。種・稚体の自動購入を停止中";
  if (target)
    return s.units.length < s.recovery.minimum
      ? `敗北。Wave ${waveLabel(target)} へ補充待ち ${s.units.length}/${s.recovery.minimum} 体`
      : `敗北。Wave ${waveLabel(target)} へ再出撃準備中`;
  const step = guidance(s);
  const guideText =
    tool === "auto" && step?.stage ? automaticHints[step.stage] : step?.text;
  if (s.result === "lost")
    return (
      "敗北。 " +
      (guideText ??
        (s.units.length
          ? "左右でWaveを選び、出撃できます。"
          : "農場で仲間を育てましょう。"))
    );
  if (guideText) return guideText;
  if (s.clock < s.noticeUntil) return s.notice;
  const blocked = s.workers.find((w) => w.blocked);
  if (blocked) return blocked.blocked;
  if (s.preparing)
    return s.units.length
      ? "準備中。出撃するタイミングを選べます"
      : "準備中。農場で仲間を育てましょう";
  if (s.result === "won")
    return s.repeat
      ? "勝利！ まもなく再出撃"
      : nextBattle(s)
        ? "勝利！ 次の Wave に自動進行します"
        : "最終 Wave 攻略！ 左右で再戦する Wave を選べます";
  if (s.workers.some((w) => w.job === "farmer"))
    return s.repeat
      ? "自動栽培中　収穫した仲間は順に出撃します"
      : "自動栽培中　戦闘を繰り返すには自動周回を ON に";
  if (s.plots.some((p) => p.stage === "ready"))
    return tool === "auto"
      ? automaticHints.ready
      : "「収穫」を選んで、育った畑をタップ・なぞる";
  if (s.plots.some((p) => p.stage === "seed"))
    return tool === "auto"
      ? automaticHints.seed
      : "「水やり」を選んで、種をまいた畑をタップ・なぞる";
  if (s.plots.some((p) => p.stage === "wet"))
    return tool === "auto"
      ? automaticHints.wet
      : "成長中 … ゲージが満ちたら収穫";
  if (s.result === "fight") return "自動戦闘中　畑で次の仲間を育てよう";
  return tool === "auto"
    ? automaticHints.empty
    : "空いた畑で種まき。栽培設定で作物を変更できます";
}
const milestones: Milestone[] = [];
let currentMilestone:
  { item: Milestone; expires: number; id: number } | undefined;
let milestoneId = 0;

const snapshot = () =>
  JSON.stringify([
    session.status,
    session.report,
    session.savedAt,
    s.advanced,
    s.studies,
    s.feed,
    s.gear,
    s.advanced
      ? s.sites
          .filter((b) => b.batch)
          .map(({ batch: p }) => [
            p?.ready,
            p?.fry,
            p?.paused,
            p?.parent?.id,
            Math.ceil((p?.remaining ?? 0) / 10),
          ])
      : null,
    s.money,
    s.stats.discovered,
    s.stats.unreadDiscoveries,
    s.stats.automationReached,
    currentMilestone?.id,
    s.stats.produced,
    s.stats.kills,
    s.revision,
    s.stock,
    s.drops.length,
    s.cart.load,
    s.skills,
    s.stats.produced,
    s.stats.enemyKills,
    s.souls,
    s.lab,
    s.power,
    s.frontierLevel,
    s.longevity,
    s.collector,
    s.haul,
    s.wave,
    s.best,
    s.units.length,
    s.gateHP,
    s.enemies.length,
    bossWave(s.wave)
      ? s.enemies.find((enemy) => !enemy.enemy || enemy.enemy === "warden")?.hp
      : null,
    visibleReward(),
    s.result,
    s.preparing,
    s.recovery,
    Math.ceil((s.restart * stepMs) / 1000),
    s.repeat,
    s.workers.map((w) => [w.id, w.job, w.target, !!w.work, w.blocked]),
    s.unlocked,
    s.plots.map((p) => p.plan),
    s.tutorial,
    guidance(s)?.target,
    hint(),
    tool,
    s.units.filter((u) => u.x < gate.x).length,
  ]);
let update = () => {};
let gold: ReturnType<typeof goldEffects> | undefined;
function send(action: Parameters<typeof command>[1]) {
  if (session.status !== "playing") return false;
  const stocked = s.stock;
  const hadAutomation = s.stats.automationReached;
  message = command(s, action);
  if (!message) {
    const achievement = commandMilestone(s, action, hadAutomation);
    if (achievement) milestones.push(achievement);
    else if (action.type === "sell") {
      gold?.show(stocked * economy.sale);
      playSound("coin");
    } else if (
      action.type === "build" ||
      action.type === "level" ||
      action.type === "move"
    )
      playSound("build");
    else if (
      action.type !== "skipGuide" &&
      action.type !== "stopFollow" &&
      action.type !== "readDiscovery"
    )
      playSound("ui");
    session.save();
  }
  until = message ? s.clock + 24 : 0;
  update();
  return !message;
}
function collectDrops(ids: number[]) {
  if (session.status !== "playing") return;
  let error = "";
  let collected = false;
  for (const id of ids) {
    error = command(s, { type: "collectDrop", id });
    if (error) break;
    collected = true;
  }
  if (collected) {
    playSound("material");
    session.save();
  }
  message = error;
  until = message ? s.clock + 24 : 0;
  update();
}
function tendPlots(
  indices: number[],
  harvestedBefore?: number,
): FarmFeedback[] {
  if (session.status !== "playing") return [];
  const dragging = harvestedBefore !== undefined;
  const feedback: FarmFeedback[] = [];
  let error = "";
  let remaining: number | undefined;
  for (const index of indices) {
    const plot = s.plots[index];
    const action = tool === "auto" ? automatic[plot.stage] : tool;
    if (!action) {
      if (!dragging) remaining ??= Math.ceil((plot.left * stepMs) / 1000);
      continue;
    }
    if (dragging && action !== automatic[plot.stage]) continue;
    const id = s.nextId;
    const result = command(s, { type: action, index });
    if (result) error ||= result;
    else
      feedback.push({
        tile: plot.tile,
        action,
        unitId: action === "harvest" ? id : undefined,
      });
  }
  if (dragging && !feedback.length && !error) return feedback;
  if (feedback.length) {
    const harvested = feedback.filter(
      (entry) => entry.action === "harvest",
    ).length;
    if (harvested) {
      const first = harvestedBefore ?? 0;
      for (let i = 0; i < harvested; i++)
        playSound("harvest", i * 0.065, 2 ** (Math.min(first + i, 5) / 12));
    } else
      playSound(
        feedback.some(({ action }) => action === "water") ? "water" : "plant",
      );
    session.save();
  }
  message =
    error ||
    (!feedback.length && remaining !== undefined
      ? `成長中　あと約 ${remaining} 秒`
      : "");
  until = message ? s.clock + 24 : 0;
  update();
  return feedback;
}
const scene = new MapScene(
  s,
  tendPlots,
  collectDrops,
  () => update(),
  () => {
    if (s.tutorial === "follow") send({ type: "stopFollow" });
  },
  () => session.status === "playing" && !document.hidden,
  (event, origin) => {
    if (event.kind === "victory") {
      lastReward = { event, expires: s.clock + (event.first ? 80 : 22) };
      if (event.bonus) gold?.show(event.bonus, undefined, true);
      if (event.first || bossWave(event.wave)) playSound("victory");
    } else if (event.gold) {
      gold?.show(event.gold, origin);
      playSound("kill");
      playSound("coin");
    } else {
      playSound(
        event.kind === "heal"
          ? "heal"
          : event.defeated
            ? "fall"
            : event.ranged
              ? "shot"
              : "hit",
      );
    }
  },
);
function App() {
  const balance = useRef<HTMLElement>(null);
  const goldLayer = useRef<HTMLDivElement>(null);
  const [panel, open] = useState<
    "staff" | "plan" | "economy" | "skills" | "save" | null
  >(null);
  const [building, setBuilding] = useState(false);
  const [buildRequest, setBuildRequest] = useState<{
    serial: number;
    kind?: Building;
  }>({ serial: 0 });
  function startBuilding(kind?: Building) {
    open(null);
    setMapCrop(null);
    scene.selectBeds(null);
    scene.focusMap(false);
    setBuildRequest(({ serial }) => ({ serial: serial + 1, kind }));
    setBuilding(true);
  }
  const [mapCrop, setMapCrop] = useState<Crop | null>(null);
  function chooseMapCrop(crop: Crop) {
    setBuilding(false);
    setMapCrop(crop);
    scene.selectBeds((indices) => send({ type: "planBeds", crop, indices }));
  }
  const guide = guidance(s);
  const reward = visibleReward();
  const boss =
    bossWave(s.wave) && s.result === "fight"
      ? s.enemies.find(
          (enemy) => enemy.enemy === "warden" || enemy.enemy === undefined,
        )
      : undefined;
  const def = battleDefinition(s);
  const bossHP = boss ? enemyHP(def, s.wave, "warden") : 0;
  const mark = (target: string) =>
    guide?.target === target ? "suggest" : undefined;
  const plan = s.plots[0].plan;
  const same = s.plots.every((p) => p.plan === plan);
  const [, set] = useState(snapshot);
  useEffect(() => {
    let last = snapshot();
    let wasPlaying = false;
    let known = [...s.stats.discovered];
    gold = goldEffects(goldLayer.current!, balance.current!);
    update = () => {
      const playing = session.status === "playing";
      if (playing && wasPlaying && known.length !== s.stats.discovered.length) {
        for (const kind of s.stats.discovered)
          if (!known.includes(kind))
            milestones.push(
              discoveryMilestone(kind, s.stats.discovered.length),
            );
      }
      if (!wasPlaying || known.length !== s.stats.discovered.length)
        known = [...s.stats.discovered];
      wasPlaying = playing;
      if (!playing) {
        milestones.length = 0;
        currentMilestone = undefined;
      } else if (!currentMilestone || currentMilestone.expires <= s.clock) {
        const item = milestones.shift();
        currentMilestone = item
          ? { item, expires: s.clock + 38, id: ++milestoneId }
          : undefined;
        if (item) playSound(item.kind);
      }
      const next = snapshot();
      if (last !== next) {
        last = next;
        set(next);
      }
    };
    session.load();
    const visibility = () => {
      if (document.hidden) {
        lastReward = null;
        gold?.clear();
        session.hide();
      } else session.wake();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", () => session.hide());
    window.addEventListener("pageshow", visibility);
    const timer = setInterval(() => session.save(), 15000);
    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: "world",
      pixelArt: true,
      scene,
      scale: { mode: Phaser.Scale.RESIZE },
      banner: false,
      audio: { noAudio: true },
    });
    return () => {
      clearInterval(timer);
      gold?.clear();
      gold = undefined;
      game.destroy(true);
    };
  }, []);
  return (
    <main>
      <header>
        <h1>
          <i>◆</i> Sprout Legion
        </h1>
        <strong ref={balance} title={s.money + " G"}>
          {displayGold(s.money)} G
        </strong>
        <div>軍団 {s.units.filter((u) => u.ranch === undefined).length} 体</div>
        <div title="収穫・受け取りからのゲーム内時間。取り置きや離席中も経過します。">
          寿命 {lifetimeRange(s).join("〜")} 秒
        </div>
        <div>
          Wave {waveLabel(s.wave)}{" "}
          <small>最高 {s.best ? waveLabel(s.best) : "—"}</small>
        </div>
      </header>
      <div className="gold-effects" ref={goldLayer} aria-hidden="true" />
      <article
        className={
          building ? "construction-map" : mapCrop ? "crop-edit-map" : undefined
        }
      >
        <div className="map-controls">
          <nav>
            <button onClick={() => scene.focusMap(false)}>農場</button>
            <button
              className={mark("battle")}
              onClick={() => {
                setBuilding(false);
                scene.focusMap(true);
              }}
            >
              戦場
            </button>
            <button aria-label="縮小" onClick={() => scene.zoomBy(0.8)}>
              −
            </button>
            <button aria-label="拡大" onClick={() => scene.zoomBy(1.25)}>
              ＋
            </button>
            <button
              className={mark("build")}
              aria-pressed={building}
              onClick={() => {
                if (building) setBuilding(false);
                else
                  startBuilding(
                    guide?.target === "build" ? "house" : undefined,
                  );
              }}
            >
              建設
            </button>
          </nav>
          <div className="management">
            <button className={mark("staff")} onClick={() => open("staff")}>
              雇用 {residents(s)}/{beds(s)}
            </button>
            <button onClick={() => open("plan")}>栽培設定</button>
            <button className={mark("economy")} onClick={() => open("economy")}>
              経営
              {s.stats.unreadDiscoveries.length > 0 && (
                <span className="catalog-dot" aria-hidden="true" />
              )}
            </button>
            <button onClick={() => open("save")}>保存・案内</button>
          </div>
        </div>
        <div id="world" />
        <div
          className={`milestone-layer${panel ? " over-panel" : ""}`}
          aria-live="polite"
          aria-atomic="true"
        >
          {currentMilestone && (
            <MilestoneNotice
              key={currentMilestone.id}
              item={currentMilestone.item}
              art={
                currentMilestone.item.species
                  ? scene.portrait(currentMilestone.item.species)
                  : undefined
              }
            />
          )}
        </div>
        {reward && (
          <BattleReward
            reward={reward}
            dismiss={() => {
              lastReward = null;
              update();
            }}
          />
        )}
      </article>
      {building && (
        <Construction
          key={buildRequest.serial}
          initialKind={buildRequest.kind}
          state={s}
          scene={scene}
          send={send}
          close={() => setBuilding(false)}
        />
      )}
      {mapCrop && (
        <div
          className="crop-edit-toolbar"
          role="group"
          aria-label="栽培範囲指定"
        >
          <b>栽培範囲指定中</b>
          <div
            className="crop-edit-choices"
            role="group"
            aria-label="植える種類"
          >
            {s.unlocked.map((crop) => (
              <button
                key={crop}
                aria-pressed={mapCrop === crop}
                onClick={() => chooseMapCrop(crop)}
              >
                {crops[crop].name}
              </button>
            ))}
          </div>
          <button
            onClick={() => {
              scene.selectBeds(null);
              setMapCrop(null);
            }}
          >
            範囲指定を終了
          </button>
        </div>
      )}
      {session.report && (
        <button
          className="report"
          onClick={() => {
            session.report = "";
            update();
          }}
        >
          {session.report}　×
        </button>
      )}
      <aside className="game-guide">
        <span role="status">
          {building && s.clock >= until
            ? "ドラッグで地図を移動・タップでマスを選択"
            : mapCrop && s.clock >= until
              ? `${crops[mapCrop].name}を指定。農場をドラッグ、1マスならタップ`
              : hint()}
        </span>
        {guide && !mapCrop && !building && (
          <button
            className="skip"
            aria-label="チュートリアルをスキップ"
            onClick={() => send({ type: "skipGuide" })}
          >
            スキップ
          </button>
        )}
      </aside>
      <footer>
        <section>
          <h2>
            {same ? crops[plan].name + "栽培" : "混合栽培"}　
            <small>
              {rescue(s)
                ? "緊急スライム無料"
                : tool === "auto"
                  ? "畑をタップ・なぞる"
                  : same
                    ? "種 " +
                      crops[plan].price +
                      " G ・ 成長 " +
                      crops[plan].grow / 10 +
                      "秒"
                    : "栽培設定で確認"}
            </small>
          </h2>
          {(Object.keys(tools) as (keyof typeof tools)[]).map((t) => (
            <button
              key={t}
              className={tool === "auto" ? undefined : mark(t)}
              aria-pressed={tool === t}
              title="畑をタップするか、押したままなぞる"
              onClick={() => {
                tool = t;
                until = 0;
                update();
              }}
            >
              {tools[t]}
            </button>
          ))}
        </section>
        <section>
          <h2>
            {
              { idle: "出撃準備", fight: "戦闘中", lost: "敗北", won: "勝利" }[
                s.result
              ]
            }
            　
            <small
              title={[
                ...new Set(
                  s.enemies.map((u) => enemies[u.enemy ?? "sprig"].name),
                ),
              ].join("・")}
            >
              {bossWave(s.wave) ? "ボス " : ""}・ {def.element}属性　門{" "}
              {s.gateHP}/{gate.hp}
              　移動 {s.units.filter((u) => u.x < gate.x).length}　敵{" "}
              {s.result === "idle" ? def.count : s.enemies.length}
            </small>
          </h2>
          {((s.result === "idle" && s.wave > lastStoryWave + 1) ||
            (!s.legacyBattle &&
              s.enemies.some(
                (enemy) => enemy.enemy && enemyArea(enemy.enemy, s.wave),
              ))) && (
            <small className="area-attack-warning">範囲攻撃あり</small>
          )}
          {boss && (
            <label className="boss-health" title={`${boss.hp} / ${bossHP}`}>
              ボス HP {compactCombat.format(boss.hp)}/
              {compactCombat.format(bossHP)}
              <progress value={boss.hp} max={bossHP} />
            </label>
          )}
          <WaveTrack s={s} send={send} />
        </section>
      </footer>
      <p>
        戦場の敵素材をタップ・なぞって回収　・　ドラッグで移動　・　ピンチ／ホイールで拡大縮小　・　収穫で初出撃
      </p>
      {panel && (
        <div className="shade" onClick={() => open(null)}>
          <div
            className="panel split"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panelContent">
              <button className="close" onClick={() => open(null)}>
                閉じる
              </button>
              {panel === "save" ? (
                <SavePanel
                  session={session}
                  select={(wave) => send({ type: "away", wave })}
                />
              ) : panel === "economy" || panel === "skills" ? (
                <Economy
                  key={panel}
                  initialTab={panel === "skills" ? "スキルツリー" : "在庫"}
                  s={s}
                  send={send}
                  place={startBuilding}
                  portrait={(kind) => scene.portrait(kind)}
                  go={(place) => {
                    if (place === "battle") {
                      open(null);
                      setBuilding(false);
                      setMapCrop(null);
                      scene.selectBeds(null);
                      scene.focusMap(true);
                    }
                  }}
                />
              ) : panel === "staff" ? (
                <Staff
                  s={s}
                  send={send}
                  buildHouse={() => startBuilding("house")}
                />
              ) : (
                <Plans
                  s={s}
                  showSkills={() => open("skills")}
                  send={send}
                  selectOnMap={(crop) => {
                    open(null);
                    scene.focusMap(false);
                    chooseMapCrop(crop);
                  }}
                />
              )}
            </div>
            <div role="alert">{s.clock < until ? message : ""}</div>
          </div>
        </div>
      )}
      {session.status !== "playing" && <Recovery session={session} />}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
