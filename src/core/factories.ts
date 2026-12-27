import type { ProductionCost } from "./productionCost";
import {
  basicProcessing,
  factories,
  factoryRecipes,
  factoryRecipesFor,
  isBasicRecipe,
  isFactory,
  type FactoryKind,
  type FactoryRecipe,
} from "../content/factories";
import {
  allowedInputs,
  fulfil,
  invalidateAllocation,
  priorities,
  siteKey,
  type Priority,
} from "./allocation";
import {
  changeMaterial,
  materialCount,
  materialLimits,
  receiveMaterial,
  type Material,
} from "./materials";
import { newAlly } from "./allies";
import { point, type Structure } from "./estate";
import type { State } from "./game";
import { release } from "./workers";
import { recordProduction } from "./statistics";

export type Factory = {
  recipe: FactoryRecipe;
  paused: boolean;
  priority: Priority;
  requestUntil?: number;
  cycle?: { left: number; duration: number; cost: ProductionCost };
};
export type FactoryAction =
  | { type: "produceFactory"; tile: number }
  | { type: "factoryRecipe"; tile: number; recipe: FactoryRecipe }
  | { type: "factoryPriority"; tile: number; priority: Priority }
  | { type: "pauseFactory"; tile: number };

// Basic processing precedes the specialist and advanced recipes.
export const factoryBuildEra = (kind: FactoryKind) =>
  kind === "processor" ? 0 : factories[kind].era;
export const factoryUnlocked = (s: State, kind: FactoryKind) =>
  s.advanced && s.lab.era >= factoryBuildEra(kind);
export const factoryWorkerUnlocked = (s: State, kind: FactoryKind) =>
  s.advanced && s.lab.era >= factories[kind].era;
export const createFactory = (kind: FactoryKind, era: number): Factory => ({
  recipe: factoryRecipesFor(kind, era)[0],
  paused: false,
  priority: "normal",
});

export function factoryBlock(s: State, site: Structure) {
  const f = site.factory;
  if (!f || !isFactory(site.kind) || !factoryUnlocked(s, site.kind))
    return "施設が未解放です";
  if (f.paused) return "停止中";
  if (f.cycle) return f.cycle.left ? "生産中" : "完成品の保管枠待ち";
  if (
    isBasicRecipe(f.recipe) &&
    materialCount(s, f.recipe) + basicProcessing[f.recipe].quantity >
      materialLimits[f.recipe]
  )
    return "完成品の保管枠待ち";
  return allowedInputs(s, factoryRecipes[f.recipe].inputs, siteKey(site))
    ? ""
    : "素材・魂が不足、または配分待ちです";
}

export function startFactory(s: State, site: Structure, automatic = false) {
  const error = factoryBlock(s, site);
  const f = site.factory;
  if (!f) return error;
  if (error) {
    if (!automatic && !f.paused && !f.cycle) {
      f.requestUntil = s.clock + 300;
      invalidateAllocation(s);
    }
    return error;
  }
  const recipe = factoryRecipes[f.recipe];
  for (const [material, amount] of Object.entries(recipe.inputs)) {
    if (material === "slimeSoul") s.souls.slime -= amount;
    else changeMaterial(s, material as Material, -amount);
  }
  const duration = Math.ceil(recipe.ticks / site.level);
  f.cycle = { left: duration, duration, cost: { ...recipe.inputs } };
  delete f.requestUntil;
  fulfil(s, siteKey(site));
  return "";
}

export function factoryCommand(s: State, action: FactoryAction) {
  const index = s.sites.findIndex((b) => b.tile === action.tile);
  const site = s.sites[index];
  const f = site?.factory;
  if (!f || !isFactory(site.kind)) return "生産施設を選んでください";
  if (action.type === "produceFactory") {
    if (isBasicRecipe(f.recipe)) return "基礎加工は自動で稼働します";
    const error = startFactory(s, site);
    if (error) return error;
  } else if (action.type === "factoryRecipe") {
    if (f.cycle) return "生産と受け取りが終わってから変更してください";
    if (!factoryRecipesFor(site.kind, s.lab.era).includes(action.recipe))
      return "このレシピは未解放です";
    f.recipe = action.recipe;
    delete f.requestUntil;
    fulfil(s, siteKey(site));
  } else if (action.type === "factoryPriority") {
    if (!priorities.includes(action.priority))
      return "優先度を確認してください";
    f.priority = action.priority;
  } else {
    f.paused = !f.paused;
    delete f.requestUntil;
    fulfil(s, siteKey(site));
  }
  for (const w of s.workers)
    if (w.target === s.plots.length + index) release(w);
  return "";
}

export function startBasicFactories(s: State) {
  if (!s.advanced || s.stock === 0) return;
  for (const site of s.sites) {
    const f = site.factory;
    if (f && !f.paused && !f.cycle && isBasicRecipe(f.recipe))
      startFactory(s, site, true);
  }
}

export function advanceFactories(s: State, production: number) {
  if (!s.advanced) return;
  for (const site of s.sites) {
    const f = site.factory;
    if (!f?.cycle) continue;
    f.cycle.left = Math.max(0, f.cycle.left - production);
    if (f.cycle.left) continue;
    const id = f.recipe;
    if (isBasicRecipe(id) || id === "parts" || id === "fluid") {
      const quantity = isBasicRecipe(id) ? basicProcessing[id].quantity : 1;
      if (materialCount(s, id) + quantity > materialLimits[id]) continue;
      receiveMaterial(s, id, quantity);
    } else {
      const [x, y] = point(site.tile);
      s.units.push(newAlly(s, id, x, y, f.cycle.cost));
      recordProduction(s, id);
    }
    delete f.cycle;
  }
}
