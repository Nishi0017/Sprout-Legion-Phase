import { displayGold } from "../core/gold";
import { pixel } from "./art";
import type Phaser from "phaser";
import type { BattleImpact, BattlePoint } from "../core/battleEvents";

type Point = { x: number; y: number };
type Effect = {
  event: BattleImpact;
  from: Point;
  to: Point;
  born: number;
  label?: Phaser.GameObjects.Text;
  labelY: number;
  displayAmount: number;
  remains?: Phaser.GameObjects.Image;
  boss: boolean;
};

function impactLabel(event: BattleImpact, amount: number) {
  return (
    (event.kind === "heal" ? "+" : "−") +
    amount +
    (event.advantage ? " 有利" : "")
  );
}

export class BattleEffects {
  private effects: Effect[] = [];
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly motion = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(private readonly scene: Phaser.Scene) {
    this.graphics = scene.add.graphics().setDepth(7);
  }

  add(
    event: BattleImpact,
    time: number,
    locate: (p: BattlePoint) => Point & { texture?: string; scale?: number },
    boss: boolean,
  ) {
    const from = locate(event.from);
    const to = locate(event.to);
    const group =
      event.to.id !== undefined && !event.defeated && !event.gold
        ? this.effects.find(
            ({ event: earlier, born, label }) =>
              label &&
              time - born <= 140 &&
              !earlier.defeated &&
              !earlier.gold &&
              earlier.to.id === event.to.id &&
              earlier.kind === event.kind &&
              earlier.advantage === event.advantage &&
              !!earlier.ranged === !!event.ranged,
          )
        : undefined;
    if (group) {
      group.displayAmount += event.amount;
      group.label?.setText(impactLabel(event, group.displayAmount));
    }
    const nearby = this.effects.filter(
      ({ to: p, born, label }) =>
        label && time - born < 400 && Math.hypot(p.x - to.x, p.y - to.y) < 24,
    ).length;
    const label =
      group || (nearby >= 4 && !event.gold)
        ? undefined
        : this.scene.add
            .text(
              to.x + [0, 15, -15, 28, -28][Math.min(nearby, 4)],
              to.y - 27 - Math.min(nearby, 4) * 11,
              impactLabel(event, event.amount),
              {
                fontFamily: "monospace",
                fontSize: "11px",
                fontStyle: "bold",
                color:
                  event.kind === "heal"
                    ? "#8affce"
                    : event.advantage
                      ? "#8cf4ff"
                      : "#ffe4a1",
                stroke: "#202030",
                strokeThickness: 3,
              },
            )
            .setOrigin(0.5)
            .setDepth(8);
    const remains =
      event.defeated && to.texture && !this.motion.matches
        ? this.scene.add
            .image(to.x, to.y, to.texture)
            .setDepth(1)
            .setScale(to.scale ?? 1)
        : undefined;
    this.effects.push({
      event,
      from,
      to,
      born: time,
      label,
      labelY: label?.y ?? to.y,
      displayAmount: event.amount,
      remains,
      boss,
    });
    if (this.effects.length > 36) {
      const oldest = this.effects.shift()!;
      oldest.label?.destroy();
      oldest.remains?.destroy();
    }
    return to;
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
    let impact: Effect | undefined;
    let impactAge = Infinity;
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i];
      if (effect.event.kind !== "damage" || effect.event.to.id !== id) continue;
      const age = time - effect.born - (effect.event.ranged ? 120 : 0);
      if (age < 0 || age >= 150) continue;
      impact = effect;
      impactAge = age;
      break;
    }
    const recoil = impact
      ? Math.sign(impact.to.x - impact.from.x) * 5 * (1 - impactAge / 150)
      : 0;
    const shift = strike
      ? Math.sign(strike.to.x - strike.from.x) *
        Math.sin((Math.PI * (time - strike.born)) / 170) *
        6
      : 0;
    return { shift: shift + recoil, flash: impactAge < 65 };
  }

  draw(time: number) {
    const g = this.graphics.clear();
    this.effects = this.effects.filter(
      ({ event, from, to, born, label, labelY, remains, boss }) => {
        const age = time - born;
        if (age >= 950) {
          label?.destroy();
          remains?.destroy();
          return false;
        }
        if (this.motion.matches) {
          remains?.setVisible(false);
          if (label) {
            label.setAlpha(1).setY(labelY);
            if (event.gold)
              label.setText(
                "−" + event.amount + "  +" + displayGold(event.gold) + " G",
              );
          }
          return true;
        }
        const impactAge = age - (event.ranged ? 120 : 0);
        if (label) {
          label.y = labelY - Math.max(0, impactAge) * 0.02;
          label.setAlpha(impactAge < 0 ? 0 : Math.min(1, (950 - age) / 220));
        }
        if (remains) {
          const fade = Math.min(1, Math.max(0, impactAge) / (boss ? 420 : 270));
          remains
            .setVisible(fade < 1)
            .setAlpha((1 - fade) ** 2)
            .setY(to.y + fade * 5);
        }
        if (event.radius && impactAge >= 0 && impactAge < 480) {
          const progress = impactAge / 480;
          const radius =
            (pixel(event.radius) - pixel(0)) * (0.6 + 0.4 * progress);
          g.fillStyle(0xfa7456, 0.2 * (1 - progress)).fillCircle(
            to.x,
            to.y,
            radius,
          );
          g.lineStyle(3, 0xffa169, 1 - progress).strokeCircle(
            to.x,
            to.y,
            radius,
          );
        }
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
          if (event.ranged && age < 120) {
            const progress = age / 120;
            g.fillStyle(event.advantage ? 0x8cf4ff : 0xfff0a0).fillCircle(
              from.x + (to.x - from.x) * progress,
              from.y + (to.y - from.y) * progress,
              2.5,
            );
          }
          const duration = boss ? 610 : event.defeated ? 440 : 170;
          if (impactAge >= 0 && impactAge < duration) {
            const progress = impactAge / duration;
            const radius =
              (boss ? 39 : event.defeated ? 23 : 10) * progress + 4;
            const color = event.advantage
              ? 0x8cf4ff
              : event.gold
                ? 0xffd66d
                : 0xffad69;
            if (event.defeated)
              g.lineStyle(
                boss ? 3 : 1,
                color,
                (1 - progress) * 0.75,
              ).strokeCircle(to.x, to.y, radius);
            g.fillStyle(color, 1 - progress);
            const count = boss ? 12 : event.defeated ? 8 : 4;
            for (let i = 0; i < count; i++) {
              const angle = (i / count) * Math.PI * 2 + 0.25;
              g.fillRect(
                Math.round(to.x + Math.cos(angle) * radius),
                Math.round(to.y + Math.sin(angle) * radius),
                boss ? 4 : 3,
                boss ? 4 : 3,
              );
            }
          }
          if (event.gold && impactAge > 250)
            label
              ?.setText("+" + displayGold(event.gold) + " G")
              .setColor("#ffdd72");
        }
        return true;
      },
    );
  }
}
