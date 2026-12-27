import { Tooltips } from "./Tooltips";
import { AwayResult } from "./AwayResult";
import { buildings } from "../content/rules";
import { taskLabel } from "../core/village";
import { goldValue } from "../core/gold";
import { collectorCount, transitMaterials } from "../core/estate";
import { Renown } from "./Renown";
import { PotionShop, remainingSeconds } from "./PotionShop";
import { potionIds } from "../content/potions";
import { missionProgress } from "../core/missions";
import { Missions } from "./Missions";
import { enemies, enemyArea, enemyHP } from "../content/enemies";
import { displayGold } from "../core/gold";
import { lifetimeRange } from "../core/allies";
import {
  purchasesPaused,
  recoveryStalled,
  recoveryWave,
  sortieCount,
} from "../core/recovery";
import {
  commandMilestone,
  discoveryMilestone,
  MilestoneNotice,
  type Milestone,
} from "./Milestone";
import { Construction } from "./Construction";
import { BattleReward } from "./BattleReward";
import type { Victory } from "../core/battleEvents";
import { guidance } from "../core/tutorial";
import { Economy } from "./Economy";
import { beds, residents } from "../core/estate";
import { battleDefinition } from "../core/game";
import { WaveTrack } from "./WaveTrack";
import { bossWave, lastStoryWave, waveLabel } from "../content/rules";
import Phaser from "phaser";
import { createRoot } from "react-dom/client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { activateSound, playSound } from "./sound";
import { goldEffects } from "./goldEffects";
const s = initial();
const compactCombat = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const session = new Session(s, () => update());
type MapMode = "work" | "collect" | null;
let tool: MapMode = null,
  message = "",
  until = 0;
const samples: { second: number; balance: bigint }[] = [];
function netIncome() {
  const oldest = samples[0];
  const newest = samples.at(-1);
  return oldest && newest && newest.second - oldest.second >= 60
    ? newest.balance - oldest.balance
    : null;
}
let lastReward: { event: Victory; expires: number } | null = null;

function visibleReward() {
  return lastReward && s.clock < lastReward.expires ? lastReward.event : null;
}

function hint() {
  if (s.clock < until) return message;
  if (rescue(s)) return "緊急種あり！ 空の畑に無料で植えて Wave 1-1 に再挑戦";
  const target = recoveryWave(s);
  if (purchasesPaused(s)) return "出撃待ち。種・稚体の自動購入を停止中";
  if (target) {
    const army = sortieCount(s);
    return army < s.recovery.minimum
      ? `敗北。Wave ${waveLabel(target)} へ補充待ち。出撃可能 ${army} 体 / 必要 ${s.recovery.minimum} 体${recoveryStalled(s) ? `。到達困難の可能性あり（待機中の最大 ${s.recoveryWait?.peak} 体）` : ""}`
      : `敗北。Wave ${waveLabel(target)} へ再出撃準備中`;
  }
  const step = guidance(s);
  if (s.result === "lost")
    return "敗北。 " + (step?.text ?? "農場で仲間を育てて再挑戦");
  if (
    s.result === "fight" &&
    s.clock < s.noticeUntil &&
    s.notice.startsWith("敗北から復帰")
  )
    return s.notice;
  if (step) return step.text;
  if (s.clock < s.noticeUntil) return s.notice;
  const blocked = s.workers.find((w) => w.blocked);
  if (blocked) return blocked.blocked;
  if (s.result === "fight") return "戦闘中。敵をタップして援護できます";
  if (s.plots.some((p) => p.stage === "ready"))
    return "「回収」で育った仲間を収穫";
  if (tool === "work") {
    const prices = [
      ...new Set(
        s.plots
          .filter((p) => p.stage === "empty")
          .map((p) => crops[p.plan].price),
      ),
    ];
    return prices.length
      ? `作業する畑・施設をタップ・なぞる。種 ${prices.sort((a, b) => a - b).join(" / ")} G`
      : "水やり・生産開始する畑や施設をタップ・なぞる";
  }
  if (tool === "collect")
    return "育った仲間や完成品、戦場の素材をタップ・なぞって回収";
  return "施設をタップして詳細を表示。手作業は「作業」から";
}

