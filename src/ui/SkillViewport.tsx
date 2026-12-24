import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

const minZoom = 0.1;
const maxZoom = 1.6;
type Point = { x: number; y: number };

function pinch(points: Map<number, Point>) {
  const [a, b] = points.values();
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    span: Math.hypot(b.x - a.x, b.y - a.y),
  };
}

export function SkillViewport({
  width,
  height,
  children,
}: {
  width: number;
  height: number;
  children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const scale = useRef(1);
  const [zoom, setZoom] = useState(1);

  function zoomAt(value: number, from: Point, to = from) {
    const view = viewport.current!;
    const next = Math.min(maxZoom, Math.max(minZoom, value));
    const ratio = next / scale.current;
    const map = world.current!;
    const before = map.getBoundingClientRect();
    // Preserve the world position beneath the pointer, or beneath the moving pinch center.
    const x = (from.x - before.left) * ratio;
    const y = (from.y - before.top) * ratio;
    scale.current = next;
    map.style.setProperty("--skill-zoom", String(next));
    const after = map.getBoundingClientRect();
    view.scrollBy(after.left + x - to.x, after.top + y - to.y);
    setZoom(next);
  }

  function zoomFromCenter(value: number) {
    const view = viewport.current!;
    const { left, top } = view.getBoundingClientRect();
    zoomAt(value, {
      x: left + view.clientLeft + view.clientWidth / 2,
      y: top + view.clientTop + view.clientHeight / 2,
    });
  }

  function fit() {
    const view = viewport.current!;
    zoomFromCenter(
      Math.min(view.clientWidth / width, view.clientHeight / height),
    );
    view.scrollTo(0, 0);
  }

  useEffect(() => {
    const view = viewport.current!;
    const points = new Map<number, Point>();
    let start: Point;
    let dragging = false;
    let suppressClick = false;

    function beginDrag() {
      dragging = true;
      suppressClick = true;
      view.dataset.dragging = "true";
      for (const id of points.keys()) view.setPointerCapture(id);
    }

    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? view.clientHeight
            : 1;
      const delta = Math.max(-180, Math.min(180, event.deltaY * unit));
      zoomAt(scale.current * Math.exp(-delta * 0.0025), {
        x: event.clientX,
        y: event.clientY,
      });
    }

    function onDown(event: PointerEvent) {
      if (event.button !== 0 || points.size >= 2) return;
      const point = { x: event.clientX, y: event.clientY };
      if (points.size === 0) {
        start = point;
        suppressClick = false;
      }
      points.set(event.pointerId, point);
      if (points.size === 2) beginDrag();
    }

    function onMove(event: PointerEvent) {
      const previous = points.get(event.pointerId);
      if (!previous) return;
      const point = { x: event.clientX, y: event.clientY };
      if (points.size === 2) {
        const before = pinch(points);
        points.set(event.pointerId, point);
        const after = pinch(points);
        zoomAt(
          (scale.current * after.span) / Math.max(1, before.span),
          before.center,
          after.center,
        );
        return;
      }
      if (!dragging && Math.hypot(point.x - start.x, point.y - start.y) < 6)
        return;
      if (!dragging) beginDrag();
      points.set(event.pointerId, point);
      view.scrollBy(previous.x - point.x, previous.y - point.y);
    }

    function onUp(event: PointerEvent) {
      if (!points.delete(event.pointerId) || points.size > 0) return;
      dragging = false;
      delete view.dataset.dragging;
    }

    function onClick(event: MouseEvent) {
      if (!suppressClick || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
    }

    view.addEventListener("wheel", onWheel, { passive: false });
    view.addEventListener("pointerdown", onDown);
    view.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    view.addEventListener("click", onClick, true);
    return () => {
      view.removeEventListener("wheel", onWheel);
      view.removeEventListener("pointerdown", onDown);
      view.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      view.removeEventListener("click", onClick, true);
    };
  }, []);

  return (
    <>
      <div
        className="skill-toolbar"
        role="group"
        aria-label="スキルツリーの表示"
      >
        <button
          aria-label="スキルツリーを縮小"
          disabled={zoom <= minZoom}
          onClick={() => zoomFromCenter(scale.current / 1.25)}
        >
          −
        </button>
        <output aria-label="表示倍率">{Math.round(zoom * 100)}%</output>
        <button
          aria-label="スキルツリーを拡大"
          disabled={zoom >= maxZoom}
          onClick={() => zoomFromCenter(scale.current * 1.25)}
        >
          ＋
        </button>
        <button onClick={fit}>全体表示</button>
      </div>
      <div
        className="skill-scroll"
        ref={viewport}
        tabIndex={0}
        aria-label="スキルの枝"
      >
        <div
          className="skill-world"
          ref={world}
          style={
            {
              "--skill-width": width + "px",
              "--skill-height": height + "px",
            } as CSSProperties
          }
        >
          {children}
        </div>
      </div>
    </>
  );
}
