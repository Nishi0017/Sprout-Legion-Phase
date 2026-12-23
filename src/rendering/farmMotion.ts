import type Phaser from "phaser";
import { economy } from "../content/rules";
import { point } from "../core/estate";
import type { State } from "../core/game";
import type { Theme } from "./landscape";

type Motif = {
  x: number;
  y: number;
  kind: "grass" | "water" | "smoke";
  phase: number;
};

export class FarmMotion {
  private motifs: Motif[] = [];
  private frame = -1;
  private readonly graphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.graphics = scene.add.graphics().setDepth(-1.5);
  }

  reset(state: State) {
    const sites = new Map(state.sites.map((site) => [site.tile, site]));
    this.motifs = [];
    for (let tile = 0; tile < state.lots * 64; tile++) {
      const [col, row] = point(tile);
      const x = col * 32,
        y = row * 32;
      const site = sites.get(tile);
      if (site?.kind === "pond" || site?.kind === "pier")
        this.motifs.push({
          kind: "water",
          x: x + 16,
          y: y + 15,
          phase: tile % 8,
        });
      else if (site?.kind === "house" && site.level > 1)
        this.motifs.push({
          kind: "smoke",
          x: x + 26,
          y: y + 1,
          phase: tile % 8,
        });
      else if (!site && tile !== economy.exit && (col * 7 + row * 3) % 5 === 2)
        this.motifs.push({
          kind: "grass",
          x: x + 23,
          y: y + 24,
          phase: tile % 8,
        });
    }
    this.frame = -1;
  }

  render(
    time: number,
    view: Phaser.Geom.Rectangle,
    theme: Theme,
    reducedMotion: boolean,
  ) {
    const frame = reducedMotion ? 0 : Math.floor(time / 125);
    if (frame === this.frame) return;
    this.frame = frame;
    const g = this.graphics.clear();
    if (reducedMotion) return;
    const shadow = hexColor(theme.shadow),
      accent = hexColor(theme.accent);
    for (const { kind, x, y, phase } of this.motifs) {
      if (
        x < view.left - 20 ||
        x > view.right + 20 ||
        y < view.top - 20 ||
        y > view.bottom + 20
      )
        continue;
      const step = (frame + phase) % 8;
      if (kind === "water") {
        g.fillStyle(0xbaf3e2, 0.7 - step * 0.07)
          .fillRect(x - step - 2, y + 2, 2 * step + 5, 1)
          .fillRect(x - step, y + 4, 2 * step + 1, 1);
      } else if (kind === "smoke") {
        g.fillStyle(0xffe8cc, 0.65 - step * 0.07).fillRect(
          x - 1 + Math.floor(step / 2),
          y - 3 - step * 2,
          3 + Math.floor(step / 3),
          3,
        );
      } else {
        const sway = [0, 1, 2, 1, 0, -1, -2, -1][step];
        g.fillStyle(shadow)
          .fillRect(x, y - 3, 1, 3)
          .fillRect(x + Math.min(0, sway), y - 4, 1 + Math.abs(sway), 1);
        g.fillStyle(accent).fillRect(x + sway - 1, y - 5, 3, 2);
      }
    }
  }
}

function hexColor(hex: string) {
  return Number.parseInt(hex.slice(1), 16);
}
