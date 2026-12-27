import {
  buildingHelp,
  collectorHelp,
  jobHelp,
  materialHelp,
} from "../content/help";
import { enemyArea, enemyHP } from "../content/enemies";
import { visibleAllies } from "./visibleAllies";
import { maxAllyHP } from "../core/frontier";
import { FarmMotion } from "./farmMotion";
import { landscapeAge, landscapeTheme } from "./landscape";
import { BattleEffects } from "./battleEffects";
import type { BattleEvent, BattleListener } from "../core/battleEvents";
import { economy, type Building, type Species } from "../content/rules";
import { guidance } from "../core/tutorial";
import { methods, type Method } from "../content/rules";
import Phaser from "phaser";
import { bossWave, gate, fighters, stepMs } from "../content/rules";
import {
  battleDefinition,
  tick,
  type State,
  type Tool,
  type Unit,
} from "../core/game";
import {
  activeCarts,
  cartDuration,
  type Cart,
  point as coordinates,
} from "../core/estate";
import { duration, facilityJob, plotTask } from "../core/workers";
import { artwork, buildingTexture, pixel } from "./art";

type ConstructionView = {
  tile: number | null;
  source: number | null;
  preview?: { kind: Building; valid: boolean };
  select: (tile: number) => void;
};

function cartPoint(s: State, cart: Cart) {
  if (cart.field) return cart.field;
  const [x, y] = coordinates(cart.tile);
  const [nextX, nextY] = coordinates(cart.next);
  const t = cart.progress / cartDuration(cart.next, s);
  return { x: x + (nextX - x) * t, y: y + (nextY - y) * t };
}

export type FarmFeedback = {
  tile: number;
  action: Tool;
  unitId?: number;
};

type Stroke = {
  kind: "farm" | "collect";
  first: number;
  visited: Set<number>;
  dragging: boolean;
  harvested: number;
};

const farmColors = { plant: 0xffd574, water: 0x91e9ff, harvest: 0xffe58a };
const farmEffectMs = 420;
const dragThreshold = 8;
const dropRadius = 12;

export class MapScene extends Phaser.Scene {
  private portraits = new Map<Species, string>();
  portrait(kind: Species) {
    const cached = this.portraits.get(kind);
    if (cached) return cached;
    if (!this.textures?.exists(kind)) return undefined;
    const canvas = this.textures.get(kind).getSourceImage();
    if (!(canvas instanceof HTMLCanvasElement)) return undefined;
    const image = canvas.toDataURL();
    this.portraits.set(kind, image);
    return image;
  }
  private artworkRevision = -1;
  private artworkAge = -1;
  private farmMotion!: FarmMotion;
  private readonly motionPreference = matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  private timer = 0;
  private followAfter = 0;
  private stroke: Stroke | null = null;
  private farmFeedback = new Map<number, FarmFeedback & { time: number }>();
  private readonly pointers = new Map<number, Phaser.Math.Vector2>();
  private sprites = new Map<string, Phaser.GameObjects.Sprite>();
  private effects!: BattleEffects;
  private shadows!: Phaser.GameObjects.Graphics;
  private groundDrops!: Phaser.GameObjects.Graphics;
  private bars!: Phaser.GameObjects.Graphics;
  private lastCarts = new Map<Cart, { x: number; y: number }>();
  private last = new Map<number, [number, number]>();
  private applyBeds: ((indices: number[]) => void) | null = null;
  private selection: {
    start: Phaser.Math.Vector2;
    end: Phaser.Math.Vector2;
  } | null = null;
  selectBeds(apply: ((indices: number[]) => void) | null) {
    this.applyBeds = apply;
    this.selection = null;
    this.stroke = null;
  }
  private construction: ConstructionView | null = null;
  private buildCursor: number | null = null;

  configureBuild(view: ConstructionView | null) {
    this.construction = view;
    if (view) this.stroke = null;
    else this.buildCursor = null;
  }

  private farmTile(x: number, y: number) {
    const col = Math.floor(x / 32),
      row = Math.floor(y / 32);
    return col >= 0 && col < 8 && row >= 0 && row < this.state.lots * 8
      ? row * 8 + col
      : -1;
  }

  private overlap(start: Phaser.Math.Vector2, end: Phaser.Math.Vector2) {
    const left = Math.min(start.x, end.x),
      right = Math.max(start.x, end.x);
    const top = Math.min(start.y, end.y),
      bottom = Math.max(start.y, end.y);
    return this.state.plots.flatMap((plot, index) => {
      const [x, y] = coordinates(plot.tile);
      return left < (x + 1) * 32 &&
        right >= x * 32 &&
        top < (y + 1) * 32 &&
        bottom >= y * 32
        ? [index]
        : [];
    });
  }
  mode: "work" | "collect" | null = null;
  inspect: (tile: number) => void = () => {};

