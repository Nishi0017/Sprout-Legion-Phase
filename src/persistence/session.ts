import { displayGold, goldValue } from "../core/gold";
import { fighters, waveLabel } from "../content/rules";
import { initial, type State } from "../core/game";
import { key, backup, encode, decode, saveVersion, type Save } from "./save";
import { resume, elapsed } from "./away";
type Report = ReturnType<typeof resume>;
type Status =
  "playing" | "loading" | "damaged" | "failed" | "conflict" | "hidden";

export class Session {
  status: Status = "loading";
  report = "";
  savedAt = 0;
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
      savedAt: Math.max(Date.now(), this.savedAt),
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
    const now = Date.now();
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
    if (
      result.steps >= 50 ||
      result.gold ||
      result.materials ||
      result.losses ||
      result.discoveries.length
    ) {
      const mode = result.wave
        ? "Wave " + waveLabel(result.wave) + " 周回"
        : "農場のみ";
      this.report =
        mode +
        " ・ 有効 " +
        Math.floor(result.steps / 10) +
        "秒　資金 " +
        (goldValue(result.gold) >= 0n ? "+" : "") +
        displayGold(result.gold) +
        " G　素材 ＋" +
        result.materials +
        "　戦死 " +
        result.losses +
        "体" +
        (result.switched ? "　元のWaveに復帰" : "") +
        (result.discoveries.length
          ? "　図鑑に登録 " +
            result.discoveries.map((kind) => fighters[kind].name).join("・")
          : "");
    }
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
      !this.write({ ...save, savedAt: Date.now() }, this.status !== "damaged")
    )
      return;
    this.show("loading");
    location.reload();
  }
  download(raw = encode(this.game, Date.now())) {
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
