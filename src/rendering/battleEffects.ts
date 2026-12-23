import type Phaser from "phaser";
import type { BattleImpact, BattlePoint } from "../core/battleEvents";

type Point = { x: number; y: number };
type Effect = {
  event: BattleImpact;
  from: Point;
  to: Point;
  born: number;
  label: Phaser.GameObjects.Text;
  labelY: number;
};

export class BattleEffects {
  private effects: Effect[] = [];
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly motion = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(private readonly scene: Phaser.Scene) {
    this.graphics = scene.add.graphics().setDepth(7);
  }

  add(event: BattleImpact, time: number, locate: (p: BattlePoint) => Point) {
    const from = locate(event.from);
    const to = locate(event.to);
    const nearby = this.effects.filter(
      ({ to: p, born }) =>
        time - born < 320 && Math.hypot(p.x - to.x, p.y - to.y) < 22,
    ).length;
    const label = this.scene.add
      .text(
        to.x + (nearby % 2 ? 14 : 0),
        to.y - 29 - Math.min(nearby, 3) * 9,
        (event.kind === "heal" ? "+" : "−") + event.amount,
        {
          fontFamily: "monospace",
          fontSize: "11px",
          fontStyle: "bold",
          color: event.kind === "heal" ? "#8affce" : "#ffe4a1",
          stroke: "#202030",
          strokeThickness: 3,
        },
      )
      .setOrigin(0.5)
      .setDepth(8);
    this.effects.push({ event, from, to, born: time, label, labelY: label.y });
    if (this.effects.length > 36) this.effects.shift()!.label.destroy();
  }

  pose(id: number, time: number) {
    if (this.motion.matches) return { shift: 0, flash: false };
    const strike = this.effects.find(
      ({ event, born }) =>
        event.kind === "damage" &&
        !event.ranged &&
        event.from.id === id &&
        time - born < 170,
    );
    const flash = this.effects.some(
      ({ event, born }) =>
        event.kind === "damage" && event.to.id === id && time - born < 80,
    );
    const shift = strike
      ? Math.sign(strike.to.x - strike.from.x) *
        Math.sin((Math.PI * (time - strike.born)) / 170) *
        6
      : 0;
    return { shift, flash };
  }

  draw(time: number) {
    const g = this.graphics.clear();
    this.effects = this.effects.filter(
      ({ event, from, to, born, label, labelY }) => {
        const age = time - born;
        if (age >= 950) {
          label.destroy();
          return false;
        }
        if (this.motion.matches) {
          if (event.gold) {
            label.setText("−" + event.amount + "  +" + event.gold + " G");
          }
          return true;
        }
        label.y = labelY - age * 0.018;
        label.setAlpha(Math.min(1, (950 - age) / 220));
        if (event.kind === "heal" && age < 520) {
          const progress = age / 520;
          g.lineStyle(2, 0x8affce, 1 - progress).strokeCircle(
            to.x,
            to.y,
            8 + progress * 10,
          );
          g.fillStyle(0xc0ffe3, 1 - progress)
            .fillRect(to.x - 2, to.y - 6 - progress * 8, 4, 12)
            .fillRect(to.x - 6, to.y - 2 - progress * 8, 12, 4);
        } else if (event.kind === "damage") {
          if (event.ranged && age < 150) {
            const progress = age / 150;
            g.fillStyle(0xfff0a0).fillCircle(
              from.x + (to.x - from.x) * progress,
              from.y + (to.y - from.y) * progress,
              2.5,
            );
          }
          const impactAge = age - (event.ranged ? 140 : 0);
          if (impactAge >= 0 && impactAge < (event.defeated ? 500 : 220)) {
            const progress = impactAge / (event.defeated ? 500 : 220);
            g.fillStyle(event.defeated ? 0xe0c5f9 : 0xffad69, 1 - progress);
            const count = event.defeated ? 8 : 4;
            for (let i = 0; i < count; i++) {
              const angle = (i / count) * Math.PI * 2 + 0.25;
              const radius = (event.defeated ? 22 : 12) * progress + 4;
              g.fillRect(
                to.x + Math.cos(angle) * radius,
                to.y + Math.sin(angle) * radius,
                3,
                3,
              );
            }
          }
          if (event.gold && age > 300) {
            label.setText("+" + event.gold + " G").setColor("#ffdd72");
            const rise = (age - 300) / 50;
            g.fillStyle(0xb86e32).fillCircle(label.x, label.y + 12 - rise, 4);
            g.fillStyle(0xffd162).fillCircle(
              label.x - 1,
              label.y + 11 - rise,
              2.5,
            );
          }
        }
        return true;
      },
    );
  }
}