  constructor(
    private state: State,
    private tend: (tiles: number[], harvested?: number) => FarmFeedback[],
    private collect: (ids: number[]) => void,
    private refresh: () => void,
    private cancelFollow: () => void,
    private playing: () => boolean,
    private battleFeedback: (
      event: BattleEvent,
      origin?: { x: number; y: number },
    ) => void,
    private wallTime: () => number,
    private advanceForeground: (
      run: (tickAt: number) => void,
      forInput?: boolean,
    ) => number | undefined,
    private tapEnemy: (id: number, now: number, show: BattleListener) => void,
  ) {
    super("map");
  }
  create() {
    this.farmMotion = new FarmMotion(this);
    this.refreshLandscape();
    this.add.image(0, 0, "ground").setOrigin(0).setDepth(-2);
    this.groundDrops = this.add.graphics().setDepth(-1);
    this.shadows = this.add.graphics().setDepth(-0.5);
    this.bars = this.add.graphics().setDepth(5);
    this.effects = new BattleEffects(this);
    this.cameras.main.setBounds(0, 0, 768, 768);
    this.focusMap(false, false);
    this.scale.on(
      "resize",
      (
        _gameSize: unknown,
        _baseSize: unknown,
        _displaySize: unknown,
        oldWidth: number,
        oldHeight: number,
      ) => {
        const camera = this.cameras.main;
        const x = camera.scrollX + oldWidth / 2;
        const y = camera.scrollY + oldHeight / 2;
        camera.setZoom(
          Math.max(camera.zoom, camera.width / 768, camera.height / 384),
        );
        camera.centerOn(x, y);
      },
    );
    this.inputHandlers();
  }
  private refreshLandscape() {
    const age = landscapeAge(this.state);
    if (this.artworkRevision === this.state.revision && this.artworkAge === age)
      return;
    artwork(this, this.state);
    this.farmMotion.reset(this.state);
    this.artworkRevision = this.state.revision;
    this.artworkAge = age;
  }

  private buildingPreview(kind: Building) {
    const original = buildingTexture(kind, this.artworkAge);
    const key = original + "-preview";
    if (this.textures.exists(key)) return key;
    const source = this.textures.get(original).getSourceImage();
    if (!(source instanceof HTMLCanvasElement)) return original;
    const texture = this.textures.createCanvas(
      key,
      source.width,
      source.height,
    );
    if (!texture) return original;
    const ctx = texture.context;
    ctx.drawImage(source, 0, 0);
    const pixels = ctx.getImageData(0, 0, source.width, source.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const gray = Math.round(
        0.21 * pixels.data[i] +
          0.72 * pixels.data[i + 1] +
          0.07 * pixels.data[i + 2],
      );
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = gray;
    }
    ctx.putImageData(pixels, 0, 0);
    texture.refresh();
    return key;
  }

  focusMap(battle: boolean, manual = true) {
    this.stroke = null;
    if (manual) this.cancelFollow();
    if (this.scale.getParentBounds()) this.scale.refresh();
    const c = this.cameras.main;
    const full = Math.min(c.width / 512, c.height / 256);
    c.setZoom(
      Math.max(
        1.4,
        c.width < 700 ? c.height / 256 : full,
        c.width / 768,
        c.height / 384,
      ),
    );
    c.centerOn(battle ? pixel(12) : c.width < 700 ? 128 : 256, 128);
  }
  zoomBy(factor: number) {
    this.stroke = null;
    this.cancelFollow();
    const c = this.cameras.main;
    c.setZoom(
      Phaser.Math.Clamp(
        c.zoom * factor,
        Math.max(0.75, c.width / 768, c.height / 384),
        6,
      ),
    );
  }
  private workTile(p: Phaser.Math.Vector2, actionable = false) {
    const tile = this.farmTile(p.x, p.y);
    return this.state.plots.some((plot) => plot.tile === tile) ||
      this.state.sites.some(
        (site) =>
          site.tile === tile &&
          (!actionable || site.batch || site.factory || site.mine),
      )
      ? tile
      : null;
  }

  private nearestDrop(p: Phaser.Math.Vector2) {
    let closest = dropRadius;
    let id: number | undefined;
    for (const item of this.state.drops) {
      if (item.expires <= this.state.clock) continue;
      const distance = Math.hypot(p.x - pixel(item.x), p.y - pixel(item.y));
      if (distance <= closest) {
        closest = distance;
        id = item.id;
      }
    }
    return id;
  }

