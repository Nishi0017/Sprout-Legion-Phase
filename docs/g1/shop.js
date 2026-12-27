import { writeFileSync } from "node:fs";
import { initial, command, tick } from "../../src/core/game";
import { newAlly } from "../../src/core/allies";
import { gate } from "../../src/content/rules";

function must(s, a) {
  const err = command(s, a);
  if (err) throw Error(err);
}
const rows = [
  "farmers,item,medals,netG,kills,produced,pointsAt120s,capSeconds,defeats,bountyG,movePct,miningG",
];
for (const farmers of [1, 2, 3])
  for (const item of farmers === 1
    ? ["none", "fortune", "courage", "harvest", "wisdom"]
    : ["none", "harvest"]) {
    const s = initial();
    Object.assign(s, { money: "100000", best: 3, advanced: true });
    s.lab.scientist = true;
    s.shop.medals = 3;
    must(s, { type: "build", kind: "house", tile: 33 });
    for (let j = 0; j < farmers; j++) must(s, { type: "hire", job: "farmer" });
    must(s, { type: "build", kind: "mine", tile: 18 });
    for (let i = 0; i < 8; i++)
      s.units.push(newAlly(s, "slime", gate.x, gate.y));
    must(s, { type: "sortieMode", mode: "repeat" });
    must(s, { type: "wave", wave: 3 });
    if (item !== "none") {
      must(s, { type: "buyPotion", id: item });
      must(s, { type: "usePotion", id: item, now: 0 });
    }
    let moving = 0,
      cap = 0,
      points,
      losses = 0;
    const money = BigInt(s.money);
    for (let i = 0; i < 6000; i++) {
      const active = s.result === "fight";
      tick(s, false, undefined, undefined, i * 100);
      moving += s.workers.filter((w) => w.progress || w.route.length).length;
      if (s.lab.points === 100 && !cap) cap = s.clock / 10;
      if (s.clock === 1200) points = s.lab.points;
      if (active && s.result === "lost") losses++;
    }
    rows.push(
      [
        farmers,
        item,
        3 - s.shop.medals,
        BigInt(s.money) - money,
        s.stats.kills.slime,
        s.stats.produced.slime,
        points,
        cap,
        losses,
        s.stats.income.bounty,
        (moving / 60 / farmers).toFixed(2),
        s.stats.income.mining,
      ].join(","),
    );
  }
writeFileSync("shop.csv", rows.join("\n") + "\n");
