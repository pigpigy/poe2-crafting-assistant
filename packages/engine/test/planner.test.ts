import { describe, expect, it } from "vitest";
import {
  CHILL_IMMUNE_BOOTS_PRESET_GOAL,
  CRAFTING_PRESET_GOALS,
  PHYS_GREATSWORD_PRESET_GOAL,
  PLUS4_AMULET_PRESET_GOAL,
  SAMPLE_DATABASE,
  SAMPLE_PRICE_TABLE,
  SPIRIT_CLOAK_PRESET_GOAL,
  applyAction,
  buildAvailablePool,
  buildCraftingPlan,
  createInitialItem,
  getSideLimits,
  mulberry32,
  runMonteCarloBudget,
  simulateGoalRun,
} from "../src/index.js";

describe("1.0.1 精魂衣机制与规划复刻引擎", () => {
  it("瑟尔的凯旋能动态将稀有胸甲后缀上限扩容至 4 条", () => {
    const item = createInitialItem("conjurer_cloak", { sockets: 3, exceptional: true, rarity: "rare" }, SAMPLE_DATABASE);
    expect(getSideLimits(item, SAMPLE_DATABASE).suffix).toBe(3);

    const out = applyAction(
      item,
      { type: "socket_rune", runeId: "rune_serle_triumph" },
      {},
      mulberry32(1),
      SAMPLE_DATABASE,
      SAMPLE_PRICE_TABLE,
    );
    expect(getSideLimits(out.item, SAMPLE_DATABASE).suffix).toBe(4);
  });

  it("梅德维德的照料能解锁灵魂%精魂词池，未插时不可出现", () => {
    const item = createInitialItem("conjurer_cloak", { sockets: 3, exceptional: true, rarity: "rare" }, SAMPLE_DATABASE);
    const poolBefore = buildAvailablePool(item, SAMPLE_DATABASE, { sides: ["prefix"] });
    expect(poolBefore.candidates.some((c) => c.group.id === "soul_prefix_pct_spirit")).toBe(false);

    const afterRune = applyAction(
      item,
      { type: "socket_rune", runeId: "rune_medved_tending" },
      {},
      mulberry32(2),
      SAMPLE_DATABASE,
      SAMPLE_PRICE_TABLE,
    ).item;
    const poolAfter = buildAvailablePool(afterRune, SAMPLE_DATABASE, { sides: ["prefix"] });
    expect(poolAfter.candidates.some((c) => c.group.id === "soul_prefix_pct_spirit")).toBe(true);
  });

  it("祝福预兆 + 神圣石只重掷基底数值，不改动显式词缀", () => {
    const baseItem = createInitialItem("conjurer_cloak", { rarity: "rare", implicitValue: 22 }, SAMPLE_DATABASE);
    const withMod = applyAction(baseItem, { type: "exalt" }, {}, mulberry32(42), SAMPLE_DATABASE, SAMPLE_PRICE_TABLE).item;
    const beforeModValue = withMod.mods[0]!.value;

    const afterBlessed = applyAction(
      withMod,
      { type: "divine" },
      { blessed: true },
      mulberry32(99),
      SAMPLE_DATABASE,
      SAMPLE_PRICE_TABLE,
    );
    expect(afterBlessed.consumedOmens).toEqual(["blessed"]);
    expect(afterBlessed.item.mods[0]!.value).toBe(beforeModValue);
    expect(afterBlessed.item.implicitValue).toBeGreaterThanOrEqual(20);
    expect(afterBlessed.item.implicitValue).toBeLessThanOrEqual(30);
  });

  it("能生成精魂衣逐步制作计划并端到端复刻模拟与测算平均成本", () => {
    const start = createInitialItem("conjurer_cloak", { ilvl: 82, sockets: 3, exceptional: true }, SAMPLE_DATABASE);
    const plan = buildCraftingPlan(SPIRIT_CLOAK_PRESET_GOAL, start, SAMPLE_DATABASE, SAMPLE_PRICE_TABLE);
    expect(plan.steps.length).toBeGreaterThanOrEqual(6);
    expect(plan.estimatedTotalDivine).toBeGreaterThan(0);

    const single = simulateGoalRun(SPIRIT_CLOAK_PRESET_GOAL, start, 777, SAMPLE_DATABASE, SAMPLE_PRICE_TABLE);
    expect(single.totalCostDivine).toBeGreaterThan(0);
    expect(single.finalItem.rarity).toBe("rare");
    expect(single.finalItem.socketedRunes).toContain("rune_medved_tending");
    expect(single.finalItem.socketedRunes).toContain("rune_serle_triumph");

    const mc = runMonteCarloBudget(SPIRIT_CLOAK_PRESET_GOAL, start, 30, SAMPLE_DATABASE, SAMPLE_PRICE_TABLE);
    expect(mc.runs).toBe(30);
    expect(mc.averageCostDivine).toBeGreaterThan(0);
    expect(mc.minCostDivine).toBeLessThanOrEqual(mc.maxCostDivine);
  });

  it("支持全部 4 个 1.0 实战预设模板的逐步规划与 30 次蒙特卡洛成本测算", () => {
    expect(CRAFTING_PRESET_GOALS.length).toBe(4);
    for (const goal of [
      SPIRIT_CLOAK_PRESET_GOAL,
      CHILL_IMMUNE_BOOTS_PRESET_GOAL,
      PHYS_GREATSWORD_PRESET_GOAL,
      PLUS4_AMULET_PRESET_GOAL,
    ]) {
      const start = createInitialItem(goal.baseId, { ilvl: goal.ilvl, sockets: goal.targetSockets, exceptional: goal.exceptional }, SAMPLE_DATABASE);
      const plan = buildCraftingPlan(goal, start, SAMPLE_DATABASE, SAMPLE_PRICE_TABLE);
      expect(plan.steps.length).toBeGreaterThanOrEqual(3);
      const sim = simulateGoalRun(goal, start, 2026, SAMPLE_DATABASE, SAMPLE_PRICE_TABLE);
      expect(sim.finalItem.rarity).toBe("rare");
      const mc = runMonteCarloBudget(goal, start, 30, SAMPLE_DATABASE, SAMPLE_PRICE_TABLE);
      expect(mc.runs).toBe(30);
      expect(mc.averageCostDivine).toBeGreaterThan(0);
    }
  });
});