  private sweep(
    stroke: Stroke,
    from: Phaser.Math.Vector2,
    to: Phaser.Math.Vector2,
  ) {
    const segment = new Phaser.Geom.Line(from.x, from.y, to.x, to.y);
    const crossed: { id: number; distance: number }[] = [];
    const check = (
      id: number,
      area: Phaser.Geom.Rectangle | Phaser.Geom.Circle,
    ) => {
      if (area.contains(from.x, from.y)) {
        crossed.push({ id, distance: 0 });
        return;
      }
      const hits =
        area instanceof Phaser.Geom.Rectangle
          ? Phaser.Geom.Intersects.GetLineToRectangle(segment, area)
          : Phaser.Geom.Intersects.GetLineToCircle(segment, area);
      if (hits.length)
        crossed.push({
          id,
          distance: Math.min(...hits.map((hit) => from.distanceSq(hit))),
        });
    };
    if (stroke.kind === "farm") {
      for (const tile of new Set([
        ...this.state.plots.map((plot) => plot.tile),
        ...this.state.sites
          .filter((site) => site.batch || site.factory || site.mine)
          .map((site) => site.tile),
      ])) {
        if (stroke.visited.has(tile)) continue;
        const [col, row] = coordinates(tile);
        check(tile, new Phaser.Geom.Rectangle(col * 32, row * 32, 32, 32));
      }
    } else {
      for (const item of this.state.drops)
        if (item.expires > this.state.clock && !stroke.visited.has(item.id))
          check(
            item.id,
            new Phaser.Geom.Circle(pixel(item.x), pixel(item.y), dropRadius),
          );
    }
    crossed.sort((a, b) => a.distance - b.distance);
    if (!crossed.length) return;
    const ids = crossed.map(({ id }) => id);
    for (const id of ids) stroke.visited.add(id);
    if (stroke.kind === "farm") this.workPlots(ids, stroke);
    else this.collect(ids);
  }

  private workPlots(indices: number[], stroke?: Stroke) {
    const time = this.time.now;
    for (const result of this.tend(indices, stroke?.harvested)) {
      this.farmFeedback.set(result.tile, { ...result, time });
      if (result.action === "harvest") {
        this.followAfter = time + 1500;
        if (stroke) stroke.harvested++;
      }
    }
  }

  tooltipAt(x: number, y: number) {
    if (!this.game?.canvas || !this.cameras?.main || this.pointers.size > 1)
      return;
    const box = this.game.canvas.getBoundingClientRect();
    const world = this.cameras.main.getWorldPoint(x - box.left, y - box.top);
    const contains = (key: string) =>
      this.sprites.get(key)?.getBounds().contains(world.x, world.y);
    for (const ally of visibleAllies(this.state.units)) {
      if (!contains(String(ally.id))) continue;
      const stats = fighters[ally.crop];
      return `${stats.name} · ${stats.role} · HP ${Math.ceil(ally.hp)}/${maxAllyHP(this.state, ally.crop)}`;
    }
    for (const w of this.state.workers)
      if (contains("worker" + w.id)) return jobHelp[w.job];
    if (
      activeCarts(this.state).some((_, index) => contains("collector" + index))
    )
      return collectorHelp;
    if (this.nearestDrop(world) !== undefined) return materialHelp.stock;
    const tile = this.farmTile(world.x, world.y);
    const site = this.state.sites.find((entry) => entry.tile === tile);
    if (site) return buildingHelp[site.kind];
    if (this.construction && tile >= 0)
      return "配置先。タップしてプレビューし、確定ボタンか同じマスの再タップで配置します。";
    return undefined;
  }

  private tapAt(world: Phaser.Math.Vector2) {
    if (!this.playing() || this.state.result !== "fight") return false;
    let target: number | undefined;
    let nearest = Infinity;
    for (const e of this.state.enemies) {
      const sprite = this.sprites.get(String(e.id));
      if (!sprite?.getBounds().contains(world.x, world.y)) continue;
      const distance = Phaser.Math.Distance.Between(
        world.x,
        world.y,
        sprite.x,
        sprite.y,
      );
      if (distance < nearest) {
        target = e.id;
        nearest = distance;
      }
    }
    if (target === undefined) return false;
    const now = this.wallTime();
    if (now >= this.state.tapReadyAt)
      this.tapEnemy(target, now, (event) =>
        this.drawImpact(event, this.time.now),
      );
    return true;
  }

