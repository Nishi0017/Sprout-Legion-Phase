import { useEffect, useState } from "react";

type Hint = { text: string; x: number; y: number };
type Touch = {
  id: number;
  x: number;
  y: number;
  shown: boolean;
  canvas: boolean;
};

export function Tooltips({
  canvasHint,
}: {
  canvasHint: (x: number, y: number) => string | undefined;
}) {
  const [hint, show] = useState<Hint | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    let touch: Touch | undefined;
    let blockedClick: { x: number; y: number; until: number } | undefined;
    const pointers = new Set<number>();
    const lookup = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      return (
        el?.closest<HTMLElement>("[data-tip]")?.dataset.tip ??
        (el?.matches("#world canvas")
          ? canvasHint(e.clientX, e.clientY)
          : undefined)
      );
    };
    const clear = () => {
      clearTimeout(timer);
      show(null);
    };
    const schedule = (e: PointerEvent, delay: number, active?: Touch) => {
      const text = lookup(e);
      if (!text) return;
      timer = window.setTimeout(() => {
        if (active) active.shown = true;
        show({ text, x: e.clientX, y: e.clientY });
      }, delay);
    };
    const down = (e: PointerEvent) => {
      clear();
      blockedClick = undefined;
      pointers.add(e.pointerId);
      if (pointers.size !== 1 || e.pointerType !== "touch") return;
      touch = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        shown: false,
        canvas:
          e.target instanceof Element && e.target.matches("#world canvas"),
      };
      schedule(e, 600, touch);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && !e.buttons && !pointers.size) {
        clear();
        schedule(e, 700);
      } else if (touch?.id === e.pointerId) {
        if (touch.shown && pointers.size === 1) {
          e.stopImmediatePropagation();
        } else if (
          pointers.size > 1 ||
          Math.hypot(e.clientX - touch.x, e.clientY - touch.y) >= 8
        ) {
          clear();
        }
      }
    };
    const end = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      clearTimeout(timer);
      if (touch?.id !== e.pointerId) return;
      if (touch.shown && e.type === "pointerup") {
        blockedClick = {
          x: e.clientX,
          y: e.clientY,
          until: performance.now() + 800,
        };
        e.preventDefault();
        if (touch.canvas) e.stopImmediatePropagation();
      }
      touch = undefined;
    };
    const click = (e: MouseEvent) => {
      if (
        !blockedClick ||
        performance.now() > blockedClick.until ||
        e.detail === 0 ||
        Math.hypot(e.clientX - blockedClick.x, e.clientY - blockedClick.y) > 16
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      blockedClick = undefined;
    };
    const context = (e: MouseEvent) => {
      if (touch && lookup(e)) e.preventDefault();
    };
    const hide = () => {
      clear();
      touch = undefined;
      pointers.clear();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
    window.addEventListener("click", click, true);
    window.addEventListener("contextmenu", context, true);
    window.addEventListener("scroll", clear, true);
    window.addEventListener("wheel", clear, true);
    window.addEventListener("blur", hide);
    document.addEventListener("pointerleave", clear);
    window.addEventListener("keydown", clear);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("click", click, true);
      window.removeEventListener("contextmenu", context, true);
      window.removeEventListener("scroll", clear, true);
      window.removeEventListener("wheel", clear, true);
      window.removeEventListener("blur", hide);
      document.removeEventListener("pointerleave", clear);
      window.removeEventListener("keydown", clear);
    };
  }, [canvasHint]);

  if (!hint) return null;
  const width = Math.min(285, window.innerWidth - 24);
  return (
    <div
      className="info-tooltip"
      role="tooltip"
      style={{
        width,
        left: Math.max(12, Math.min(hint.x - 18, innerWidth - width - 12)),
        ...(hint.y > innerHeight / 2
          ? { bottom: innerHeight - hint.y + 16 }
          : { top: hint.y + 19 }),
      }}
    >
      {hint.text}
    </div>
  );
}
