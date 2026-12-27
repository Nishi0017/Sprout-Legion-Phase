import { stepMs } from "../content/rules";
import {
  ForegroundClock,
  maxForegroundFrameTicks,
  wallOnlySleepMs,
} from "./foregroundClock";
import { goldValue } from "../core/gold";
import { initial, type State } from "../core/game";
import { key, backup, encode, decode, saveVersion, type Save } from "./save";
import { resume, elapsed } from "./away";
import type { ResumeMessage } from "./worker";
type Report = ReturnType<typeof resume>;
export type AwayReport = Omit<Report, "save">;
type Status =
  "playing" | "loading" | "damaged" | "failed" | "conflict" | "hidden";

export class Session {
  status: Status = "loading";
  report: AwayReport | null = null;
  savedAt = 0;
  awayMs = 0;
  progress = 0;
  private readonly foreground = new ForegroundClock();
  private timeAnchor = Date.now();
  private monotonicAnchor = performance.now();

  // Use monotonic elapsed time within a session and the last committed
  // timestamp as a lower bound after reload or system clock rollback.
  now() {
    return this.readTime(performance.now(), Date.now());
  }

  private readTime(monotonic: number, wall: number) {
    const elapsed = monotonic - this.monotonicAnchor;
    const observed = Math.max(wall, this.savedAt, this.timeAnchor + elapsed);
    this.timeAnchor = observed;
    this.monotonicAnchor = monotonic;
    return Math.floor(observed);
  }

  private current: string | null = null;
  private pending?: { result: Report; foregroundStart: number };
  private suspended?: Save;
  private generation = 0;
  private worker?: Worker;
  constructor(
    readonly game: State,
    private notify: () => void,
  ) {}
  private show(status: Status) {
    this.status = status;
    this.notify();
  }
  private write(save: Save, keepBackup = true) {
    try {
      if (localStorage.getItem(key) !== this.current) {
        this.show("conflict");
        return false;
      }
      const next = encode(
        save.state,
        save.savedAt,
        save.foregroundMs,
        save.foregroundAt,
      );
      if (keepBackup && this.current)
        localStorage.setItem(backup, this.current);
      localStorage.setItem(key, next);
      this.current = next;
      this.savedAt = save.savedAt;
      return true;
    } catch {
      this.show("failed");
      return false;
    }
  }
  private snapshot(savedAt = this.now()): Save {
    return {
      version: saveVersion,
      state: this.game,
      savedAt,
      foregroundMs: this.foreground.pendingMs,
    };
  }

  private observeForeground() {
    const monotonic = performance.now();
    const wall = Date.now();
    const at = this.readTime(monotonic, wall);
    const sleepMs = this.foreground.observe(monotonic, at);
    return { at, sleepMs };
  }

  private checkpoint(at: number, resumeNow: boolean) {
    this.suspended = this.snapshot(at);
    if (!this.write(this.suspended)) return;
    this.show("hidden");
    if (resumeNow) this.wake();
  }

  private foregroundTime() {
    if (this.status !== "playing" || document.hidden) return;
    const { at, sleepMs } = this.observeForeground();
    if (!sleepMs) return at;
    this.checkpoint(at - sleepMs, true);
  }

  advanceForeground(run: (tickAt: number) => void, forInput = false) {
    const at = this.foregroundTime();
    if (at === undefined) return;
    // Wait for a stalled simulation to catch up before changing its state.
    // At most one tick is due on an input between normal animation frames.
    if (forInput && this.foreground.pendingMs >= 2 * stepMs) return;
    return this.foreground.drain(at, run);
  }

