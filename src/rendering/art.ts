import { isFactory } from "../content/factories";
import { landscapeAge, landscapeTheme, terrain, type Theme } from "./landscape";
import { buildings, economy, type Building } from "../content/rules";
const palette: Record<string, string> = {
  k: "#292342",
  w: "#fff4dc",
  d: "#e1bbba",
  r: "#fa8378",
  g: "#489544",
  l: "#b2e95e",
  p: "#8854b5",
  v: "#d283f6",
  b: "#573d86",
  y: "#ffd960",
  c: "#51cbed",
};
const leaves = [
  "..kkk...kkk..",
  ".kllgk.klllk.",
  ".kgllgkglggk.",
  "..kkggggkkk..",
  "....kkgk.....",
];
const enemy = [
  ".....kkkk....",
  "....kvvvpk...",
  "...kvwvvvpk..",
  "..kvvvvvvppk.",
  ".kvkkvvvkkpk.",
  ".kpwykvkywpk.",
  "kppkkpppkkppk",
  "kpppppkpppppk",
  "kbbpppppppbbk",
  ".kkkkkkkkkkk.",
];
const sprout = [
  ...leaves,
  "...kkkkkkk...",
  "..klllllllk..",
  ".klwwllllllk.",
  ".kllklllkllk.",
  "klllklllklllk",
  "klrrlllllrrlk",
  "kgglllllllggk",
  ".kgggggggggk.",
  "..kkkkkkkkk..",
];
const mash = [
  "....kkkkk....",
  "..kkrrrrrkk..",
  ".krwwrrwwrrk.",
  ".krwwrrrrwrk.",
  "krrrrwwrrrrrk",
  "kwwrrrrrrwwrk",
  "kbbbbbbbbbbbk",
  ".kkwwwwwwwkk.",
  "..kwkwwwkwk..",
  "..kwkwwwkwk..",
  "..kdwwwwwdk..",
  "..kdddddddk..",
  ".kkk.....kkk.",
];
const thorn = [
  ".k....k....k.",
  ".kg..klk..gk.",
  ".klgklglkglk.",
  "..klllllllk..",
  ".kgkkgggkkgk.",
  ".kgyygggyygk.",
  "..kgggggggk..",
  "...kkgggkk...",
  ".kgkkgdgkkgk.",
  "kllkgdddgkllk",
  ".kkkgdddgkkk.",
  "...kgggggk...",
  "..kkk...kkk..",
];
function worker(color: string) {
  return [
    "....kkkkk....",
    "...kaaaaak...",
    "..kaawaaaak..",
    ".kaaaaaaaaak.",
    "...kdddddk...",
    "...kwkwkwk...",
    "...kdwwwdk...",
    "....kkkkk....",
    "...kaawaak...",
    "..kdkaaaakd..",
    "...kbbbbbk...",
    "...kkk.kkk...",
  ].map((row) => row.replaceAll("a", color));
}
export const pixel = (n: number) => n * 32 + 16;
import type { State } from "../core/game";
import { point } from "../core/estate";
function paintBuilding(
  ctx: CanvasRenderingContext2D,
  kind: Building,
  x: number,
  y: number,
  theme: Theme,
  level = 1,
  exits: boolean[] = [],
) {
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  if (kind === "bed") {
    const edging = level > 1 ? theme.trim : "#9e7352";
    rect(x + 1, y + 1, 30, 30, "#4c4139");
    rect(x + 2, y + 2, 28, 28, edging);
    rect(x + 4, y + 4, 24, 24, "#815336");
    for (let j = 0; j < 3; j++) {
      rect(x + 6, y + 6 + 7 * j, 20, 4, "#b78155");
      rect(x + 6, y + 9 + 7 * j, 20, 1, "#634634");
      rect(x + 9 + j * 3, y + 6 + 7 * j, 4, 1, "#ce9763");
    }
    if (level === 3) {
      for (const off of [2, 27])
        for (const side of [2, 27]) rect(x + off, y + side, 3, 3, "#ebcf9d");
    }
  } else if (kind === "road") {
    const paving = (inset: number, color: string) => {
      const top = exits[0] ? 0 : inset;
      const right = exits[1] ? 32 : 32 - inset;
      const bottom = exits[2] ? 32 : 32 - inset;
      const left = exits[3] ? 0 : inset;
      const width = 32 - inset * 2;
      rect(x + left, y + inset, right - left, width, color);
      rect(x + inset, y + top, width, bottom - top, color);
    };
    paving(5, theme.curb);
    paving(6, theme.road);
    for (let j = 0; j < 3; j++)
      rect(x + 9 + j * 5, y + 9 + (j % 2) * 11, 3, 1, theme.trim);
    if (level > 1) {
      for (let j = 0; j < 3; j++) {
        rect(x + 7, y + 9 + j * 7, 18, 1, theme.curb);
        rect(x + 12 + (j % 2) * 6, y + 6 + j * 7, 1, 3, theme.curb);
      }
    }
    if (level === 3) rect(x + 14, y + 14, 3, 3, theme.trim);
  }
  if (isFactory(kind)) {
    const color = {
      altar: "#c3a0e4",
      workshop: "#bf7245",
      culture: "#68c5ac",
      processor: "#829cb4",
    }[kind];
    rect(x + 3, y + 10, 26, 19, "#3b3344");
    rect(x + 5, y + 9, 22, 17, color);
    rect(x + 4, y + 10, 24, 3, theme.trim);
    rect(x + 12, y + 17, 8, 10, "#3b3344");
    for (let i = 0; i < level; i++)
      rect(x + 7 + i * 7, y + 14, 3, 2, "#ffe4a0");
  }
  if (kind === "mine") {
    rect(x + 2, y + 3, 28, 27, "#493f48");
    rect(x + 5, y + 5, 22, 24, "#77717b");
    rect(x + 9, y + 10, 14, 20, "#261e2a");
    rect(x + 7, y + 8, 18, 4, "#be865b");
    rect(x + 7, y + 10, 3, 17, "#976348");
    rect(x + 22, y + 10, 3, 17, "#976348");
    rect(x + 10, y + 26, 12, 2, "#9d9198");
    rect(x + 13, y + 21, 6, 2, "#9d9198");
    for (let i = 0; i < level; i++) rect(x + 5 + 5 * i, y + 5, 3, 2, "#ffcf69");
  }
  if (kind === "ranch" || kind === "pond" || kind === "pier") {
    rect(x + 1, y + 1, 30, 30, theme.shadow);
    if (level > 1) rect(x + 2, y + 2, 28, 28, theme.trim);
    rect(x + 3, y + 3, 26, 26, kind === "ranch" ? "#9dc85b" : "#48aad5");
    if (kind === "ranch") {
      for (let j = 0; j < 3; j++) {
        rect(x + 4, y + 6 + j * 9, 24, 3, "#ab5b36");
        rect(x + 6 + j * 9, y + 4, 3, 24, "#ffce76");
      }
    } else {
      for (let j = 0; j < 3; j++)
        rect(x + 5 + j * 5, y + 5 + j * 8, 10, 2, "#9beffd");
      if (kind === "pier")
        for (let j = 0; j < 4; j++)
          rect(x + 2 + j * 5, y + 14, 4, 10, "#975437");
    }
  }
  if ((kind === "pond" || kind === "pier") && level > 1) {
    rect(x + 3, y + 23, 26, 4, theme.trim);
    if (level === 3)
      for (const offset of [5, 25]) rect(x + offset, y + 4, 3, 22, theme.trim);
  }
  if (kind === "ranch" && level > 1) {
    rect(x + 6, y + 16, 11, 10, "#694736");
    rect(x + 5, y + 14, 13, 5, theme.house);
    if (level === 3) rect(x + 20, y + 16, 6, 9, theme.trim);
  }
  if (kind === "house" || kind === "store") {
    const store = kind === "store";
    rect(x + 2, y + 9, 28, 22, "#55454b");
    if (level > 1) rect(x + 23, y + 2, 5, 10, theme.trim);
    rect(x + 4, y + 10, 24, 18, "#ffdf9c");
    for (let k = 0; k < 5; k++) {
      rect(x + 8 - k * 2, y + k * 2 + 1, 16 + k * 4, 4, "#52374c");
      rect(
        x + 9 - k * 2,
        y + k * 2,
        14 + k * 4,
        3,
        store ? theme.store : theme.house,
      );
    }
    rect(x + 3, y + 12, 26, 2, theme.trim);
    if (level === 3) {
      rect(x + 12, y + 5, 8, 8, theme.shadow);
      rect(x + 14, y + 7, 4, 4, theme.accent);
    }
    rect(x + (store ? 6 : 12), y + 16, store ? 20 : 8, 14, "#694135");
    if (store) {
      for (let k = 0; k < 3; k++) rect(x + 8, y + 17 + 4 * k, 16, 2, "#c18751");
    } else {
      for (const left of [5, 22]) rect(x + left, y + 16, 5, 6, "#73c8de");
    }
  }
}

