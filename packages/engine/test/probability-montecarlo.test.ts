import { describe, expect, it } from "vitest";
import {
  appliedModSatisfiesTarget,
  applyAction,
  createItem,
  evaluateStepOdds,
  itemMeetsTarget,
  mulberry32,
  SAMPLE_DATABASE,
  SAMPLE_PRICE_TABLE,
  type ActiveOmens,
  type AppliedMod,
  type ItemState,
  type ModSource,
  type Rng,
  type TargetSpec,
} from "../src/index.js";

const db = SAMPLE_DATABASE;
const prices = SAMPLE_PRICE_TABLE;
const TRIALS = 20_000;
let serial = 0;

function fixedMod(
  groupId: string,
  tierNumber: number,
  options: { source?: ModSource; value?: number } = {},
): AppliedMod {
  const group =
    db.modGroups.find((entry) => entry.id === groupId) ??
    db.abyssalModGroups.find((entry) => entry.id === groupId);
  if (!group) {
    throw new Error(`测试构造失败：未知词组 ${groupId}`);
  }
  const tier = group.tiers.find((entry) => entry.tier === tierNumber);
  if (!tier) {
    throw new Error(`测试构造失败：${groupId} 不存在 T${tierNumber}`);
  }
  serial += 1;
  return {
    id: `mc-${serial}`,
    modGroupId: group.id,
    modGroup: group.modGroup,
    tierId: tier.id,
    tier: tier.tier,
    side: group.side,
    source: options.source ?? "natural",
    requiredLevel: tier.requiredLevel,
    weight: tier.weight,
    min: tier.min,
    max: tier.max,
    value: options.value ?? Math.round((tier.min + tier.max) / 2),
    labelCn: tier.labelCn,
    revealed: true,
  };
}

function makeRare(baseId: string, mods: AppliedMod[] = []): ItemState {
  return createItem(baseId, { rarity: "rare", ilvl: 82, mods }, db);
}

function monteCarlo(
  seed: number,
  simulate: (rng: Rng) => boolean,
): number {
  const rng = mulberry32(seed);
  let hits = 0;
  for (let trial = 0; trial < TRIALS; trial += 1) {
    if (simulate(rng)) {
      hits += 1;
    }
  }
  return hits / TRIALS;
}

function assertWithinMonteCarloTolerance(exact: number, observed: number): void {
  const sigma = Math.sqrt((exact * (1 - exact)) / TRIALS);
  const tolerance = Math.max(0.005, 4.5 * sigma);
  expect(Math.abs(exact - observed)).toBeLessThanOrEqual(tolerance);
}

