import { initial, command, tick } from "../../src/core/game";
import {
  frontierCost,
  frontierFactor,
  maxAllyHP,
} from "../../src/core/frontier";
import { newAlly } from "../../src/core/allies";
import { gate, maxWave } from "../../src/content/rules";
import { writeFileSync } from "node:fs";

const s = initial();
Object.assign(s, { best: 550, advanced: true, frontierLevel: 53 });
Object.assign(s.lab, { scientist: true, era: 3, points: 5 });
s.money = String(frontierCost(s));
const rows = ["level,gold,points,maxSlimeHP,strength,hitOnMaxHP"];
function sample() {
  const f = structuredClone(s);
  f.units.push(newAlly(f, "slime", gate.x, gate.y));
  const error = command(f, { type: "wave", wave: 551 });
  if (error) throw Error(error);
  const enemy = f.enemies[0];
  enemy.x = gate.x;
  enemy.hp = maxWave;
  tick(f);
  rows.push(
    [
      s.frontierLevel,
      s.money,
      s.lab.points,
      maxAllyHP(s, "slime"),
      frontierFactor(s.frontierLevel),
      maxWave - enemy.hp,
    ].join(","),
  );
}
sample();
const error = command(s, { type: "frontierStudy" });
if (error) throw Error(error);
sample();
writeFileSync("limit.csv", rows.join("\n") + "\n");
