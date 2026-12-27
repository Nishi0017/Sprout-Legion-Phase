import { eras, life, processing } from "../content/life";
import {
  basicProcessing,
  factories,
  factoryKinds,
  factoryRecipes,
  factoryRecipesFor,
  isBasicRecipe,
  type FactoryKind,
  type FactoryRecipe,
} from "../content/factories";
import { stepMs } from "../content/rules";
import { buildCost } from "../core/estate";
import {
  factoryBlock,
  factoryBuildEra,
  factoryUnlocked,
  factoryWorkerUnlocked,
} from "../core/factories";
import { siteKey } from "../core/allocation";
import type { State, command } from "../core/game";
import { displayGold } from "../core/gold";
import { materialNames, PriorityControl, Reservation } from "./Logistics";

const recipeName = (id: FactoryRecipe) =>
  isBasicRecipe(id)
    ? basicProcessing[id].name
    : id === "parts" || id === "fluid"
      ? processing[id].name
      : life[id].name;

export function Factories({
  onlyTile,
  s,
  send,
  place,
  staff,
}: {
  onlyTile?: number;
  s: State;
  send: (a: Parameters<typeof command>[1]) => void;
  place: (kind: FactoryKind) => void;
  staff: () => void;
}) {
  const selected = s.sites.find((site) => site.tile === onlyTile);
  return (
    <section className="factory-list" aria-label="生産施設">
      {!s.advanced && (
        <p>生き物の里と生命研究所の時代研究で施設を解放できます。</p>
      )}
      {factoryKinds.some((kind) => factoryWorkerUnlocked(s, kind)) && (
        <button onClick={staff}>専任NPCの雇用へ</button>
      )}
      {factoryKinds
        .filter((kind) => !selected || selected.kind === kind)
        .map((kind) => {
          const definition = factories[kind];
          const known = factoryUnlocked(s, kind);
          return (
            <section key={kind} className="economy-card">
              <h3>{definition.name}</h3>
              {selected ? null : known ? (
                <button onClick={() => place(kind)}>
                  {definition.name}を建てる{" "}
                  <span className="factory-price">
                    {displayGold(buildCost(s, kind))} G
                  </span>
                </button>
              ) : (
                <p>{eras[factoryBuildEra(kind)]}で解放</p>
              )}
              {s.sites
                .filter(
                  (b) =>
                    b.kind === kind &&
                    b.factory &&
                    (!selected || selected === b),
                )
                .map((site) => {
                  const f = site.factory!;
                  const staffed = s.workers.some((w) => w.job === kind);
                  const error = factoryBlock(s, site);
                  const basic = isBasicRecipe(f.recipe)
                    ? basicProcessing[f.recipe]
                    : undefined;
                  return (
                    <section
                      key={site.tile}
                      className="facility"
                      aria-label={`${definition.name} マス ${site.tile + 1}`}
                    >
                      <h4>
                        マス {site.tile + 1}　Lv.{site.level}
                      </h4>
                      <label>
                        生産レシピ{" "}
                        <select
                          disabled={!!f.cycle}
                          value={f.recipe}
                          onChange={(e) =>
                            send({
                              type: "factoryRecipe",
                              tile: site.tile,
                              recipe: e.target.value as FactoryRecipe,
                            })
                          }
                        >
                          {factoryRecipesFor(kind, s.lab.era).map((id) => (
                            <option key={id} value={id}>
                              {recipeName(id)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <p>
                        {Object.entries(factoryRecipes[f.recipe].inputs)
                          .filter(([, n]) => n > 0)
                          .map(
                            ([id, n]) =>
                              `${materialNames[id as keyof typeof materialNames]} ${n}`,
                          )
                          .join("・")}
                        {basic &&
                          ` → ${basic.name} ${basic.quantity}個（${(Math.ceil(basic.ticks / site.level) * stepMs) / 1000}秒・自動加工）`}
                      </p>
                      <p>
                        {f.cycle
                          ? f.cycle.left
                            ? `${basic ? "自動加工中" : "生産中"}・残り ${Math.ceil((f.cycle.left * stepMs) / 1000)}秒`
                            : "完成品の保管枠待ち"
                          : error ||
                            (basic || staffed
                              ? "自動生産を準備中"
                              : "担当NPC不在・手動生産可")}
                      </p>
                      <Reservation s={s} owner={siteKey(site)} />
                      {!basic && (
                        <button
                          disabled={f.paused || !!f.cycle}
                          onClick={() =>
                            send({ type: "produceFactory", tile: site.tile })
                          }
                        >
                          生産開始
                        </button>
                      )}
                      <button
                        onClick={() =>
                          send({ type: "pauseFactory", tile: site.tile })
                        }
                      >
                        {f.paused ? "再開" : "次回の生産を停止"}
                      </button>
                      {basic && f.cycle && (
                        <small>
                          生産を停止し、現在の完成品が入庫するとレシピを変更できます。
                        </small>
                      )}
                      <details>
                        <summary>素材配分の設定</summary>
                        <PriorityControl
                          value={f.priority}
                          change={(priority) =>
                            send({
                              type: "factoryPriority",
                              tile: site.tile,
                              priority,
                            })
                          }
                        />
                      </details>
                    </section>
                  );
                })}
            </section>
          );
        })}
    </section>
  );
}
