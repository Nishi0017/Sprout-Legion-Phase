import { useState } from "react";
import type { CSSProperties } from "react";
import { fighters } from "../content/rules";
import { skillIds, skills, type SkillId } from "../content/skills";
import type { State } from "../core/game";
import { hasSkill, skillBlock, skillGoals } from "../core/skills";
import { SkillViewport } from "./SkillViewport";

const columnWidth = 208;
const rowHeight = 134;
const cardWidth = 136;
const columns = 1 + Math.max(...skillIds.map((id) => skills[id].column));
const rows = 1 + Math.max(...skillIds.map((id) => skills[id].row));

function port(ids: readonly SkillId[], id: SkillId) {
  const order = [...ids].sort((a, b) => skills[a].row - skills[b].row);
  return (order.indexOf(id) - (order.length - 1) / 2) * 16;
}

function edge(from: SkillId, to: SkillId) {
  const a = skills[from];
  const b = skills[to];
  const children = skillIds.filter((id) => skills[id].parents.includes(from));
  const start = (a.row + 0.5) * rowHeight + port(children, to);
  const end = (b.row + 0.5) * rowHeight + port(b.parents, from);
  const x = (b.column - a.column) * columnWidth - cardWidth;
  const y = end - start;
  return {
    left: (a.column + 0.5) * columnWidth + cardWidth / 2,
    top: start,
    width: Math.hypot(x, y),
    transform: `rotate(${Math.atan2(y, x)}rad)`,
  };
}

export function SkillTree({
  s,
  unlock,
}: {
  s: State;
  unlock: (id: SkillId) => void;
}) {
  const [selected, choose] = useState<SkillId | null>(null);
  const detail = selected ? skills[selected] : null;
  return (
    <section className="skill-section" aria-label="スキルツリー">
      <h3>スキルツリー</h3>
      <p>
        ドラッグで移動。ホイール・ピンチで拡大縮小。魂は味方が戦闘で倒れると手に入ります。
      </p>
      <SkillViewport width={columns * columnWidth} height={rows * rowHeight}>
        <div
          className="skill-tree"
          style={
            {
              "--skill-card": cardWidth + "px",
              gridTemplateColumns: `repeat(${columns}, ${columnWidth}px)`,
              gridTemplateRows: `repeat(${rows}, ${rowHeight}px)`,
            } as CSSProperties
          }
        >
          {skillIds.flatMap((id) =>
            skills[id].parents.map((parent) => (
              <span
                key={parent + id}
                className="skill-edge"
                data-ready={hasSkill(s, parent)}
                style={edge(parent, id)}
                aria-hidden="true"
              />
            )),
          )}
          {skillIds.map((id) => {
            const skill = skills[id];
            const known = hasSkill(s, id);
            const block = skillBlock(s, id);
            return (
              <article
                key={id}
                className="skill-node"
                data-state={known ? "known" : block ? "locked" : "ready"}
                style={{ gridColumn: skill.column + 1, gridRow: skill.row + 1 }}
              >
                <h4>
                  <button
                    className="skill-pick"
                    data-tip={`${skill.effect}。詳細と解放条件は選択して確認できます。`}
                    onClick={() => choose(id)}
                    aria-pressed={selected === id}
                  >
                    <span aria-hidden="true">
                      {known ? "●" : block ? "◇" : "◆"}{" "}
                    </span>
                    {skill.name}
                  </button>
                </h4>
              </article>
            );
          })}
        </div>
      </SkillViewport>
      {detail && selected && (
        <div className="skill-detail" role="region" aria-label="選択した研究">
          <h4>{detail.name}</h4>
          <p>{detail.effect}</p>
          {hasSkill(s, selected) ? (
            <b className="skill-complete">解放済み</b>
          ) : (
            <>
              <ul>
                {detail.parents.map((parent) => (
                  <li key={parent} data-ready={hasSkill(s, parent)}>
                    前提 {skills[parent].name} ·{" "}
                    {hasSkill(s, parent) ? "解放済み" : "未解放"}
                  </li>
                ))}
                {skillGoals(s, selected).map(({ label, count, need }) => (
                  <li key={label} data-ready={count >= need}>
                    {label} {Math.min(count, need)}/{need}
                  </li>
                ))}
                {detail.soul && (
                  <li
                    data-ready={
                      s.souls[detail.soul.species] >= detail.soul.count
                    }
                  >
                    {fighters[detail.soul.species].name}の魂 所持{" "}
                    {s.souls[detail.soul.species]} / 必要 {detail.soul.count}
                  </li>
                )}
              </ul>
              <p>{skillBlock(s, selected) || "解放できます"}</p>
              <button
                onClick={() => unlock(selected)}
                disabled={!!skillBlock(s, selected)}
                aria-label={detail.name + "を解放"}
              >
                {detail.cost ? `解放 ${detail.cost} G` : "解放"}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
