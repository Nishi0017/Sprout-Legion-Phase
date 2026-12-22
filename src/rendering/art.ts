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
import { plots, roads } from "../content/rules";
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
export function artwork(scene: Phaser.Scene) {
  const texture = scene.textures.createCanvas("ground", 768, 384)!;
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
  for (let j = 0; j < 12; j++)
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
  function tree(x: number, y: number) {
    rect(x - 14, y + 10, 30, 7, "#649d54");
    rect(x - 4, y - 3, 9, 17, "#774636");
    for (const [dy, w, c] of [
      [-18, 14, "#255849"],
      [-25, 9, "#255849"],
      [-18, 12, "#32765a"],
      [-24, 7, "#448f51"],
      [-16, 10, "#57a755"],
      [-23, 6, "#77c451"],
      [-20, 4, "#9ad85a"],
    ] as const)
      rect(x - w, y + dy, w * 2, w + 10, c);
  }
  for (let y = 0; y < 400; y += 28) {
    tree(9, y);
    tree(242, y < 95 || y > 195 ? y : 400);
  }
  for (let x = 12; x < 256; x += 25) {
    tree(x, 20);
    tree(x, 245);
  }
  for (let x = 290; x < 760; x += 28)
    for (const y of [12 + random(38), 220 + random(20)]) {
      rect(x - 4, y, 21, 9, "#ad7855");
      rect(x, y - 7, 14, 13, "#835659");
      rect(x, y - 7, 12, 8, "#af7770");
      rect(x + 2, y - 9, 9, 4, "#e29b78");
    }
  for (const [x, y] of [
    [88, 89],
    [88, 168],
  ]) {
    rect(x, y, 81, 5, "#854636");
    rect(x, y, 81, 2, "#ffc373");
    for (let k = 0; k <= 80; k += 16) {
      rect(x + k, y - 5, 5, 13, "#934f38");
      rect(x + k, y - 6, 4, 10, "#ffd584");
    }
  }
  for (const [x, y] of plots) {
    const u = x * 32,
      v = y * 32;
    rect(u, v, 32, 32, "#fff19b");
    rect(u + 1, v + 1, 30, 30, "#753f35");
    rect(u + 3, v + 3, 26, 24, "#bb7046");
    for (let j = 0; j < 3; j++) {
      rect(u + 6, v + 6 + 7 * j, 20, 4, "#e69b5d");
      rect(u + 6, v + 9 + 7 * j, 20, 2, "#935336");
    }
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

  for (const n of roads) {
    const x = (n % 8) * 32,
      y = Math.floor(n / 8) * 32;
    rect(x, y, 32, 32, "#e8bd7d");
    for (let j = 0; j < 3; j++)
      rect(x + 3 + j * 9, y + 6 + (j % 2) * 16, 6, 3, "#cf9959");
  }
  // Farmhouse with its entrance facing the path.
  rect(29, 122, 39, 37, "#673c3a");
  rect(32, 124, 33, 31, "#ffdd9b");
  for (let j = 0; j < 6; j++) {
    rect(39 - j * 3, 104 + j * 4, 19 + j * 6, 6, "#823e43");
    rect(41 - j * 3, 104 + j * 4, 15 + j * 6, 3, "#ef7351");
  }
  rect(43, 139, 11, 19, "#623943");
  rect(50, 148, 2, 3, "#ffdf68");
  for (const x of [33, 56]) {
    rect(x, 134, 8, 9, "#774c48");
    rect(x + 1, 135, 5, 6, "#95ecf2");
  }
  texture.refresh();
  for (const [key, rows] of Object.entries({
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