const milestones: Milestone[] = [];
let currentMilestone:
  { item: Milestone; expires: number; id: number } | undefined;
let milestoneId = 0;

const snapshot = () =>
  JSON.stringify([
    session.status,
    session.progress,
    session.awayMs,
    session.report,
    netIncome()?.toString(),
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
            p?.priority,
            p?.sendAll,
            p?.requestUntil,
            p?.parent?.id,
            Math.ceil((p?.remaining ?? 0) / 10),
          ])
      : null,
    s.money,
    s.stats.discovered,
    s.stats.unreadDiscoveries,
    s.stats.automationReached,
    s.missionClaims,
    s.shop.medals,
    s.shop.owned,
    potionIds.map((id) => remainingSeconds(s, id, session.now())),
    currentMilestone?.id,
    s.stats.produced,
    s.stats.kills,
    s.stats.tapKills,
    s.renown,
    s.revision,
    s.sites.flatMap((b) =>
      b.factory
        ? [
            [
              b.factory.recipe,
              b.factory.paused,
              b.factory.priority,
              b.factory.requestUntil,
              b.factory.cycle ? Math.ceil(b.factory.cycle.left / 10) : null,
            ],
          ]
        : [],
    ),
    s.sites.flatMap((b) =>
      b.mine
        ? [
            [
              b.tile,
              b.mine.earned,
              Math.ceil(((b.mine.cycle?.left ?? 0) * stepMs) / 1000),
            ],
          ]
        : [],
    ),
    s.stock,
    s.drops.length,
    transitMaterials(s),
    s.cart.target,
    s.extraCarts.map((c) => [c.load, c.target]),
    s.logistics,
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
    s.lastDefeatedWave,
    s.best,
    s.units.length,
    s.advanced
      ? s.units.flatMap((u) => (u.ranch === undefined ? [] : [u.ranch]))
      : null,
    s.gateHP,
    s.enemies.length,
    bossWave(s.wave)
      ? s.enemies.find((enemy) => !enemy.enemy || enemy.enemy === "warden")?.hp
      : null,
    visibleReward(),
    s.result,
    s.preparing,
    s.recovery,
    recoveryStalled(s),
    s.recoveryWait?.peak,
    s.renown.levels.attack,
    Math.ceil((s.restart * stepMs) / 1000),
    s.sortieMode,
    s.sortieStopped,
    s.discardedMaterials,
    s.refundOverflow,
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
  if (!scene.beforeInput()) return false;
  const balanceBefore = s.money;
  const hadAutomation = s.stats.automationReached;
  message = command(s, action);
  if (!message) {
    const achievement = commandMilestone(s, action, hadAutomation);
    if (achievement) milestones.push(achievement);
    else if (action.type === "sell") {
      gold?.show((goldValue(s.money) - goldValue(balanceBefore)).toString());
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
  if (
    message &&
    (action.type === "tend" ||
      action.type === "lab" ||
      action.type === "produceFactory")
  )
    session.save();
  until = message ? s.clock + 24 : 0;
  update();
  return !message;
}
function collectDrops(ids: number[]) {
  if (!scene.beforeInput()) return;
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
function tendPlots(tiles: number[], harvestedBefore?: number): FarmFeedback[] {
  if (!scene.beforeInput()) return [];
  const dragging = harvestedBefore !== undefined;
  const feedback: FarmFeedback[] = [];
  let error = "";
  let remaining: number | undefined;
  for (const tile of tiles) {
    const index = s.plots.findIndex((plot) => plot.tile === tile);
    const plot = s.plots[index];
    if (!plot) {
      const site = s.sites.find((site) => site.tile === tile);
      if (!site) continue;
      if (site.batch) {
        if (
          (tool === "collect" && site.batch.ready.length) ||
          (tool === "work" && !site.batch.ready.length && !site.batch.remaining)
        ) {
          send({ type: "tend", tile });
          error ||= message;
        } else if (!dragging)
          error ||=
            tool === "collect"
              ? "回収できる完成品はありません"
              : taskLabel(site);
      } else if (site.factory && tool === "work") {
        send({ type: "produceFactory", tile });
        error ||= message;
      } else if (!dragging)
        error ||= site.mine
          ? "採掘所は自動稼働し、完了時に入金します"
          : site.factory
            ? "完成品は自動で受け取ります。保管枠が空くと再開します"
            : "詳細はモードを閉じて施設をタップ";
      continue;
    }
    const action: Tool | null =
      tool === "work"
        ? plot.stage === "empty"
          ? "plant"
          : plot.stage === "seed"
            ? "water"
            : null
        : tool === "collect" && plot.stage === "ready"
          ? "harvest"
          : null;
    if (!action) {
      if (!dragging && plot.stage === "wet")
        remaining ??= Math.ceil((plot.left * stepMs) / 1000);
      else if (!dragging)
        error ||=
          plot.stage === "ready"
            ? "「回収」で育った仲間を収穫できます"
            : "まだ収穫できません";
      continue;
    }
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
  () => session.now(),
  (run, forInput) => session.advanceForeground(run, forInput),
  (id, now, show) => {
    if (!scene.beforeInput()) return;
    if (!command(s, { type: "tapEnemy", id, now }, false, false, false, show)) {
      session.save();
      update();
    }
  },
);
const canvasHint = (x: number, y: number) => scene.tooltipAt(x, y);

function App() {
  const balance = useRef<HTMLElement>(null);
  const goldLayer = useRef<HTMLDivElement>(null);
  const pendingMissions = missionProgress(s).filter(
    ({ complete, claimed, specialClaimed }) =>
      complete && (!claimed || !specialClaimed),
  ).length;
  const [panel, open] = useState<
    | "management"
    | "catalog"
    | "staff"
    | "plan"
    | "economy"
    | "skills"
    | "save"
    | "missions"
    | "shop"
    | "renown"
    | null
  >(null);
  const [detail, setDetail] = useState<number | null>(null);
  const [economyTab, setEconomyTab] = useState("在庫");
  const [mapMenu, showMapMenu] = useState(false);
  function setMode(mode: MapMode) {
    tool = mode;
    scene.mode = mode;
    until = 0;
    update();
  }
  const openArea = (area: typeof panel) => {
    showMapMenu(false);
    setBuilding(false);
    setDetail(null);
    setMapCrop(null);
    scene.selectBeds(null);
    setMode(null);
    open(panel === area ? null : area);
  };
  const openEconomy = (tab: string) => {
    setDetail(null);
    setEconomyTab(tab);
    open("economy");
  };
  scene.inspect = (tile) => {
    open(null);
    showMapMenu(false);
    setDetail(tile);
  };
  const [building, setBuilding] = useState(false);
  const [buildRequest, setBuildRequest] = useState<{
    serial: number;
    kind?: Building;
    tile?: number;
  }>({ serial: 0 });
  function startBuilding(kind?: Building) {
    open(null);
    setDetail(null);
    setMode(null);
    showMapMenu(false);
    setMapCrop(null);
    scene.selectBeds(null);
    setBuildRequest(({ serial }) => ({ serial: serial + 1, kind }));
    setBuilding(true);
  }
  const [mapCrop, setMapCrop] = useState<Crop | null>(null);
  const selectingCrops = mapCrop !== null;
  useLayoutEffect(() => {
    if (building || selectingCrops) scene.focusMap(false);
  }, [building, selectingCrops, buildRequest.serial]);
  function chooseMapCrop(crop: Crop) {
    setBuilding(false);
    setMode(null);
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
  const net = netIncome();
  const working =
    s.workers.filter((w) => w.target !== null && !w.blocked).length +
    [s.cart, ...s.extraCarts]
      .slice(0, collectorCount(s))
      .filter((cart) => cart.target !== undefined || cart.load > 0).length;
  const selectedSite = s.sites.find((site) => site.tile === detail);
  const selectedPlot = s.plots.find((plot) => plot.tile === detail);
  const [, set] = useState(snapshot);
  useEffect(() => {
    let last = snapshot();
    let wasPlaying = false;
    let known = [...s.stats.discovered];
    gold = goldEffects(goldLayer.current!, balance.current!);
    update = () => {
      const playing = session.status === "playing";
      if (!playing || !wasPlaying) samples.length = 0;
      if (playing) {
        const second = Math.floor(performance.now() / 1000);
        const current = { second, balance: goldValue(s.money) };
        if (samples.at(-1)?.second === second)
          samples[samples.length - 1] = current;
        else samples.push(current);
        while (samples.length > 1 && samples[1].second <= second - 60)
          samples.shift();
      }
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
    const enableAudio = () => void activateSound();
    document.addEventListener("pointerdown", enableAudio);
    document.addEventListener("keydown", enableAudio);
    session.load();
    const visibility = () => {
      if (document.hidden) {
        lastReward = null;
        gold?.clear();
        session.hide();
      } else session.wake();
    };
    document.addEventListener("visibilitychange", visibility);
    const suspend = () => session.hide();
    window.addEventListener("pagehide", suspend);
    document.addEventListener("freeze", suspend);
    document.addEventListener("resume", visibility);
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
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("pageshow", visibility);
      document.removeEventListener("freeze", suspend);
      document.removeEventListener("resume", visibility);
      document.removeEventListener("pointerdown", enableAudio);
      document.removeEventListener("keydown", enableAudio);
      gold?.clear();
      gold = undefined;
      game.destroy(true);
    };
  }, []);
  return (
    <main className="game-shell">
      <header className="hud" aria-label="現在の経営状況">
        <strong ref={balance} title={s.money + " G"}>
          {displayGold(s.money)} G
        </strong>
        <span
          className="net-income"
          data-negative={net !== null && net < 0n}
          title={
            net === null
              ? "接続中の直近1分の純収支を観測中"
              : `${net} G（直近1分・支出込み）`
          }
        >
          {net === null
            ? "収支 集計中"
            : `${net >= 0n ? "+" : ""}${displayGold(net)} G/分`}
        </span>
        <span title={`軍団上限なし・寿命 ${lifetimeRange(s).join("〜")}秒`}>
          軍団 {compactCombat.format(sortieCount(s))} 体
        </span>
        <span title={`最高 ${s.best ? waveLabel(s.best) : "—"}`}>
          Wave {waveLabel(s.wave)}
        </span>
        <span title={`稼働 / 雇用。住宅定員 ${beds(s)}名`}>
          NPC {working}/{residents(s)}
        </span>
      </header>
      <div className="gold-effects" ref={goldLayer} aria-hidden="true" />
      <div
        className={`game-layout${panel || detail !== null ? " has-panel" : ""}`}
      >
        <div className="play-area">
          <article
            className={
              building
                ? "construction-map"
                : mapCrop
                  ? "crop-edit-map"
                  : undefined
            }
            data-mode={tool || undefined}
          >
            <div className="map-controls">
              <nav aria-label="マップ操作">
                {(
                  [
                    ["work", "♧", "作業"],
                    ["collect", "⬡", "回収"],
                  ] as const
                ).map(([mode, icon, label]) => (
                  <button
                    key={mode}
                    aria-pressed={tool === mode}
                    className={
                      (mode === "work" &&
                        (guide?.target === "plant" ||
                          guide?.target === "water")) ||
                      (mode === "collect" && guide?.target === "harvest")
                        ? "suggest"
                        : undefined
                    }
                    onClick={() => {
                      open(null);
                      setDetail(null);
                      setBuilding(false);
                      setMapCrop(null);
                      scene.selectBeds(null);
                      showMapMenu(false);
                      setMode(tool === mode ? null : mode);
                    }}
                  >
                    <span aria-hidden="true">{icon} </span>
                    {label}
                  </button>
                ))}
                <button
                  className={mark("battle")}
                  aria-expanded={mapMenu}
                  onClick={() => showMapMenu(!mapMenu)}
                >
                  <span aria-hidden="true">⌖ </span>マップ
                </button>
                {tool && (
                  <button
                    className="cross"
                    aria-label="作業・回収モードを終了"
                    onClick={() => setMode(null)}
                  >
                    ×
                  </button>
                )}
                {mapMenu && (
                  <div
                    className="map-menu"
                    role="group"
                    aria-label="移動・ズーム"
                  >
                    <button
                      onClick={() => {
                        scene.focusMap(false);
                        showMapMenu(false);
                      }}
                    >
                      農場
                    </button>
                    <button
                      className={mark("battle")}
                      onClick={() => {
                        scene.focusMap(true);
                        showMapMenu(false);
                      }}
                    >
                      戦場
                    </button>
                    <button aria-label="縮小" onClick={() => scene.zoomBy(0.8)}>
                      −
                    </button>
                    <button
                      aria-label="拡大"
                      onClick={() => scene.zoomBy(1.25)}
                    >
                      ＋
                    </button>
                    <button
                      aria-label="マップメニューを閉じる"
                      onClick={() => showMapMenu(false)}
                    >
                      ×
                    </button>
                  </div>
                )}
              </nav>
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
              initialTile={buildRequest.tile}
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
                className="cross"
                aria-label="栽培範囲指定を終了"
                onClick={() => {
                  scene.selectBeds(null);
                  setMapCrop(null);
                }}
              >
                ×
              </button>
            </div>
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
          <footer className="battle-console">
            <section>
              <h2>
                {
                  {
                    idle: "出撃準備",
                    fight: "戦闘中",
                    lost: "敗北",
                    won: "勝利",
                  }[s.result]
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
        </div>
        {(panel || detail !== null) && (
          <aside
            className={`side-panel${panel === "management" || detail !== null ? " quick-panel" : ""}${panel === "skills" ? " research-panel" : ""}`}
            role="dialog"
            aria-label={
              panel === "shop"
                ? "芽吹きショップ"
                : panel === "missions"
                  ? "ミッション"
                  : panel === "renown"
                    ? "永続強化"
                    : "経営パネル"
            }
          >
            <div className="panel-heading">
              <b>
                {detail !== null
                  ? "施設管理"
                  : {
                      management: "経営",
                      staff: "NPC雇用",
                      plan: "栽培設定",
                      economy: economyTab,
                      skills: "研究",
                      save: "設定・保存",
                      missions: "ミッション",
                      shop: "ショップ",
                      renown: "永続強化",
                      catalog: "図鑑",
                    }[panel!]}
              </b>
              <button
                className="cross"
                aria-label="閉じる"
                onClick={() => {
                  open(null);
                  setDetail(null);
                }}
              >
                ×
              </button>
            </div>
            <div className="panelContent">
              {detail !== null ? (
                <>
                  <h2>
                    {selectedPlot
                      ? "畑"
                      : selectedSite
                        ? buildings[selectedSite.kind].name
                        : "施設"}{" "}
                    {selectedSite && `Lv.${selectedSite.level}`}
                  </h2>
                  {selectedPlot && (
                    <>
                      <p>
                        {crops[selectedPlot.plan].name} · 種{" "}
                        {rescue(s) ? 0 : crops[selectedPlot.plan].price} G
                      </p>
                      <p>
                        {
                          {
                            empty: "種まき待ち",
                            seed: "水やり待ち",
                            wet: "成長中",
                            ready: "収穫できます",
                          }[selectedPlot.stage]
                        }
                      </p>
                      <button onClick={() => openArea("plan")}>栽培設定</button>
                    </>
                  )}
                  {selectedSite && (
                    <>
                      <button
                        onClick={() => {
                          startBuilding();
                          setBuildRequest(({ serial }) => ({
                            serial,
                            tile: detail,
                          }));
                        }}
                      >
                        強化・移動・撤去
                      </button>
                      {selectedSite.factory ||
                      selectedSite.batch ||
                      selectedSite.mine ? (
                        <Economy
                          s={s}
                          send={send}
                          place={startBuilding}
                          portrait={(kind) => scene.portrait(kind)}
                          choose={openEconomy}
                          tab={
                            selectedSite.factory
                              ? "生産施設"
                              : selectedSite.mine
                                ? "採掘所"
                                : "里"
                          }
                          onlyTile={detail}
                          renown={() => openArea("renown")}
                          staff={() => openArea("staff")}
                          go={(route) => {
                            setDetail(null);
                            if (route === "processing") openEconomy("生産施設");
                            else scene.focusMap(true);
                          }}
                        />
                      ) : null}
                    </>
                  )}
                </>
              ) : panel === "management" ? (
                <div className="management-grid">
                  <button
                    className={mark("staff")}
                    onClick={() => open("staff")}
                  >
                    NPC雇用
                  </button>
                  <button onClick={() => openEconomy("在庫")}>倉庫</button>
                  <button onClick={() => openEconomy("生産施設")}>
                    生産施設
                  </button>
                  <button onClick={() => open("renown")}>永続強化</button>
                  <button onClick={() => openEconomy("採掘所")}>採掘所</button>
                  <button onClick={() => openEconomy("統計")}>経営統計</button>
                  <button onClick={() => open("plan")}>栽培設定</button>
                  <button onClick={() => openEconomy("里")}>生き物の里</button>
                  <button onClick={() => open("shop")}>ショップ</button>
                  <button onClick={() => open("save")}>設定・保存</button>
                </div>
              ) : panel === "renown" ? (
                <Renown s={s} send={send} />
              ) : panel === "missions" ? (
                <Missions
                  s={s}
                  claim={(id, series) =>
                    send({ type: "claimMissions", id, series })
                  }
                  shop={() => open("shop")}
                />
              ) : panel === "shop" ? (
                <PotionShop
                  s={s}
                  now={session.now()}
                  buy={(id) => send({ type: "buyPotion", id })}
                  use={(id) =>
                    send({ type: "usePotion", id, now: session.now() })
                  }
                  missions={() => open("missions")}
                />
              ) : panel === "save" ? (
                <SavePanel
                  session={session}
                  select={(wave) => send({ type: "away", wave })}
                />
              ) : panel === "economy" ||
                panel === "skills" ||
                panel === "catalog" ? (
                <Economy
                  key={panel}
                  choose={setEconomyTab}
                  showTabs={panel === "economy"}
                  tab={
                    panel === "skills"
                      ? "スキルツリー"
                      : panel === "catalog"
                        ? "図鑑"
                        : economyTab
                  }
                  s={s}
                  send={send}
                  place={startBuilding}
                  portrait={(kind) => scene.portrait(kind)}
                  renown={() => open("renown")}
                  staff={() => open("staff")}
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
                    chooseMapCrop(crop);
                  }}
                />
              )}
            </div>
            <div className="panel-message" role="alert">
              {s.clock < until ? message : ""}
            </div>
          </aside>
        )}
      </div>
      <nav className="main-menu" aria-label="主要メニュー">
        <button
          className={mark("build")}
          aria-pressed={building}
          onClick={() => {
            if (building) setBuilding(false);
            else startBuilding(guide?.target === "build" ? "house" : undefined);
          }}
        >
          <span className="menu-icon" aria-hidden="true">
            ⚒
          </span>
          建設
        </button>
        <button
          className={
            guide?.target === "staff" || guide?.target === "economy"
              ? "suggest"
              : undefined
          }
          aria-pressed={
            !!panel && !["skills", "missions", "catalog"].includes(panel)
          }
          onClick={() => openArea("management")}
        >
          <span className="menu-icon" aria-hidden="true">
            ▦
          </span>
          経営
        </button>
        <button
          aria-pressed={panel === "skills"}
          onClick={() => openArea("skills")}
        >
          <span className="menu-icon" aria-hidden="true">
            ⚗
          </span>
          研究
        </button>
        <button
          aria-pressed={panel === "missions"}
          onClick={() => openArea("missions")}
          aria-label={
            pendingMissions
              ? `ミッション、未受取 ${pendingMissions}件`
              : "ミッション"
          }
        >
          <span className="menu-icon" aria-hidden="true">
            ✓
          </span>
          ミッション
          {pendingMissions > 0 && (
            <span className="catalog-dot" aria-hidden="true" />
          )}
        </button>
        <button
          aria-pressed={panel === "catalog"}
          onClick={() => openArea("catalog")}
        >
          <span className="menu-icon" aria-hidden="true">
            ▤
          </span>
          図鑑
          {s.stats.unreadDiscoveries.length > 0 && (
            <span className="catalog-dot" aria-hidden="true" />
          )}
        </button>
      </nav>
      {session.report && session.status === "playing" && (
        <AwayResult
          report={session.report}
          close={() => {
            session.report = null;
            update();
          }}
        />
      )}
      <Tooltips canvasHint={canvasHint} />
      {session.status !== "playing" && <Recovery session={session} />}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
