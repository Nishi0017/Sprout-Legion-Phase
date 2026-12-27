import { resume } from "./away";
import type { Save } from "./save";

export type ResumeMessage =
  | { type: "progress"; percent: number }
  | {
      type: "result";
      result: ReturnType<typeof resume>;
      startedAt: number;
      finishedAt: number;
    };

self.onmessage = ({ data }: MessageEvent<{ save: Save; now: number }>) => {
  const startedAt = performance.timeOrigin + performance.now();
  const result = resume(data.save, data.now, (percent) => {
    self.postMessage({ type: "progress", percent } satisfies ResumeMessage);
  });
  self.postMessage({
    type: "result",
    result,
    startedAt,
    finishedAt: performance.timeOrigin + performance.now(),
  } satisfies ResumeMessage);
};
