import type { CSSProperties } from "react";
import { skillIds, skills, type SkillId } from "../content/skills";
import type { State } from "../core/game";
import { hasSkill, skillBlock, skillGoals } from "../core/skills";

const columnWidth = 192;
const rowHeight = 164;

function edge(from: SkillId, to: SkillId) {
  const a = skills[from];
  const b = skills[to];
  const x = (b.column - a.column) * columnWidth;
  const y = (b.row - a.row) * rowHeight;
  return {
    left: a.column * columnWidth + columnWidth / 2,
    top: a.row * rowHeight + rowHeight / 2,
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
  return (
    <section className="skill-section" aria-label="スキルツリー">
      <h3>スキルツリー</h3>
      <p>
        左の農場から枝を選びます。実績は生産や討伐で進みます。横にスクロールして先のスキルを確認できます。
      </p>
      <div className="skill-scroll" tabIndex={0} aria-label="スキルの枝">
        <div
          className="skill-tree"
          style={
            {
              "--skill-column": columnWidth + "px",
              "--skill-row": rowHeight + "px",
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
            const goals = skillGoals(s, id);
            return (
              <article
                key={id}
                className="skill-node"
                data-state={known ? "known" : block ? "locked" : "ready"}
                style={{ gridColumn: skill.column + 1, gridRow: skill.row + 1 }}
              >
                <h4>{skill.name}</h4>
                <small>{skill.effect}</small>
                {known ? (
                  <b className="skill-complete">解放済み</b>
                ) : (
                  <>
                    <ul>
                      {skill.parents
                        .filter((parent) => !hasSkill(s, parent))
                        .map((parent) => (
                          <li key={parent}>前提 {skills[parent].name}</li>
                        ))}
                      {goals.map(({ label, count, need }) => (
                        <li key={label} data-ready={count >= need}>
                          {label} {Math.min(count, need)}/{need}
                        </li>
                      ))}
                    </ul>
                    <button
                      onClick={() => unlock(id)}
                      disabled={!!block}
                      aria-label={skill.name + "を解放"}
                    >
                      {skill.cost ? `解放 ${skill.cost} G` : "解放"}
                    </button>
                  </>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