  private inputHandlers() {
    const canvas = this.game.canvas,
      c = this.cameras.main;
    const fingers = this.pointers;
    let moved = false,
      start = new Phaser.Math.Vector2();
    const point = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      return new Phaser.Math.Vector2(e.clientX - box.left, e.clientY - box.top);
    };
    canvas.onpointerdown = (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      start = point(e);
      moved = fingers.size > 0;
      fingers.set(e.pointerId, start);
      this.stroke = null;
      this.selection = null;
      if (fingers.size !== 1) return;
      const world = c.getWorldPoint(start.x, start.y);
      if (this.applyBeds) this.selection = { start: world, end: world };
      else if (!this.construction) {
        const drop = this.mode === "work" ? undefined : this.nearestDrop(world);
        const first = drop ?? (this.mode ? this.workTile(world, true) : null);
        if (first !== null)
          this.stroke = {
            kind: drop === undefined ? "farm" : "collect",
            first,
            visited: new Set(),
            dragging: false,
            harvested: 0,
          };
      }
    };
    canvas.onpointermove = (e) => {
      const prev = fingers.get(e.pointerId);
      const p = point(e);
      if (!prev) {
        if (this.construction && e.pointerType === "mouse") {
          const world = c.getWorldPoint(p.x, p.y);
          this.buildCursor = this.farmTile(world.x, world.y);
        }
        return;
      }
      this.buildCursor = null;
      if (this.selection) {
        this.selection.end = c.getWorldPoint(p.x, p.y);
        return;
      }
      if (this.stroke) {
        if (!this.stroke.dragging && p.distance(start) < dragThreshold) return;
        this.stroke.dragging = true;
        this.sweep(
          this.stroke,
          c.getWorldPoint(prev.x, prev.y),
          c.getWorldPoint(p.x, p.y),
        );
        fingers.set(e.pointerId, p);
        return;
      }
      if (!moved && p.distance(start) < dragThreshold) return;
      moved = true;
      this.cancelFollow();
      const other = [...fingers.values()].find((q) => q !== prev);
      if (other)
        this.zoomBy(
          Math.max(1, p.distance(other)) / Math.max(1, prev.distance(other)),
        );
      else {
        c.scrollX -= (p.x - prev.x) / c.zoom;
        c.scrollY -= (p.y - prev.y) / c.zoom;
      }
      fingers.set(e.pointerId, p);
    };
    canvas.onpointerleave = () => {
      this.buildCursor = null;
    };
    canvas.onpointercancel = (e) => {
      if (!fingers.delete(e.pointerId)) return;
      this.stroke = null;
      this.selection = null;
      moved = true;
    };
    canvas.onlostpointercapture = canvas.onpointercancel;
    canvas.onpointerup = (e) => {
      const last = fingers.get(e.pointerId);
      if (!last) return;
      const stroke = this.stroke;
      this.stroke = null;
      const end = point(e);
      if (stroke) {
        if (stroke.dragging || end.distance(start) >= dragThreshold)
          this.sweep(
            stroke,
            c.getWorldPoint(last.x, last.y),
            c.getWorldPoint(end.x, end.y),
          );
        else if (stroke.kind === "farm") this.workPlots([stroke.first]);
        else if (
          this.mode === "collect" ||
          !this.tapAt(c.getWorldPoint(end.x, end.y))
        )
          this.collect([stroke.first]);
        fingers.delete(e.pointerId);
        return;
      }
      if (this.selection && fingers.delete(e.pointerId)) {
        const world = c.getWorldPoint(end.x, end.y);
        const indices = this.overlap(this.selection.start, world);
        this.selection = null;
        this.applyBeds?.(indices);
        return;
      }
      if (
        !fingers.delete(e.pointerId) ||
        moved ||
        end.distance(start) >= dragThreshold
      )
        return;
      if (this.construction) {
        const p = c.getWorldPoint(start.x, start.y);
        this.construction.select(this.farmTile(p.x, p.y));
      } else {
        const world = c.getWorldPoint(end.x, end.y);
        const tile = this.workTile(world);
        if (!this.mode && tile !== null && this.playing()) this.inspect(tile);
        else if (this.mode !== "collect") this.tapAt(world);
      }
    };
    canvas.onwheel = (e) => {
      this.stroke = null;
      this.selection = null;
      if (fingers.size) moved = true;
      e.preventDefault();
      this.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    };
  }
  private drawImpact(event: BattleEvent, time: number) {
    if (event.kind === "victory") {
      this.battleFeedback(event);
      return;
    }
    const to = this.effects.add(
      event,
      time,
      (point) => {
        // Units are spread into lanes by the renderer.
        const sprite = this.sprites.get(String(point.id));
        return {
          x: sprite?.x ?? pixel(point.x),
          y: sprite?.y ?? pixel(point.y),
          texture: sprite?.texture.key,
          scale: sprite?.scaleX,
        };
      },
      !!event.gold && bossWave(this.state.wave),
    );
    let origin: { x: number; y: number } | undefined;
    const view = this.cameras.main.worldView;
    const visible = view.contains(to.x, to.y);
    if (event.gold && visible) {
      const canvas = this.game.canvas.getBoundingClientRect();
      origin = {
        x: canvas.x + ((to.x - view.x) / view.width) * canvas.width,
        y: canvas.y + ((to.y - view.y) / view.height) * canvas.height,
      };
    }
    if (event.gold || visible) this.battleFeedback(event, origin);
  }
  beforeInput() {
    return (
      this.playing() &&
      (!this.effects || this.stepSimulation(this.game.loop.now, true))
    );
  }

  private stepSimulation(time: number, forInput = false) {
    const s = this.state;
    const clockBefore = s.clock;
    const interpolation = this.advanceForeground((tickAt) => {
      this.last.clear();
      this.lastCarts.clear();
      for (const cart of activeCarts(s))
        this.lastCarts.set(cart, cartPoint(s, cart));
      for (const u of [...s.units, ...s.enemies])
        this.last.set(u.id, [u.x, u.y]);
      tick(
        s,
        false,
        (event) => this.drawImpact(event, time),
        undefined,
        tickAt,
      );
    }, forInput);
    if (interpolation === undefined) return false;
    this.timer = interpolation;
    if (s.clock !== clockBefore) this.refresh();
    return true;
  }

  update(time: number, delta: number) {
    if (!this.playing() || !this.stepSimulation(time)) {
      this.timer = 0;
      return;
    }
    const s = this.state;
    this.refreshLandscape();
    const reducedMotion = this.motionPreference.matches;
    this.farmMotion.render(
      time,
      this.cameras.main.worldView,
      landscapeTheme(this.artworkAge),
      reducedMotion,
    );
    const leader = s.units[0];
    if (
      s.tutorial === "follow" &&
      leader &&
      s.result === "fight" &&
      !reducedMotion &&
      !this.pointers.size &&
      time >= this.followAfter &&
      !s.plots.some((plot) => plot.stage === "ready")
    ) {
      const c = this.cameras.main;
      if (leader.x >= 5.5) {
        const blend = 1 - Math.exp(-delta / 175);
        const x = pixel(leader.x) + Math.min(48, c.width / c.zoom / 5);
        c.centerOn(
          Phaser.Math.Linear(c.midPoint.x, x, blend),
          Phaser.Math.Linear(c.midPoint.y, pixel(leader.y), blend),
        );
      }
    }
    const plots = s.plots.map((b) => coordinates(b.tile));
    const used = new Set<string>();
    const image = (key: string, texture: string, x: number, y: number) => {
      used.add(key);
      let sprite = this.sprites.get(key);
      if (!sprite) {
        sprite = this.add.sprite(x, y, texture);
        this.sprites.set(key, sprite);
      }
      return sprite
        .setTexture(texture)
        .setPosition(Math.round(x), Math.round(y));
    };
    const g = this.bars.clear();
    const shadow = this.shadows.clear().fillStyle(0x2b3432, 0.22);
    if (this.selection) {
      const { start, end } = this.selection;
      const x = Math.min(start.x, end.x),
        y = Math.min(start.y, end.y);
      const width = Math.abs(start.x - end.x),
        height = Math.abs(start.y - end.y);
      g.fillStyle(0x82f8da, 0.16).fillRect(x, y, width, height);
      g.lineStyle(1, 0x82f8da).strokeRect(x, y, width, height);
      for (const index of this.overlap(start, end)) {
        const [col, row] = plots[index];
        g.lineStyle(3, 0x60ffe2).strokeRect(col * 32 + 3, row * 32 + 3, 26, 26);
      }
    }
    for (const [tile, effect] of this.farmFeedback) {
      const phase = Math.max(0, (time - effect.time) / farmEffectMs);
      if (phase >= 1) {
        this.farmFeedback.delete(tile);
        continue;
      }
      const [x, y] = coordinates(tile).map(pixel);
      const spread = reducedMotion ? 1 : phase;
      g.fillStyle(farmColors[effect.action], 1 - phase);
      for (const side of [-1, 1])
        for (let i = 0; i < 3; i++)
          g.fillRect(
            Math.round(x + side * (5 + (5 + i * 3) * spread)),
            Math.round(y + 6 - i * 4 - 12 * spread + 8 * spread * spread),
            i === 1 ? 3 : 2,
            effect.action === "water" ? 3 : 2,
          );
    }
    const bar = (x: number, y: number, ratio: number, color: number) => {
      g.fillStyle(0x292342).fillRect(x - 13, y, 26, 4);
      g.fillStyle(color).fillRect(x - 12, y + 1, Math.ceil(24 * ratio), 2);
    };
    if (this.construction) {
      const { tile, source, preview } = this.construction;
      const outline = (n: number, color: number, width: number) => {
        const [x, y] = coordinates(n);
        g.lineStyle(width, color).strokeRect(x * 32 + 1, y * 32 + 1, 30, 30);
      };
      if (source !== null) outline(source, 0xffcb73, 3);
      if (tile !== null && tile >= 0 && tile < s.lots * 64) {
        if (preview)
          image(
            "build-preview",
            this.buildingPreview(preview.kind),
            ...(coordinates(tile).map(pixel) as [number, number]),
          )
            .setDepth(4)
            .setAlpha(0.52);
        outline(
          tile,
          preview ? (preview.valid ? 0xbfc5cb : 0xff8378) : 0xffcb73,
          3,
        );
      }
      if (
        this.buildCursor !== null &&
        this.buildCursor >= 0 &&
        this.buildCursor !== tile
      )
        outline(this.buildCursor, 0xffdb9c, 1);
    }
    const stage =
      this.applyBeds || this.construction ? undefined : guidance(s)?.stage;
    s.plots.forEach((p, i) => {
      const x = pixel(plots[i][0]),
        y = pixel(plots[i][1]);
      if (
        this.stroke?.kind === "farm" &&
        this.stroke.visited.has(p.tile) &&
        this.farmFeedback.has(p.tile)
      ) {
        g.lineStyle(3, 0x254741).strokeRect(x - 14, y - 14, 28, 28);
        g.lineStyle(2, 0x92ffd3).strokeRect(x - 14, y - 14, 28, 28);
      } else if (stage === p.stage) {
        g.lineStyle(3, 0x54391c).strokeRect(x - 14, y - 14, 28, 28);
        g.lineStyle(2, 0xffe351).strokeRect(x - 14, y - 14, 28, 28);
      }
      if (p.stage === "seed") {
        g.fillStyle(0x4c3c38).fillRect(x - 7, y - 4, 14, 8);
        g.fillStyle(0xffd574)
          .fillRect(x - 5, y - 2, 3, 3)
          .fillRect(x + 2, y - 3, 3, 3)
          .fillRect(x + 1, y + 1, 2, 2);
      }
      if (p.stage === "wet") {
        image("tile" + i, "leaves", x, y);
        g.fillStyle(0x87dbef)
          .fillRect(x - 10, y + 2, 2, 3)
          .fillRect(x + 8, y + 4, 2, 2);
        bar(x, y + 9, 1 - p.left / p.growth, 0x75ddff);
      }
      if (p.stage === "ready") {
        image(
          "tile" + i,
          p.crop,
          x,
          y + (reducedMotion ? 0 : Math.sin(time / 180)),
        );
        g.lineStyle(1, 0xffdc7d)
          .lineBetween(x + 7, y - 10, x + 13, y - 10)
          .lineBetween(x + 10, y - 13, x + 10, y - 7);
      }
      if (this.applyBeds) {
        const planted = p.stage !== "empty";
        image(
          "plan" + p.tile,
          p.plan,
          x + (planted ? 8 : 0),
          y - (planted ? 8 : 0),
        )
          .setAlpha(planted ? 0.7 : 0.52)
          .setScale(planted ? 0.48 : 0.8)
          .setDepth(4);
      }
    });
    const mineView = this.cameras.main.worldView;
    for (const b of s.sites) {
      const cycle = b.mine?.cycle;
      if (cycle) {
        const [x, y] = coordinates(b.tile).map(pixel);
        bar(x, y - 12, 1 - cycle.left / cycle.duration, 0xffcf69);
        if (mineView.contains(x, y)) {
          const raised = !reducedMotion && Math.floor(time / 210) % 2 === 0;
          const tip = y + (raised ? -4 : 3);
          g.lineStyle(2, 0x74482e).lineBetween(x - 4, y + 6, x + 3, tip);
          g.lineStyle(2, 0xffdc87).lineBetween(x - 1, tip - 3, x + 6, tip + 2);
          if (!raised && !reducedMotion)
            g.fillStyle(0xffe4a4).fillRect(x + 7, y + 4, 2, 2);
        }
      }
      if (b.factory?.cycle) {
        const c = b.factory.cycle;
        const [x, y] = coordinates(b.tile).map(pixel);
        bar(x, y - 12, 1 - c.left / c.duration, c.left ? 0x8affd8 : 0xffcf69);
      }
      const p = b.batch;
      if (!p) continue;
      const [x, y] = coordinates(b.tile).map(pixel);
      if (p.ready.length)
        image(
          "catch" + b.tile,
          p.ready[0],
          x,
          y - 5 + (reducedMotion ? 0 : Math.sin(time / 175) * 2),
        );
      if (p.remaining)
        bar(
          x,
          y - 12,
          1 -
            p.remaining / Math.ceil(methods[b.kind as Method].ticks / b.level),
          0x8affd8,
        );
    }
    for (const w of s.workers) {
      const t = w.progress
        ? (w.progress - 1 + this.timer / stepMs) / duration(w.next, s)
        : 0;
      const x = pixel((w.tile % 8) + ((w.next % 8) - (w.tile % 8)) * t);
      const y = pixel(
        Math.floor(w.tile / 8) +
          (Math.floor(w.next / 8) - Math.floor(w.tile / 8)) * t,
      );
      const working = !!w.work;
      const bob = reducedMotion
        ? 0
        : Math.sin(time / (working ? 72 : w.progress ? 88 : 310) + w.id);
      const task =
        w.target !== null && !facilityJob(w.job)
          ? plotTask(s, w.job, w.target)
          : undefined;
      const dx = w.job === "water" ? -4 : w.job === "plant" ? 4 : 0;
      shadow.fillEllipse(x + dx, y + 11, 15, 4);
      image(
        "worker" + w.id,
        w.job === "farmer" ? "harvest" : w.job,
        x + dx,
        y + bob * (working ? 4 : w.progress ? 2 : 1),
      );
      const targetTile =
        w.target === null
          ? undefined
          : w.target < plots.length
            ? s.plots[w.target].tile
            : s.sites[w.target - plots.length].tile;
      if (targetTile !== undefined) {
        const [tx, ty] = coordinates(targetTile);
        const color = {
          ranch: 0xffafaf,
          pond: 0x54dddd,
          pier: 0xfdf4bc,
          plant: 0xffed88,
          water: 0x5ee6ff,
          harvest: 0xff8966,
          farmer: 0xffdb84,
          altar: 0xc3a0e4,
          workshop: 0xbf7245,
          culture: 0x68c5ac,
          processor: 0x829cb4,
        }[task ?? w.job];
        g.lineStyle(2, color).strokeRect(tx * 32 + 2, ty * 32 + 2, 28, 28);
        if (working) {
          const targetX = pixel(tx),
            targetY = pixel(ty);
          const direction = targetX < x ? -1 : 1;
          const toolX = Math.round(x + direction * 10),
            toolY = Math.round(y + 3 + bob * 4);
          g.lineStyle(2, 0x664635).lineBetween(
            x + direction * 5,
            y + 6,
            toolX,
            toolY,
          );
          g.fillStyle(color).fillRect(toolX - 2, toolY - 2, 5, 3);
          const phase = reducedMotion ? 1 : Math.floor(time / 90) % 4;
          if (task === "water" || w.job === "pond" || w.job === "pier") {
            g.fillStyle(0x91e9ef, 0.85)
              .fillRect(targetX - 4, targetY - 6 + phase, 2, 3)
              .fillRect(targetX + 4, targetY - 2 + phase, 2, 2);
          } else {
            g.fillStyle(color, 0.85)
              .fillRect(targetX - 3 - phase, targetY - 2 - phase, 2, 2)
              .fillRect(targetX + 3 + phase, targetY + 2 - phase, 2, 2);
          }
        }
      }
    }
    for (const [index, cart] of activeCarts(s).entries()) {
      const next = cartPoint(s, cart);
      const last = this.lastCarts.get(cart) ?? next;
      const moving = last.x !== next.x || last.y !== next.y;
      const fraction = this.timer / stepMs;
      const cx =
        pixel(Phaser.Math.Linear(last.x, next.x, fraction)) + (index % 3) * 4;
      const cy = pixel(Phaser.Math.Linear(last.y, next.y, fraction));
      const bob = reducedMotion
        ? 0
        : Math.sin(time / (moving ? 88 : 310) + index);
      const direction = next.x < last.x ? -1 : 1;
      const cartX = cx - direction * 13;
      shadow.fillEllipse(cx, cy + 11, 15, 4);
      image("collector" + index, "collector", cx, cy + bob * (moving ? 2 : 1));
      g.lineStyle(2, 0x664635).lineBetween(
        cx - direction * 5,
        cy + 5,
        cartX,
        cy + 5,
      );
      g.fillStyle(0x553546)
        .fillRect(cartX - 7, cy + 1, 14, 7)
        .fillRect(cartX - 6, cy + 8, 3, 3)
        .fillRect(cartX + 3, cy + 8, 3, 3);
      if (cart.load) g.fillStyle(0xffce4d).fillRect(cartX - 5, cy - 2, 10, 6);
    }
    bar(pixel(gate.x), pixel(2), s.gateHP / gate.hp, 0xffda6a);
    const def = battleDefinition(s);
    for (const enemy of s.enemies) {
      const spot = enemy.windup;
      const area = spot && enemyArea(enemy.enemy ?? "sprig", s.wave);
      if (!spot || !area) continue;
      const progress =
        1 -
        Math.max(0, spot.until - s.clock - this.timer / stepMs) / area.windup;
      const radius = area.radius * 32;
      g.fillStyle(0xe94f37, 0.17).fillCircle(
        pixel(spot.x),
        pixel(spot.y),
        radius,
      );
      g.fillStyle(0xff845e, 0.25).fillCircle(
        pixel(spot.x),
        pixel(spot.y),
        radius * progress,
      );
      g.lineStyle(2, 0xff9b71, 0.95).strokeCircle(
        pixel(spot.x),
        pixel(spot.y),
        radius,
      );
    }
    const healthCells = new Set<string>();
    const draw = (u: Unit, ally: boolean) => {
      const kind = u.enemy ?? (bossWave(s.wave) ? "warden" : "sprig");
      const boss = !ally && kind === "warden";
      const lane = u.id % 25;
      const before = this.last.get(u.id) ?? [u.x, u.y];
      const lerp = (from: number, to: number) =>
        pixel(from + ((to - from) * this.timer) / stepMs);
      const x = Math.round(lerp(before[0], u.x));
      const y = Math.round(
        lerp(before[1], u.y) +
          (ally ? 0 : Math.max(0, 1 - (u.x - gate.x) / 7)) *
            [0, -25, 25, -50, 50][lane % 5] +
          (reducedMotion ? 0 : Math.sin(time / 116 + lane) * 2),
      );
      const { shift, flash } = this.effects.pose(u.id, time);
      const harvest =
        u.home === undefined ? undefined : this.farmFeedback.get(u.home);
      const hop =
        !reducedMotion && harvest?.unitId === u.id
          ? Math.round(
              12 *
                Math.sin(
                  Math.PI *
                    Math.min(
                      1,
                      Math.max(0, (time - harvest.time) / farmEffectMs),
                    ),
                ),
            )
          : 0;
      if (u.x >= gate.x || u.home === undefined)
        shadow.fillEllipse(x + shift, y + 10, boss ? 37 : 22, 5);
      const sprite = image(
        String(u.id),
        ally ? u.crop : kind,
        x + shift,
        y - hop,
      );
      sprite.setScale(boss ? 1.7 : 1);
      sprite.setAlpha(flash ? 0.62 : 1);
      if (flash) {
        g.lineStyle(2, 0xfff5d6, 0.95)
          .lineBetween(x + shift - 8, y - 6, x + shift + 8, y + 5)
          .lineBetween(x + shift + 1, y - 9, x + shift + 6, y - 5);
      }
      const maxHP = ally ? maxAllyHP(s, u.crop) : enemyHP(def, s.wave, kind);
      const cell = `${Math.round((x + shift) / 15)}:${Math.round((y - hop) / 7)}`;
      if (boss || (u.hp < maxHP && !healthCells.has(cell))) {
        healthCells.add(cell);
        bar(
          x + shift,
          y - hop - (boss ? 23 : 19),
          u.hp / maxHP,
          ally ? 0x97ec65 : 0xff7669,
        );
      }
    };
    for (const ally of visibleAllies(s.units)) draw(ally, true);
    s.enemies.forEach((u) => draw(u, false));
    const drops = this.groundDrops.clear();
    for (const item of s.drops) {
      const x = pixel(item.x),
        y = pixel(item.y);
      const left = item.expires - s.clock;
      const color = 0xffd36f;
      drops.fillStyle(0x302c43, 0.8).fillCircle(x, y, 5);
      drops.fillStyle(
        color,
        left <= 50 && Math.floor(s.clock / 3) % 2 ? 0.45 : 1,
      );
      drops.fillRect(x - 3, y - 3, 6, 6);
      drops.fillRect(
        x - 4,
        y + 6,
        Math.ceil((8 * left) / economy.dropTicks),
        1,
      );
    }
    this.effects.draw(time);
    for (const [key, sprite] of this.sprites)
      if (!used.has(key)) {
        sprite.destroy();
        this.sprites.delete(key);
      }
  }
}