describe("精确概率 vs 20,000 次蒙特卡洛对拍", () => {
  it("1. 普通崇高石命中指定词缀", () => {
    const item = makeRare("gemini_bow", [
      fixedMod("prefix_life", 4),
      fixedMod("suffix_fire_res", 4),
      fixedMod("suffix_attributes", 4),
    ]);
    const action = { type: "exalt" as const };
    const target: TargetSpec = {
      type: "has_mod",
      modGroupId: "bow_prefix_physical",
    };
    const report = evaluateStepOdds(item, action, {}, target, db, prices);

    expect(report.poolSummary.denominatorWeight).toBeGreaterThan(0);
    expect(report.hitProbability).toBeCloseTo(
      report.poolSummary.numeratorWeight / report.poolSummary.denominatorWeight,
      12,
    );
    const observed = monteCarlo(1001, (rng) => {
      const outcome = applyAction(item, action, {}, rng, db, prices);
      return itemMeetsTarget(outcome.item, target);
    });
    expect(report.hitProbability).toBeGreaterThan(0.02);
    expect(report.hitProbability).toBeLessThan(0.5);
    assertWithinMonteCarloTolerance(report.hitProbability, observed);
  });

  it("2. 完美崇高石（最低词缀等级 50）命中 T1 目标", () => {
    const item = makeRare("gemini_bow", [
      fixedMod("prefix_life", 4),
      fixedMod("suffix_fire_res", 4),
      fixedMod("suffix_cold_res", 4),
    ]);
    const action = { type: "perfect_exalt" as const };
    const target: TargetSpec = {
      type: "min_tier",
      modGroupId: "bow_suffix_attack_speed",
      minTier: 1,
    };
    const report = evaluateStepOdds(item, action, {}, target, db, prices);
    expect(
      report.poolSummary.excludedReasons.some((reason) => reason.includes("最低词缀等级 50")),
    ).toBe(true);
    expect(report.poolSummary.denominatorWeight).toBeGreaterThan(0);
    expect(report.hitProbability).toBeGreaterThan(0.01);

    const observed = monteCarlo(2002, (rng) => {
      const outcome = applyAction(item, action, {}, rng, db, prices);
      return itemMeetsTarget(outcome.item, target);
    });
    assertWithinMonteCarloTolerance(report.hitProbability, observed);
  });

  it("3. 右旋崇高预兆只抽后缀池", () => {
    const item = makeRare("gemini_bow", [
      fixedMod("prefix_life", 4),
      fixedMod("prefix_mana", 4),
      fixedMod("suffix_fire_res", 4),
    ]);
    const action = { type: "exalt" as const };
    const omens: ActiveOmens = { dextral_exaltation: true };
    const target: TargetSpec = {
      type: "has_mod",
      modGroupId: "suffix_cold_res",
    };
    const report = evaluateStepOdds(item, action, omens, target, db, prices);
    expect(report.stepCostDivine).toBeCloseTo(
      prices.prices.exalt! + prices.prices.dextral_exaltation!,
      12,
    );
    expect(report.hitProbability).toBeGreaterThan(0.05);
    expect(report.hitProbability).toBeLessThan(0.5);

    let allSuffix = true;
    const observed = monteCarlo(3003, (rng) => {
      const outcome = applyAction(item, action, omens, rng, db, prices);
      if (!outcome.addedMods.every((mod) => mod.side === "suffix")) {
        allSuffix = false;
      }
      return itemMeetsTarget(outcome.item, target);
    });
    expect(allSuffix).toBe(true);
    assertWithinMonteCarloTolerance(report.hitProbability, observed);
  });

  it("4. 混沌石 + 削减 + 左旋擦除叠加后命中生命前缀", () => {
    const fractured = fixedMod("wand_prefix_energy_shield", 5, { source: "fractured" });
    const lowMana = fixedMod("prefix_mana", 5);
    const spellDamage = fixedMod("wand_prefix_spell_damage", 3);
    const fireRes = fixedMod("suffix_fire_res", 5);
    const attributes = fixedMod("suffix_attributes", 5);
    const castSpeed = fixedMod("wand_suffix_cast_speed", 2);
    const item = makeRare("opal_wand", [
      fractured,
      lowMana,
      spellDamage,
      fireRes,
      attributes,
      castSpeed,
    ]);
    const action = { type: "chaos" as const };
    const omens: ActiveOmens = { whittling: true, sinistral_erasure: true };
    const target: TargetSpec = {
      type: "has_mod",
      modGroupId: "prefix_life",
    };
    const report = evaluateStepOdds(item, action, omens, target, db, prices);
    expect(report.stepCostDivine).toBeCloseTo(
      prices.prices.chaos! + prices.prices.whittling! + prices.prices.sinistral_erasure!,
      12,
    );
    expect(report.hitProbability).toBeGreaterThan(0.01);
    expect(report.hitProbability).toBeLessThan(0.5);

    let alwaysRemovedLowMana = true;
    let alwaysProtectedFracture = true;
    const observed = monteCarlo(4004, (rng) => {
      const outcome = applyAction(item, action, omens, rng, db, prices);
      if (outcome.removedMods.length !== 1 || outcome.removedMods[0]!.id !== lowMana.id) {
        alwaysRemovedLowMana = false;
      }
      if (outcome.item.mods.find((mod) => mod.id === fractured.id)?.source !== "fractured") {
        alwaysProtectedFracture = false;
      }
      return itemMeetsTarget(outcome.item, target);
    });
    expect(alwaysRemovedLowMana).toBe(true);
    expect(alwaysProtectedFracture).toBe(true);
    assertWithinMonteCarloTolerance(report.hitProbability, observed);
  });

  it("5. 破裂石在 4 条合法词缀中 1/4 锁定目标", () => {
    const targetGroup = "wand_prefix_spell_damage";
    const item = makeRare("opal_wand", [
      fixedMod(targetGroup, 2),
      fixedMod("prefix_mana", 4),
      fixedMod("wand_suffix_cast_speed", 2),
      fixedMod("suffix_fire_res", 4),
    ]);
    const action = { type: "fracture" as const };
    const target: TargetSpec = {
      type: "has_mod",
      modGroupId: targetGroup,
    };
    const report = evaluateStepOdds(item, action, {}, target, db, prices);
    expect(report.hitProbability).toBeCloseTo(0.25, 12);
    expect(report.poolSummary.numeratorWeight).toBe(1);
    expect(report.poolSummary.denominatorWeight).toBe(4);

    const observed = monteCarlo(5005, (rng) => {
      const outcome = applyAction(item, action, {}, rng, db, prices);
      const locked = outcome.item.mods.find((mod) => mod.modGroupId === targetGroup);
      return locked?.source === "fractured";
    });
    assertWithinMonteCarloTolerance(report.hitProbability, observed);
  });

  it("6. 深渊灵魂之井三选一至少命中 1 条目标", () => {
    const baseItem = makeRare("azure_amulet", [
      fixedMod("amulet_prefix_spell_damage", 2),
      fixedMod("suffix_fire_res", 3),
      fixedMod("suffix_attributes", 3),
    ]);
    const prepared = applyAction(
      baseItem,
      { type: "desecrate" },
      { sinistral_necromancy: true },
      mulberry32(6006),
      db,
      prices,
    ).item;
    const action = { type: "reveal_desecrate" as const, selectionIndex: 0 };
    const target: TargetSpec = {
      type: "has_mod",
      modGroupId: "abyss_prefix_spirit",
    };
    const report = evaluateStepOdds(prepared, action, {}, target, db, prices);
    expect(report.poolSummary.eligibleGroups).toBeGreaterThan(0);
    expect(report.hitProbability).toBeGreaterThan(0.4);
    expect(report.hitProbability).toBeLessThan(0.95);

    const observed = monteCarlo(6007, (rng) => {
      const outcome = applyAction(prepared, action, {}, rng, db, prices);
      return (
        outcome.desecrationCandidates?.some((candidate) =>
          appliedModSatisfiesTarget(candidate, target),
        ) ?? false
      );
    });
    assertWithinMonteCarloTolerance(report.hitProbability, observed);
  });

  it("7. 同 Tier 内 min_value 按离散整数均匀分布计算命中率", () => {
    const item = makeRare("gemini_bow", [
      fixedMod("bow_prefix_accuracy", 4),
      fixedMod("suffix_fire_res", 4),
      fixedMod("suffix_attributes", 4),
    ]);
    const action = { type: "exalt" as const };
    const target: TargetSpec = {
      type: "min_value",
      modGroupId: "prefix_life",
      minValue: 95,
    };
    const report = evaluateStepOdds(item, action, {}, target, db, prices);
    expect(report.poolSummary.numeratorWeight).toBeGreaterThan(0);
    expect(report.poolSummary.numeratorWeight).toBeLessThan(
      report.poolSummary.denominatorWeight,
    );

    const observed = monteCarlo(7007, (rng) => {
      const outcome = applyAction(item, action, {}, rng, db, prices);
      return itemMeetsTarget(outcome.item, target);
    });
    assertWithinMonteCarloTolerance(report.hitProbability, observed);
  });
});
