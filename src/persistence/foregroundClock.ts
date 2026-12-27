import { stepMs } from "../content/rules";

export const maxForegroundFrameTicks = 8;
const frameBudgetMs = 6;
export function wallOnlySleepMs(gap: number) {
  return gap >= 2_000 ? Math.floor(gap) : 0;
}

export class ForegroundClock {
  pendingMs = 0;
  private monotonic = 0;
  private wall = 0;

  reset(pendingMs: number, monotonic: number, wall: number) {
    this.pendingMs = pendingMs;
    this.monotonic = monotonic;
    this.wall = wall;
  }

  // Some browsers stop the monotonic clock during OS sleep. A wall-only jump
  // is classified as away time, while a delayed frame accumulates normally.
  observe(monotonic: number, wall: number) {
    const elapsed = Math.max(0, monotonic - this.monotonic);
    const expectedWall = this.wall + elapsed;
    const wallOnly = wall - expectedWall;
    this.monotonic = monotonic;
    this.wall = Math.max(wall, expectedWall);
    this.pendingMs += elapsed;
    return wallOnlySleepMs(wallOnly);
  }

  drain(
    at: number,
    run: (tickAt: number) => void,
    now = () => performance.now(),
  ) {
    const started = now();
    for (
      let count = 0;
      this.pendingMs >= stepMs && count < maxForegroundFrameTicks;
      count++
    ) {
      this.pendingMs -= stepMs;
      run(Math.floor(at - this.pendingMs));
      if (now() - started >= frameBudgetMs) break;
    }
    return Math.min(this.pendingMs, stepMs);
  }
}
