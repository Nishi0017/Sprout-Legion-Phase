import { useLayoutEffect, useState } from "react";
import {
  buildings,
  crops,
  economy,
  special,
  type Building,
} from "../content/rules";
import {
  buildCost,
  holdLimit,
  placementError,
  price,
  type Placement,
} from "../core/estate";
import { missingAmount } from "../core/requirements";
import type { command, State } from "../core/game";
import type { MapScene } from "../rendering/map";

type Tool = { kind: Building } | { source: number };
type Props = {
  state: State;
  scene: MapScene;
  send: (action: Parameters<typeof command>[1]) => boolean;
  close: () => void;
  initialKind?: Building;
};

export function Construction({
  state,
  scene,
  send,
  close,
  initialKind,
}: Props) {
  const [tile, select] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool | null>(
    initialKind ? { kind: initialKind } : null,
  );
  const [feedback, setFeedback] = useState("");
  const site = state.sites.find((b) => b.tile === tile);
  const index = state.plots.findIndex((p) => p.tile === tile);
  const plot = state.plots[index];
  const source = tool && "source" in tool ? tool.source : null;
  const moving = state.sites.find((b) => b.tile === source);
  const kind = tool && "kind" in tool ? tool.kind : moving?.kind;
  const action: Placement | null =
    tile === null || !kind
      ? null
      : source !== null
        ? { type: "move", tile: source, to: tile }
        : { type: "build", tile, kind };
  const error = action ? placementError(state, action) : "";
  const missing =
    action?.type === "build"
      ? missingAmount(state, {
          resource: "gold",
          amount: buildCost(state, action.kind),
        })
      : 0;
  const costHint =
    error === "資金が不足しています" && missing > 0
      ? `${error}（不足 ${missing} G）`
      : error;
  const farmTile = tile !== null && tile >= 0 && tile < state.lots * 64;
  const position = farmTile
    ? `列 ${(tile % 8) + 1}・行 ${Math.floor(tile / 8) + 1}`
    : "";

  useLayoutEffect(() => {
    scene.configureBuild({
      tile,
      source,
      preview: action && farmTile && kind ? { kind, valid: !error } : undefined,
      select: (target) => {
        if (target === tile && action?.type === "build" && !error) {
          place();
          return;
        }
        setFeedback("");
        select(target);
      },
    });
  });
  useLayoutEffect(() => () => scene.configureBuild(null), [scene]);

  function choose(next: Tool | null) {
    setFeedback("");
    setTool(next);
    select(null);
  }

  function place() {
    if (!action || error || !send(action)) return;
    if (action.type === "move") setTool(null);
    else select(null);
    setFeedback(
      action.type === "move"
        ? "施設を移動しました"
        : `${buildings[action.kind].name}を建設しました`,
    );
  }

  return (
    <div className="construction-toolbar" role="group" aria-label="マップ建設">
      <div className="construction-heading">
        <b>建設モード</b>
        <button onClick={close}>建設を終了</button>
      </div>
      <div
        className="construction-palette"
        role="group"
        aria-label="建物を選択"
      >
        <button aria-pressed={!tool} onClick={() => choose(null)}>
          施設の管理
        </button>
        {(Object.keys(buildings) as Building[])
          .filter(
            (building) =>
              !special(building) || state.studies.includes(building),
          )
          .map((building) => (
            <button
              key={building}
              aria-pressed={!!tool && "kind" in tool && tool.kind === building}
              onClick={() => choose({ kind: building })}
            >
              {buildings[building].name} {buildCost(state, building)} G
            </button>
          ))}
      </div>
      <div className="construction-actions">
        <div
          aria-live="polite"
          className={error ? "construction-problem" : undefined}
        >
          {feedback ||
            (tool
              ? (kind ? buildings[kind].name + "　" : "") +
                (tile === null
                  ? "配置先をマップで選択"
                  : [
                      position,
                      costHint ||
                        (source === null
                          ? "同じマスをもう一度押して建設"
                          : "配置できます"),
                    ]
                      .filter(Boolean)
                      .join("　"))
              : site
                ? `${buildings[site.kind].name} Lv.${site.level}　${position}`
                : tile === null
                  ? "建物を選ぶか、管理する施設をマップで選択"
                  : farmTile
                    ? `${position}　建てる施設を選択`
                    : "購入済みの農地を選んでください")}
        </div>
        <div className="construction-buttons">
          {tool ? (
            <>
              {source !== null && (
                <button disabled={!action || !!error} onClick={place}>
                  ここに移動
                </button>
              )}
              <button onClick={() => choose(null)}>取消</button>
            </>
          ) : site ? (
            <>
              <button onClick={() => choose({ source: site.tile })}>
                移動
              </button>
              {site.level < economy.maxLevel && (
                <button
                  onClick={() => {
                    if (send({ type: "level", tile: site.tile }))
                      setFeedback(
                        `${buildings[site.kind].name} Lv.${site.level + 1}に強化しました`,
                      );
                  }}
                >
                  強化 {buildings[site.kind].cost * site.level} G
                </button>
              )}
              <button
                onClick={() => {
                  if (send({ type: "remove", tile: site.tile }))
                    setFeedback("施設を撤去しました");
                }}
              >
                撤去
              </button>
            </>
          ) : state.lots < economy.maxLots ? (
            <button
              onClick={() => {
                if (send({ type: "land" }))
                  setFeedback("南の土地を購入しました");
              }}
            >
              南の土地を購入 {price(state)} G
            </button>
          ) : null}
        </div>
      </div>
      {plot && !tool && (
        <div
          className="construction-reserve"
          role="group"
          aria-label="畑の取り置き目標"
        >
          <b>畑 {index + 1} の取り置き目標</b>
          {state.unlocked.map((crop) => (
            <div className="row" key={crop}>
              <span>
                {crops[crop].name}　
                {
                  state.held.filter((u) => u.home === tile && u.crop === crop)
                    .length
                }{" "}
                / {plot.targets[crop]}
              </span>
              <div className="construction-buttons">
                {[-1, 1].map((delta) => {
                  const count = plot.targets[crop] + delta;
                  return (
                    <button
                      key={delta}
                      aria-label={
                        crops[crop].name +
                        (delta === 1
                          ? "の取り置きを増やす"
                          : "の取り置きを減らす")
                      }
                      disabled={count < 0 || count > holdLimit(state)}
                      onClick={() =>
                        send({ type: "reserve", index, crop, count })
                      }
                    >
                      {delta === 1 ? "＋" : "−"}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
