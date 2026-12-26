import { processing, products, recipes, type Life } from "./life";

export const factories = {
  altar: { name: "祭壇", job: "召喚係", cost: 100, wage: 60, era: 1 },
  workshop: { name: "製造工房", job: "製造係", cost: 140, wage: 70, era: 2 },
  culture: { name: "培養施設", job: "培養係", cost: 160, wage: 75, era: 3 },
  processor: { name: "加工場", job: "加工係", cost: 100, wage: 60, era: 2 },
} as const;

export type FactoryKind = keyof typeof factories;
export const factoryKinds = Object.keys(factories) as FactoryKind[];
export const isFactory = (kind: string): kind is FactoryKind =>
  Object.hasOwn(factories, kind);

export const basicProcessing = {
  feed: {
    name: "餌",
    kind: "processor",
    era: 0,
    ticks: 10,
    inputs: { stock: 1 },
    quantity: 1,
  },
  gear: {
    name: "釣り具",
    kind: "processor",
    era: 0,
    ticks: 10,
    inputs: { stock: 1 },
    quantity: 1,
  },
} as const;
export const isBasicRecipe = (id: string): id is keyof typeof basicProcessing =>
  Object.hasOwn(basicProcessing, id);

export const factoryRecipes = {
  ...basicProcessing,
  ...(Object.fromEntries(
    products.map((id) => {
      const r = recipes[id];
      const kind: FactoryKind =
        id === "forge" ? "workshop" : id === "mist" ? "culture" : "altar";
      return [
        id,
        {
          kind,
          era: r.era,
          ticks: r.ticks,
          inputs: {
            stock: r.stock,
            parts: r.parts,
            fluid: r.fluid,
            slimeSoul: r.souls,
          },
        },
      ] as const;
    }),
  ) as Record<
    Life,
    {
      kind: FactoryKind;
      era: number;
      ticks: number;
      inputs: {
        stock: number;
        parts: number;
        fluid: number;
        slimeSoul: number;
      };
    }
  >),
  parts: {
    kind: "processor",
    era: processing.parts.era,
    ticks: 30,
    inputs: { stock: processing.parts.cost },
  },
  fluid: {
    kind: "processor",
    era: processing.fluid.era,
    ticks: 50,
    inputs: { stock: processing.fluid.cost },
  },
} satisfies Record<
  string,
  { kind: FactoryKind; era: number; ticks: number; inputs: object }
>;

export type FactoryRecipe = keyof typeof factoryRecipes;
export const factoryRecipeIds = Object.keys(factoryRecipes) as FactoryRecipe[];
export const factoryRecipesFor = (kind: FactoryKind, era: number) =>
  factoryRecipeIds.filter(
    (id) => factoryRecipes[id].kind === kind && factoryRecipes[id].era <= era,
  );
