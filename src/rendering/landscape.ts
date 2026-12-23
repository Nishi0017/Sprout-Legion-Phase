import { economy } from "../content/rules";
import type { State } from "../core/game";

const themes = [
  {
    grass: ["#70a65d", "#77ac62"],
    tuft: "#5b9055",
    border: "#6a9957",
    accent: "#ffe19c",
    shadow: "#345947",
    road: "#c79764",
    curb: "#826147",
    house: "#bb614b",
    store: "#52858d",
    trim: "#bb855d",
  },
  {
    grass: ["#79ad63", "#80b569"],
    tuft: "#639752",
    border: "#719c5d",
    accent: "#ffd49e",
    shadow: "#385d46",
    road: "#d2a66f",
    curb: "#997251",
    house: "#cb714f",
    store: "#4d8990",
    trim: "#dbaf69",
  },
  {
    grass: ["#6d9b85", "#74a38a"],
    tuft: "#56836f",
    border: "#649381",
    accent: "#e9c4ff",
    shadow: "#36565e",
    road: "#a7a59b",
    curb: "#686e7b",
    house: "#8361a7",
    store: "#4e7898",
    trim: "#d7ade8",
  },
  {
    grass: ["#8da178", "#94a980"],
    tuft: "#708667",
    border: "#82946e",
    accent: "#ffda96",
    shadow: "#3f594e",
    road: "#ada18b",
    curb: "#6f6e72",
    house: "#a15e49",
    store: "#546b7e",
    trim: "#ffc97f",
  },
  {
    grass: ["#79a69c", "#82afa3"],
    tuft: "#639187",
    border: "#709a90",
    accent: "#acefda",
    shadow: "#365965",
    road: "#a1afb3",
    curb: "#626f81",
    house: "#557a99",
    store: "#5f5e92",
    trim: "#a9f2df",
  },
] as const;

export type Theme = (typeof themes)[number];
export type Paint = (
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) => void;
export const landscapeAge = (s: State) => (s.advanced ? 1 + s.lab.era : 0);
export const landscapeTheme = (age: number) => themes[age];

export function terrain(rect: Paint, s: State, theme: Theme) {
  const age = landscapeAge(s);
  const occupied = new Set(s.sites.map((site) => site.tile));
  // Scenic detail uses a separate deterministic sequence.
  let seed = 941;
  const random = (limit: number) =>
    (seed = (seed * 16807) % 2147483647) % limit;
  for (let row = 0; row < 24; row++) {
    for (let col = 0; col < 24; col++) {
      seed = 941 + (row * 24 + col) * 1009;
      const x = col * 32,
        y = row * 32;
      if (col < 8) {
        const tile = row * 8 + col;
        const locked = tile >= s.lots * 64;
        rect(x, y, 32, 32, locked ? "#385849" : theme.grass[random(2)]);
        if (locked) {
          if ((col + row) % 3 === 0)
            pine(rect, x + 9, y + 6, "#467250", "#31483f");
          continue;
        }
        rect(x, y, 32, 1, theme.border);
        rect(x, y, 1, 32, theme.border);
        if (occupied.has(tile) || tile === economy.exit) continue;
        for (let i = 0; i < 5; i++) {
          const u = x + 2 + random(26),
            v = y + 2 + random(26);
          rect(u, v, 3 + random(3), 2, theme.grass[1 - ((row + col) % 2)]);
        }
        for (let i = 0; i < 4; i++) {
          const u = x + 3 + random(24),
            v = y + 5 + random(23);
          rect(u, v, 3, 1, theme.tuft);
          rect(u + 1, v - 2, 1, 2, theme.tuft);
        }
        if ((col * 3 + row * 5) % 4 === 1) {
          const u = x + 7,
            v = y + 21;
          rect(u, v, 1, 4, theme.shadow);
          rect(u - 2, v, 5, 1, theme.accent);
          rect(u, v - 2, 1, 5, theme.accent);
        }
        if (age && (col * 5 + row * 3) % 13 === 2)
          landmark(rect, x + 21, y + 8, age, theme);
        continue;
      }

      const lane = row >= 3 && row <= 5;
      rect(
        x,
        y,
        32,
        32,
        (lane ? ["#c4a077", "#c8a47a"] : ["#9b8174", "#a08576"])[random(2)],
      );
      for (let i = 0; i < (lane ? 4 : 7); i++) {
        const u = x + random(28),
          v = y + random(29);
        rect(u, v, 2 + random(3), 1, lane ? "#b48e68" : "#8f756a");
        if (i % 3 === 0) rect(u, v - 1, 2, 1, lane ? "#d9b98c" : "#b09582");
      }
      if ((row === 2 || row === 6) && (col + row) % 5 !== 1) {
        const ox = x + 3 + random(8),
          oy = y + 7 + random(10);
        rect(ox - 2, oy + 8, 20, 5, "#86695f");
        rect(ox, oy, 16, 10, "#615562");
        rect(ox + 2, oy, 12, 6, "#99848a");
        rect(ox + 3, oy - 1, 7, 2, "#b39c8f");
      }
    }
  }
  const boundary = s.lots * 256;
  if (boundary < 768) {
    rect(0, boundary - 1, 256, 3, theme.shadow);
    for (let x = 4; x < 256; x += 16) {
      rect(x, boundary - 3, 2, 5, "#796449");
      rect(x + 2, boundary, 10, 1, "#997e54");
    }
  }
}

function landmark(
  rect: Paint,
  x: number,
  y: number,
  age: number,
  theme: Theme,
) {
  rect(x - 2, y + 7, 9, 2, theme.shadow);
  if (age === 1) {
    rect(x + 1, y, 2, 8, theme.shadow);
    rect(x + 3, y, 5, 3, theme.accent);
  } else if (age === 2) {
    rect(x + 2, y, 2, 7, theme.accent);
    rect(x, y + 2, 6, 4, theme.trim);
    rect(x + 2, y + 1, 2, 3, theme.accent);
  } else {
    rect(x, y + 2, 6, 5, theme.curb);
    rect(x + 1, y, 4, 2, theme.trim);
    rect(x + 1, y + 3, 4, 1, theme.accent);
    if (age === 4) rect(x + 2, y + 5, 2, 2, theme.accent);
  }
}

function pine(
  rect: Paint,
  x: number,
  y: number,
  green: string,
  shadow: string,
) {
  rect(x + 5, y + 12, 3, 6, "#625047");
  rect(x + 4, y, 5, 5, green);
  rect(x + 2, y + 4, 9, 5, green);
  rect(x, y + 8, 13, 5, shadow);
  rect(x + 2, y + 8, 9, 3, green);
  rect(x + 3, y + 3, 3, 5, "#62865b");
}