  save() {
    const at = this.foregroundTime();
    if (at === undefined) return;
    const save = this.snapshot(at);
    if (this.write(save)) this.notify();
    else this.suspended = save;
  }
  load() {
    let raw;
    try {
      raw = localStorage.getItem(key);
      this.current = raw;
    } catch {
      this.show("failed");
      return;
    }
    try {
      const save = raw === null ? this.snapshot() : decode(raw);
      this.calculate(save);
    } catch {
      this.show("damaged");
    }
  }
  private calculate(save: Save) {
    const now = Math.max(this.now(), save.savedAt);
    const started = performance.now();
    this.awayMs = now - save.savedAt;
    this.progress = 0;
    this.show("loading");
    const id = ++this.generation;
    const foregroundTicks = Math.floor((save.foregroundMs ?? 0) / stepMs);
    if (
      elapsed(save.savedAt, now) < 500 &&
      foregroundTicks <= maxForegroundFrameTicks
    ) {
      this.finish(resume(save, now), started);
      return;
    }
    const worker = (this.worker = new Worker(
      new URL("./worker.ts", import.meta.url),
      {
        type: "module",
      },
    ));
    const close = () => {
      worker.terminate();
      if (this.worker === worker) this.worker = undefined;
    };
    worker.onmessage = ({ data }: MessageEvent<ResumeMessage>) => {
      if (id !== this.generation) return;
      if (data.type === "progress") {
        if (data.percent > this.progress) {
          this.progress = data.percent;
          this.notify();
        }
        return;
      }
      const workerStart = data.startedAt - performance.timeOrigin;
      const workerEnd = data.finishedAt - performance.timeOrigin;
      const received = performance.now();
      performance.measure("away:worker-startup", {
        start: started,
        end: workerStart,
      });
      performance.measure("away:simulation", {
        start: workerStart,
        end: workerEnd,
      });
      performance.measure("away:worker-transfer", {
        start: workerEnd,
        end: received,
      });
      close();
      this.finish(data.result, started);
    };
    worker.onerror = () => {
      close();
      if (id === this.generation) this.show("failed");
    };
    worker.postMessage({ save, now });
  }
  private finish(result: Report, foregroundStart = performance.now()) {
    this.pending = { result, foregroundStart };
    const started = performance.now();
    const monotonic = performance.now();
    const wall = Date.now();
    const foregroundElapsed = monotonic - foregroundStart;
    const pending = (result.save.foregroundMs ?? 0) + foregroundElapsed;
    const at = Math.max(result.save.savedAt, this.readTime(monotonic, wall));
    const sleepMs = wallOnlySleepMs(
      at - result.save.savedAt - foregroundElapsed,
    );
    const saved = {
      ...result.save,
      savedAt: at - sleepMs,
      foregroundMs: pending,
    };
    if (!this.write(saved)) return;
    this.foreground.reset(pending, monotonic, saved.savedAt);
    if (result.awayMs >= 100_000)
      performance.measure("away:save", {
        start: started,
        end: performance.now(),
      });
    this.pending = undefined;
    this.suspended = undefined;
    if (!result.save.state.recoveryWait) delete this.game.recoveryWait;
    Object.assign(this.game, result.save.state);
    const { save, ...summary } = result;
    if (
      goldValue(summary.gold) !== 0n ||
      summary.materials ||
      summary.losses ||
      summary.points ||
      summary.produced ||
      summary.kills ||
      summary.wins ||
      summary.defeats ||
      summary.refundOverflow ||
      summary.discarded ||
      summary.discoveries.length ||
      Object.keys(summary.souls).length ||
      (summary.awayMs >= 10_000 &&
        (summary.capped ||
          summary.fundsPaused ||
          summary.waitingForAllies ||
          summary.shortages.length))
    )
      this.report = summary;
    if (sleepMs) {
      this.suspended = saved;
      if (document.hidden) this.show("hidden");
      else this.calculate(structuredClone(saved));
      return;
    }
    this.show("playing");
    if (document.hidden) this.hide();
  }
  hide() {
    if (this.status === "loading") {
      this.generation++;
      this.worker?.terminate();
      this.worker = undefined;
      this.show("hidden");
      return;
    }
    if (this.status !== "playing") return;
    const { at, sleepMs } = this.observeForeground();
    this.checkpoint(at - sleepMs, false);
  }
  wake() {
    if (this.status !== "hidden") return;
    if (this.suspended) this.calculate(structuredClone(this.suspended));
    else this.load();
  }
  retry() {
    if (this.pending)
      this.finish(this.pending.result, this.pending.foregroundStart);
    else if (this.suspended) this.calculate(structuredClone(this.suspended));
    else this.load();
  }
  replace(save: Save) {
    // A restored file starts at the chosen snapshot, without retroactive payouts.
    if (
      !this.write(
        {
          ...save,
          savedAt: Math.max(save.savedAt, this.now()),
          // Rebase away rewards, keeping potion deadlines on the original
          // timeline of the already elapsed foreground ticks.
          ...(save.foregroundMs && {
            foregroundAt: save.foregroundAt ?? save.savedAt,
          }),
        },
        this.status !== "damaged",
      )
    )
      return;
    this.show("loading");
    location.reload();
  }
  download(raw?: string) {
    if (raw === undefined) {
      const at = this.foregroundTime();
      const save =
        this.pending?.result.save ?? this.suspended ?? this.snapshot(at);
      raw = encode(
        save.state,
        save.savedAt,
        save.foregroundMs,
        save.foregroundAt,
      );
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([raw], { type: "application/json" }),
    );
    link.download = "sprout-legion-" + Date.now() + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  recover() {
    try {
      const raw = localStorage.getItem(backup);
      if (!raw) throw Error();
      this.replace(decode(raw));
    } catch {
      alert("復元できるバックアップがありません。");
    }
  }
  reset() {
    if (confirm("現在の記録を初期化して最初から始めますか？"))
      this.replace({
        version: saveVersion,
        state: initial(),
        savedAt: Date.now(),
      });
  }
}