export const buildingTexture = (kind: Building, age: number) =>
  `build-${kind}-${age}`;

export function artwork(scene: Phaser.Scene, s: State) {
  const texture = scene.textures.exists("ground")
    ? (scene.textures.get("ground") as Phaser.Textures.CanvasTexture)
    : scene.textures.createCanvas("ground", 768, 768)!;
  const ctx = texture.context;
  function rect(x: number, y: number, w: number, h: number, c: string) {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  }
  const age = landscapeAge(s);
  const theme = landscapeTheme(age);
  terrain(rect, s, theme);
  rect(256, 118, 34, 24, theme.curb);
  rect(256, 121, 34, 18, theme.road);
  for (const y of [111, 178]) {
    rect(259, y - 14, 26, 30, "#514157");
    rect(261, y - 12, 22, 24, "#91869a");
    for (let j = 0; j < 3; j++) rect(259 + j * 10, y - 17, 6, 9, "#dbd1b9");
    rect(269, y - 4, 6, 10, "#40324b");
    rect(270, y - 42, 3, 28, "#61463d");
    rect(273, y - 42, 19, 13, theme.house);
    rect(278, y - 39, 6, 6, theme.accent);
  }

  const roads = new Set(
    s.sites.filter((site) => site.kind === "road").map((site) => site.tile),
  );
  for (const { tile, kind, level } of s.sites) {
    const [x, y] = point(tile);
    const exits =
      kind === "road"
        ? [
            roads.has(tile - 8),
            x < 7 && (roads.has(tile + 1) || tile + 1 === economy.exit),
            roads.has(tile + 8),
            x > 0 && roads.has(tile - 1),
          ]
        : [];
    paintBuilding(ctx, kind, x * 32, y * 32, theme, level, exits);
  }
  const [gateX, gateY] = point(economy.exit);
  paintBuilding(ctx, "road", gateX * 32, gateY * 32, theme, 1, [
    false,
    true,
    false,
    true,
  ]);
  texture.refresh();
  for (const kind of Object.keys(buildings) as Building[]) {
    const key = buildingTexture(kind, age);
    if (scene.textures.exists(key)) continue;
    const preview = scene.textures.createCanvas(key, 32, 32)!;
    paintBuilding(preview.context, kind, 0, 0, theme);
    preview.refresh();
  }
  if (scene.textures.exists("sprig")) return;
  for (const [key, rows] of Object.entries({
    ranch: worker("g"),
    pond: worker("v"),
    pier: worker("w"),
    altar: worker("v"),
    workshop: worker("r"),
    culture: worker("c"),
    processor: worker("w"),
    boar: [
      "..kk...kk....",
      "..kbkkkbk....",
      ".kbbbbbbbk...",
      "kbbppppbbkk..",
      "kbppppbkwkdk.",
      "kbbbbbbkkrrrk",
      "kwbbbbwwkrrrk",
      ".kkkkkkkkkkk.",
      "..kk...kk....",
    ],
    turtle: [
      "...kkkkk.....",
      "..kggllgk....",
      ".kglgllggkkk.",
      "kgggggggkccck",
      "klllllllkckck",
      ".kccccccccck.",
      "..kkk..kkk...",
    ],
    fin: [
      ".....kk......",
      "k..kkcckk....",
      "kckcwwccckk..",
      ".kcccwcckwck.",
      "kckcccccckk..",
      "k..kkcckk....",
      ".....kk......",
    ],
    fairy: [
      "..k...k...k..",
      ".kwk.kgk.kwk.",
      ".kwwkgggkwwk.",
      "..kkwkwkwkk..",
      "...kgggggk...",
      "..kgggygggk..",
      "...kkkkkkk...",
    ],
    forge: [
      "...kkkkkkk...",
      "..krrryrrrk..",
      "..kykkykkyk..",
      "kkkrrrrrrrkkk",
      "krkkyyrrykkrk",
      "kkkrrryrrrkkk",
      "...kkk.kkk...",
    ],
    mist: [
      "....kkkkk....",
      "..kkwwccckk..",
      ".kccwcccccck.",
      "kccckccckccck",
      ".kkkkkkkkkkk.",
      "..kc.kc..kc..",
      "..ck..ck.ck..",
    ],
    queen: [
      "..kykkykkyk..",
      "..kyyyyyyyk..",
      "kwkwwwwwwwkwk",
      "kwwkwkykwkwwk",
      ".kkkyyyyykkk.",
      "..kyywwwyyk..",
      ".kkkkkkkkkkk.",
    ],
    koi: [
      ".....kyk.....",
      "k..kkrrrkk...",
      "krkrwwrrykk..",
      ".kyyrryykwrk.",
      "krkrrrrrrkk..",
      "k..kkrrkk....",
      ".....kyk.....",
    ],
    sprig: enemy,
    shell: [
      "...kkkkkkk...",
      "..kddbbddbk..",
      ".kddkkkdbbbk.",
      "kbbkdddkbbbbk",
      "kbbbdwwkdbbbk",
      "kbkbbkkbbkbkk",
      ".kwkkkkkkkwk.",
      "..kk.....kk..",
    ],
    fang: [
      "..kk.....kk..",
      ".krbk...kbrk.",
      ".krrrkkkrrrk.",
      "krrkwrrrwkrrk",
      ".krwkkkkkwrk.",
      ".kkrbrwbrbkk.",
      "...kkk.kkk...",
    ],
    wisp: [
      ".......k.....",
      "......kyk....",
      "....kkyyrk...",
      "...kyywyyrk..",
      "..krywywryk..",
      "...kryyrrk...",
      "....krrkk....",
      ".....kk......",
      ".......k.....",
    ],
    spore: [
      ".....kkk.....",
      "...kkpppkk...",
      "..kppwwpppk..",
      ".kppwpvppppk.",
      ".kppppppwppk.",
      "..kkkkkkkkk..",
      "...kwwkwk....",
      "...kwwwwk....",
      "....kkkk.....",
    ],
    maul: [
      "....kkkkk....",
      "...kbbdbbk...",
      "..kdbrrrbdk..",
      ".kkbryyrbkk.",
      "kdbkkrrkkbdk",
      "kddkbbbbkddk",
      "kkkkkkkkkkkk",
      "..kk....kk..",
    ],
    warden: [
      "..kk.....kk..",
      ".kbbk...kbbk.",
      ".kbppkkkppbk.",
      "kbbbpppppbbbk",
      "kbkwwbkbwwkbk",
      "kbbkkpppkkbbk",
      "kkbpvvwvpbkkk",
      ".kbbpppppbbk.",
      "..kkk...kkk..",
    ],
    slime: sprout,
    leaves,
    mash,
    thorn,
    collector: worker("g"),
    plant: worker("y"),
    water: worker("c"),
    harvest: worker("r"),
  })) {
    const tex = scene.textures.createCanvas(key, 26, rows.length * 2)!;
    rows.forEach((row, j) =>
      [...row].forEach((p, i) => {
        if (p !== ".") {
          tex.context.fillStyle = palette[p];
          tex.context.fillRect(i * 2, j * 2, 2, 2);
        }
      }),
    );
    tex.refresh();
  }
}
