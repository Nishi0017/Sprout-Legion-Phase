import { mineRules } from "../content/mine";
import { stepMs } from "../content/rules";
import { buildCost, point, type Structure } from "../core/estate";
import type { State } from "../core/game";
import { displayGold } from "../core/gold";

export function MineOperation({ site }: { site: Structure }) {
  if (!site.mine) return null;
  const { cycle, earned } = site.mine;
  const next = mineRules.levels[site.level - 1];
  return (
    <>
      <p>自動採掘中・残り {Math.ceil((cycle.left * stepMs) / 1000)}秒</p>
      <p>
        完了時 ＋{cycle.gold} G　累計 {displayGold(earned)} G
      </p>
      {cycle.duration !== next.ticks && (
        <p>
          次回から {next.gold} G / {(next.ticks * stepMs) / 1000}秒
        </p>
      )}
    </>
  );
}

export function Mines({
  onlyTile,
  s,
  build,
}: {
  onlyTile?: number;
  s: State;
  build: () => void;
}) {
  if (!s.best) return <p>採掘所は初勝利後に解放されます。</p>;
  return (
    <section aria-label="採掘所の管理">
      <h3>採掘所</h3>
      <p>建設後すぐに自動稼働し、採掘が終わるたびに入金されます。</p>
      {onlyTile === undefined && (
        <button onClick={build}>
          採掘所を建てる {displayGold(buildCost(s, "mine"))} G
        </button>
      )}
      {s.sites.flatMap((site) => {
        const mine = site.mine;
        if (!mine || (onlyTile !== undefined && site.tile !== onlyTile))
          return [];
        const [x, y] = point(site.tile);
        return (
          <section key={site.tile} className="economy-card">
            <h4>
              採掘所 Lv.{site.level}　列 {x + 1}・行 {y + 1}
            </h4>
            <MineOperation site={site} />
          </section>
        );
      })}
    </section>
  );
}
