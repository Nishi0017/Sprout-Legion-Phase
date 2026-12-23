import { buildings, type Building } from "../content/rules";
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
  level = 1,
) {
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  if (kind === "bed") {
    rect(x, y, 32, 32, "#fff19b");
    rect(x + 1, y + 1, 30, 30, "#753f35");
    rect(x + 3, y + 3, 26, 24, "#bb7046");
    for (let j = 0; j < 3; j++) {
      rect(x + 6, y + 6 + 7 * j, 20, 4, "#e69b5d");
      rect(x + 6, y + 9 + 7 * j, 20, 2, "#935336");
    }
  } else if (kind === "road") {
    rect(x, y, 32, 32, "#e8bd7d");
    for (let j = 0; j < 3; j++)
      rect(x + 3 + j * 9, y + 6 + (j % 2) * 16, 6, 3, "#cf9959");
  }
  if (kind === "ranch" || kind === "pond" || kind === "pier") {
    rect(x + 1, y + 1, 30, 30, "#514157");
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
  if (kind === "house" || kind === "store") {
    const store = kind === "store";
    rect(x + 2, y + 9, 28, 22, "#65404a");
    rect(x + 4, y + 10, 24, 18, "#ffdf9c");
    for (let k = 0; k < 5; k++) {
      rect(x + 8 - k * 2, y + k * 2 + 1, 16 + k * 4, 4, "#52374c");
      rect(
        x + 9 - k * 2,
        y + k * 2,
        14 + k * 4,
        3,
        store ? "#4d92b8" : "#e36545",
      );
    }
    rect(x + (store ? 6 : 12), y + 16, store ? 20 : 8, 14, "#694135");
    if (store) {
      for (let k = 0; k < 3; k++) rect(x + 8, y + 17 + 4 * k, 16, 2, "#c18751");
    } else {
      for (const left of [5, 22]) rect(x + left, y + 16, 5, 6, "#73c8de");
    }
  }
  for (let i = 1; i < level; i++) rect(x + i * 5, y + 2, 4, 4, "#fff278");
}

export const buildingTexture = (kind: Building) => "build-" + kind;

export function artwork(scene: Phaser.Scene, s: State) {
  const texture = scene.textures.exists("ground")
    ? (scene.textures.get("ground") as Phaser.Textures.CanvasTexture)
    : scene.textures.createCanvas("ground", 768, 768)!;
  const ctx = texture.context;
  function rect(x: number, y: number, w: number, h: number, c: string) {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  }
  let seed = 72;
  function random(n: number) {
    seed = (seed * 16807) % 2147483647;
    return Math.floor((seed / 2147483647) * n);
  }
  for (let j = 0; j < 24; j++)
    for (let i = 0; i < 24; i++) {
      const x = i * 32,
        y = j * 32;
      const field = i < 8;
      const path = (j === 4 && i >= 5) || (i === 8 && j < 8);
      rect(
        x,
        y,
        32,
        32,
        path
          ? "#edbc78"
          : field
            ? ["#91c668", "#99ce69"][random(2)]
            : ["#d5aa66", "#dcb26a"][random(2)],
      );
      for (let a = 0; a < 11; a++) {
        const u = x + random(30),
          v = y + random(30);
        rect(
          u,
          v,
          3,
          2,
          field
            ? random(2)
              ? "#acd873"
              : "#79b85c"
            : random(2)
              ? "#f0c780"
              : "#cc995e",
        );
        if (field && !random(6)) {
          rect(u, v, 2, 3, "#528e53");
          rect(u - 1, v - 1, 4, 2, random(2) ? "#fff3b3" : "#ff926e");
        }
      }
    }
  rect(0, s.lots * 256, 256, 768 - s.lots * 256, "#346451");
  for (let i = 0; i < s.lots * 64; i++) {
    const x = (i % 8) * 32,
      y = Math.floor(i / 8) * 32;
    rect(x, y, 32, 1, "#779f53");
    rect(x, y, 1, 32, "#779f53");
  }
  for (let x = 290; x < 760; x += 28)
    for (const y of [12 + random(38), 220 + random(20)]) {
      rect(x - 4, y, 21, 9, "#ad7855");
      rect(x, y - 7, 14, 13, "#835659");
      rect(x, y - 7, 12, 8, "#af7770");
      rect(x + 2, y - 9, 9, 4, "#e29b78");
    }
  for (const y of [111, 178]) {
    rect(259, y - 14, 26, 30, "#514157");
    rect(261, y - 12, 22, 24, "#91869a");
    for (let j = 0; j < 3; j++) rect(259 + j * 10, y - 17, 6, 9, "#dbd1b9");
    rect(269, y - 4, 6, 10, "#40324b");
    rect(270, y - 42, 3, 28, "#61463d");
    rect(273, y - 42, 19, 13, "#be3949");
    rect(278, y - 39, 6, 6, "#ffe795");
  }

  for (const { tile, kind, level } of s.sites) {
    const [x, y] = point(tile);
    paintBuilding(ctx, kind, x * 32, y * 32, level);
  }
  texture.refresh();
  if (scene.textures.exists("enemy")) return;
  for (const kind of Object.keys(buildings) as Building[]) {
    const preview = scene.textures.createCanvas(buildingTexture(kind), 32, 32)!;
    paintBuilding(preview.context, kind, 0, 0);
    preview.refresh();
  }
  for (const [key, rows] of Object.entries({
    ranch: worker("g"),
    pond: worker("v"),
    pier: worker("w"),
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
    enemy,
    slime: sprout,
    leaves,
    mash,
    thorn,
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
