import { displayGold, goldValue, type Gold } from "../core/gold";

type ScreenPoint = { x: number; y: number };

export function goldEffects(layer: HTMLElement, balance: HTMLElement) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let previous: { amount: bigint; expires: number } | undefined;
  let pulse: Animation | undefined;

  function animate(
    node: HTMLSpanElement,
    frames: Keyframe[],
    duration: number,
  ) {
    layer.append(node);
    const animation = node.animate(frames, { duration, fill: "both" });
    const remove = () => node.remove();
    animation.onfinish = remove;
    animation.oncancel = remove;
  }

  return {
    show(amount: Gold, source?: ScreenPoint, bonus = false) {
      const rect = balance.getBoundingClientRect();
      const target = {
        x: (rect.left + rect.right) / 2,
        y: (rect.top + rect.bottom) / 2,
      };
      if (rect.bottom < 0 || rect.top > window.innerHeight) return;
      const moving = !reducedMotion.matches;
      const now = performance.now();
      const total =
        goldValue(amount) +
        (previous && now < previous.expires ? previous.amount : 0n);
      previous = { amount: total, expires: now + 620 };
      layer.querySelector(".gold-gain")?.remove();
      const gain = document.createElement("span");
      gain.className = bonus ? "gold-gain gold-bonus" : "gold-gain";
      gain.textContent = `+${displayGold(total)} G`;
      gain.style.left = `${Math.max(4, rect.right)}px`;
      gain.style.top = `${rect.bottom + 1}px`;
      animate(
        gain,
        moving
          ? [
              { opacity: 1, transform: "translate(-100%, 4px)" },
              { opacity: 1, offset: 0.65 },
              { opacity: 0, transform: "translate(-100%, -5px)" },
            ]
          : [{ opacity: 1 }, { opacity: 1 }],
        900,
      );

      pulse?.cancel();
      if (!moving) return;
      pulse = balance.animate(
        [
          { transform: "scale(1)", color: "#ffcf62" },
          { transform: "scale(1.12)", color: "#fff3c4", offset: 0.28 },
          { transform: "scale(1)", color: "#ffcf62" },
        ],
        { duration: 330 },
      );
      if (!source || layer.querySelectorAll(".gold-flight").length >= 6) return;
      const coin = document.createElement("span");
      coin.className = "gold-flight";
      coin.style.left = `${source.x}px`;
      coin.style.top = `${source.y}px`;
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      animate(
        coin,
        [
          { transform: "translate(-50%, -50%) scale(0.85)", opacity: 1 },
          {
            transform: `translate(calc(-50% + ${dx * 0.35}px), calc(-50% + ${dy * 0.62 - 24}px)) scale(1.12)`,
            offset: 0.48,
          },
          {
            transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.58)`,
            opacity: 0.25,
          },
        ],
        460,
      );
    },
    clear() {
      previous = undefined;
      pulse?.cancel();
      for (const node of layer.children)
        for (const animation of node.getAnimations()) animation.cancel();
      layer.replaceChildren();
    },
  };
}
