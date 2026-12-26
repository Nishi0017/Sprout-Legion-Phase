import { goldValue } from "../core/gold";
import { initial, type State } from "../core/game";
import { key, backup, encode, decode, saveVersion, type Save } from "./save";
import { resume, elapsed } from "./away";
type Report = ReturnType<typeof resume>;
export type AwayReport = Omit<Report, "save">;
type Status =
  "playing" | "loading" | "damaged" | "failed" | "conflict" | "hidden";

export class Session {
  status: Status = "loading";
  report: AwayReport | null = null;
  savedAt = 0;
  private timeAnchor = Date.now();
  private monotonicAnchor = performance.now();

  // Use monotonic elapsed time within a session and the last committed
  // timestamp as a lower bound after reload or system clock rollback.
  now() {
    const monotonic = performance.now();
    const elapsed = monotonic - this.monotonicAnchor;
    const observed = Math.max(
      Date.now(),
      this.savedAt,
      this.timeAnchor + elapsed,
    );
    this.timeAnchor = observed;
    this.monotonicAnchor = monotonic;
    return Math.floor(observed);
  }

  private current: string | null = null;
  private pending?: Report;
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
      const next = encode(save.state, save.savedAt);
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
  snapshot(): Save {
    return {
      version: saveVersion,
      state: this.game,
      savedAt: this.now(),
    };
  }
  save() {
    if (this.status !== "playing") return;
    if (this.write(this.snapshot())) this.notify();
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
    this.show("loading");
    const now = Math.max(this.now(), save.savedAt);
    const id = ++this.generation;
    if (elapsed(save.savedAt, now) < 500) {
      this.finish(resume(save, now));
      return;
    }
    this.worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
    this.worker.onmessage = ({ data }) => {
      if (id === this.generation) {
        this.worker?.terminate();
        this.finish(data);
      }
    };
    this.worker.onerror = () => {
      this.worker?.terminate();
      this.show("failed");
    };
    this.worker.postMessage({ save, now });
  }
  private finish(result: Report) {
    this.pending = result;
    if (!this.write(result.save)) return;
    this.pending = undefined;
    this.suspended = undefined;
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
    this.show("playing");
    if (document.hidden) this.hide();
  }
  hide() {
    if (this.status === "loading") {
      this.generation++;
      this.worker?.terminate();
      this.show("hidden");
      return;
    }
    if (this.status !== "playing") return;
    this.suspended = this.snapshot();
    if (this.write(this.suspended)) this.show("hidden");
  }
  wake() {
    if (this.status !== "hidden") return;
    if (this.suspended) this.calculate(structuredClone(this.suspended));
    else this.load();
  }
  retry() {
    if (this.pending) this.finish(this.pending);
    else if (this.suspended) this.calculate(structuredClone(this.suspended));
    else if (this.current === null || !this.savedAt) this.load();
    else if (this.write(this.snapshot())) this.show("playing");
  }
  replace(save: Save) {
    // A restored file starts at the chosen snapshot, without retroactive payouts.
    if (
      !this.write(
        { ...save, savedAt: Math.max(save.savedAt, this.now()) },
        this.status !== "damaged",
      )
    )
      return;
    this.show("loading");
    location.reload();
  }
  download(raw = encode(this.game, this.now())) {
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
