import { describe, expect, it } from "vitest";
import {
  applyAction,
  buildAvailablePool,
  cloneItem,
  CraftingError,
  createItem,
  mulberry32,
  previewLockedAction,
  previewWhittlingTargets,
  SAMPLE_ABYSSAL_MOD_GROUPS,
  SAMPLE_DATA_META,
  SAMPLE_DATABASE,
  SAMPLE_PRICE_TABLE,
  type ActiveOmens,
  type AffixSide,
  type AppliedMod,
  type ModSource,
  type ItemState,
  type TargetSpec,
} from "../src/index.js";

const db = SAMPLE_DATABASE;
const prices = SAMPLE_PRICE_TABLE;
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
    id: `test-${serial}`,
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

function makeRare(baseId: string, mods: AppliedMod[] = [], ilvl = 82): ItemState {
  return createItem(baseId, { rarity: "rare", ilvl, mods }, db);
}

function expectCraftingError(run: () => unknown, text: string): void {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CraftingError);
  expect((caught as Error).message).toContain(text);
}

function sideCount(item: ItemState, side: AffixSide): number {
  return item.mods.filter((mod) => mod.side === side).length;
}

describe("样例数据与词缀池", () => {
  it("元信息、3 个基底与每个基底 12 个词缀组符合原型要求", () => {
    expect(SAMPLE_DATA_META.gameVersion).toBe("1.0.1");
    expect(SAMPLE_DATA_META.verificationStatus).toBe("unverified");
    expect(SAMPLE_DATA_META.note).toBe(
      "模拟做装原型词缀池，权重与区间待 M1 poe2db 1.0.1 清洗数据替换",
    );
    expect(prices.basis).toBe("divine");
    expect(prices.source).toBe("manual/prototype");
    expect(Object.keys(db.bases)).toEqual(["gemini_bow", "opal_wand", "azure_amulet"]);

    for (const baseId of Object.keys(db.bases)) {
      const item = makeRare(baseId);
      const pool = buildAvailablePool(item, db);
      expect(pool.eligibleGroups).toBe(12);
      expect(pool.candidates.some((candidate) => candidate.side === "prefix")).toBe(true);
      expect(pool.candidates.some((candidate) => candidate.side === "suffix")).toBe(true);
      const relevantGroups = db.modGroups.filter((group) =>
        (group.requiredBaseTags ?? []).every((tag) => db.bases[baseId]!.tags.includes(tag)),
      );
      expect(relevantGroups.length).toBe(12);
      for (const group of relevantGroups) {
        expect(group.tiers.length).toBeGreaterThanOrEqual(3);
        expect(group.tiers.length).toBeLessThanOrEqual(5);
        expect(group.tiers.map((tier) => tier.requiredLevel)).toEqual([1, 16, 35, 50, 82]);
      }
    }

    expect(SAMPLE_ABYSSAL_MOD_GROUPS.length).toBeGreaterThanOrEqual(8);
    expect(SAMPLE_ABYSSAL_MOD_GROUPS.some((group) => group.side === "prefix")).toBe(true);
    expect(SAMPLE_ABYSSAL_MOD_GROUPS.some((group) => group.side === "suffix")).toBe(true);
  });

  it("按 ilvl、minModLevel、同组互斥和满侧精确过滤", () => {
    const lowIlvl = makeRare("gemini_bow", [], 34);
    const lowPool = buildAvailablePool(lowIlvl, db);
    expect(lowPool.candidates.every((candidate) => candidate.tier.requiredLevel <= 34)).toBe(true);
    expect(lowPool.candidates.every((candidate) => candidate.tier.requiredLevel !== 50)).toBe(true);

    const fullItem = makeRare("gemini_bow", [
      fixedMod("prefix_life", 5),
      fixedMod("prefix_mana", 5),
      fixedMod("bow_prefix_accuracy", 5),
      fixedMod("suffix_cold_res", 5),
    ]);
    const prefixPool = buildAvailablePool(fullItem, db, { sides: ["prefix"] });
    expect(prefixPool.candidates).toHaveLength(0);
    expect(prefixPool.exclusions.some((entry) => entry.reason.includes("前缀已满"))).toBe(true);

    const greaterPool = buildAvailablePool(fullItem, db, { minModLevel: 35 });
    expect(
      greaterPool.candidates.every((candidate) => candidate.tier.requiredLevel >= 35),
    ).toBe(true);
    expect(
      greaterPool.exclusions.some((entry) => entry.reason.includes("最低词缀等级 35")),
    ).toBe(true);

    const immutableGroupItem = makeRare("gemini_bow", [fixedMod("prefix_life", 5)]);
    const poolWithoutLife = buildAvailablePool(immutableGroupItem, db);
    expect(poolWithoutLife.candidates.some((candidate) => candidate.group.id === "prefix_life")).toBe(
      false,
    );
    expect(
      poolWithoutLife.exclusions.some((entry) => entry.reason === "同 modGroup 已存在"),
    ).toBe(true);
  });

  it("previewWhittlingTargets 只高亮非破裂最低 requiredLevel，并支持叠加侧别", () => {
    const fracturedLow = fixedMod("wand_prefix_spell_damage", 5, { source: "fractured" });
    const mana = fixedMod("prefix_mana", 4);
    const energyShield = fixedMod("wand_prefix_energy_shield", 1);
    const fireRes = fixedMod("suffix_fire_res", 5);
    const attributes = fixedMod("suffix_attributes", 5);
    const castSpeed = fixedMod("wand_suffix_cast_speed", 2);
    const item = makeRare("opal_wand", [
      fracturedLow,
      mana,
      energyShield,
      fireRes,
      attributes,
      castSpeed,
    ]);

    expect(previewWhittlingTargets(item, {})).toEqual([]);
    expect(previewWhittlingTargets(item, { whittling: false, dextral_erasure: true })).toEqual([]);
    expect(
      previewWhittlingTargets(item, { whittling: true }).map((mod) => mod.id).sort(),
    ).toEqual([fireRes.id, attributes.id].sort());
    expect(
      previewWhittlingTargets(item, { whittling: true, sinistral_erasure: true }).map(
        (mod) => mod.id,
      ),
    ).toEqual([mana.id]);
    expect(
      previewWhittlingTargets(item, { whittling: true, dextral_erasure: true }).map(
        (mod) => mod.id,
      ),
    ).toEqual([fireRes.id, attributes.id]);
  });
});

describe("基础通货与风险状态机", () => {
  it("蜕变 → 增幅 → 富豪 → 完美崇高可串联并累计成本", () => {
    const normal = createItem("gemini_bow", { ilvl: 82 }, db);
    const rng = mulberry32(11);

    const transmuted = applyAction(
      normal,
      { type: "perfect_transmute" },
      {},
      rng,
      db,
      prices,
    );
    expect(transmuted.item.rarity).toBe("magic");
    expect(transmuted.item.mods).toHaveLength(1);
    expect(transmuted.addedMods[0]!.requiredLevel).toBeGreaterThanOrEqual(50);
    expect(transmuted.stepCostDivine).toBe(prices.prices.perfect_transmute);
    expect(transmuted.item.history).toHaveLength(1);

    const augmented = applyAction(
      transmuted.item,
      { type: "augment" },
      {},
      rng,
      db,
      prices,
    );
    expect(augmented.item.mods).toHaveLength(2);
    expectCraftingError(
      () => applyAction(augmented.item, { type: "augment" }, {}, rng, db, prices),
      "槽位",
    );

    const regaled = applyAction(
      augmented.item,
      { type: "regal" },
      {},
      rng,
      db,
      prices,
    );
    expect(regaled.item.rarity).toBe("rare");
    expect(regaled.item.mods).toHaveLength(3);

    const exalted = applyAction(
      regaled.item,
      { type: "perfect_exalt" },
      {},
      rng,
      db,
      prices,
    );
    expect(exalted.item.rarity).toBe("rare");
    expect(exalted.item.mods.length).toBe(4);
    expect(exalted.addedMods.every((mod) => mod.requiredLevel >= 50)).toBe(true);
    expect(exalted.item.totalCostDivine).toBeCloseTo(
      prices.prices.perfect_transmute! +
        prices.prices.augment! +
        prices.prices.regal! +
        prices.prices.perfect_exalt!,
      6,
    );
    expect(exalted.logs.join("\n")).toContain("本次花费");
    expect(exalted.logs.join("\n")).toContain("累计花费");
    expect(exalted.item.history).toHaveLength(4);
  });

  it("点金石把普通底变为 4 词缀稀有装备；高级蜕变限制最低词缀等级", () => {
    const normalBow = createItem("gemini_bow", { ilvl: 82 }, db);
    const alchemy = applyAction(normalBow, { type: "alchemy" }, {}, mulberry32(5), db, prices);
    expect(alchemy.item.rarity).toBe("rare");
    expect(alchemy.item.mods).toHaveLength(4);
    expect(alchemy.stepCostDivine).toBe(prices.prices.alchemy);

    const normalWand = createItem("opal_wand", { ilvl: 82 }, db);
    const greater = applyAction(
      normalWand,
      { type: "greater_transmute" },
      {},
      mulberry32(3),
      db,
      prices,
    );
    expect(greater.addedMods[0]!.requiredLevel).toBeGreaterThanOrEqual(35);
  });

  it("左旋崇高 + 强效崇高叠加时只加 2 条前缀，并保留未触发预兆", () => {
    const item = makeRare("gemini_bow", [fixedMod("prefix_life", 3)]);
    const omens: ActiveOmens = {
      sinistral_exaltation: true,
      greater_exaltation: true,
      dextral_annulment: true,
    };
    const outcome = applyAction(item, { type: "exalt" }, omens, mulberry32(21), db, prices);

    expect(outcome.addedMods).toHaveLength(2);
    expect(outcome.addedMods.every((mod) => mod.side === "prefix")).toBe(true);
    expect(sideCount(outcome.item, "prefix")).toBe(3);
    expect(outcome.consumedOmens).toEqual(
      expect.arrayContaining(["sinistral_exaltation", "greater_exaltation"]),
    );
    expect(outcome.remainingOmens.dextral_annulment).toBe(true);
    expect(outcome.stepCostDivine).toBeCloseTo(
      prices.prices.exalt! + prices.prices.sinistral_exaltation! + prices.prices.greater_exaltation!,
      6,
    );
    expect(outcome.logs.join("\n")).toContain("消耗预兆");
  });

  it("左/右旋加冕预兆让富豪石加 2 条同侧词缀，冲突时拒绝", () => {
    const magic = createItem(
      "opal_wand",
      { rarity: "magic", ilvl: 82, mods: [fixedMod("prefix_mana", 4)] },
      db,
    );
    const outcome = applyAction(
      magic,
      { type: "regal" },
      { sinistral_coronation: true },
      mulberry32(8),
      db,
      prices,
    );
    expect(outcome.item.rarity).toBe("rare");
    expect(outcome.addedMods).toHaveLength(2);
    expect(outcome.addedMods.every((mod) => mod.side === "prefix")).toBe(true);
    expect(outcome.consumedOmens).toEqual(["sinistral_coronation"]);

    expectCraftingError(
      () =>
        applyAction(
          magic,
          { type: "regal" },
          { sinistral_coronation: true, dextral_coronation: true },
          mulberry32(8),
          db,
          prices,
        ),
      "不能同时启用",
    );
  });

  it("混沌 + 削减 + 左旋擦除只移除指定侧最低非破裂词缀，并保护破裂词", () => {
    const fractured = fixedMod("wand_prefix_spell_damage", 5, { source: "fractured" });
    const mana = fixedMod("prefix_mana", 4);
    const energyShield = fixedMod("wand_prefix_energy_shield", 1);
    const fireRes = fixedMod("suffix_fire_res", 5);
    const attributes = fixedMod("suffix_attributes", 5);
    const castSpeed = fixedMod("wand_suffix_cast_speed", 2);
    const item = makeRare("opal_wand", [
      fractured,
      mana,
      energyShield,
      fireRes,
      attributes,
      castSpeed,
    ]);

    const outcome = applyAction(
      item,
      { type: "chaos" },
      { whittling: true, sinistral_erasure: true },
      mulberry32(31),
      db,
      prices,
    );
    expect(outcome.removedMods).toHaveLength(1);
    expect(outcome.removedMods[0]!.id).toBe(mana.id);
    expect(outcome.item.mods.find((mod) => mod.id === fractured.id)?.source).toBe("fractured");
    expect(outcome.consumedOmens).toEqual(
      expect.arrayContaining(["whittling", "sinistral_erasure"]),
    );
    expect(outcome.riskLevel).toBe("economic_loss");
    expect(outcome.stepCostDivine).toBeCloseTo(
      prices.prices.chaos! + prices.prices.whittling! + prices.prices.sinistral_erasure!,
      6,
    );

    expectCraftingError(
      () =>
        applyAction(
          item,
          { type: "chaos" },
          { sinistral_erasure: true, dextral_erasure: true },
          mulberry32(1),
          db,
          prices,
        ),
      "不能同时启用",
    );
  });

  it("光明预兆 + 剥离石只移除深渊词，且不误消耗旁路预兆", () => {
    const naturalPrefix = fixedMod("prefix_life", 4);
    const naturalSuffix = fixedMod("suffix_fire_res", 4);
    const abyssal = fixedMod("abyss_suffix_crit_damage", 3, { source: "desecrated" });
    const item = makeRare("gemini_bow", [naturalPrefix, naturalSuffix, abyssal]);

    const outcome = applyAction(
      item,
      { type: "annul" },
      { omen_of_light: true, sinistral_annulment: true },
      mulberry32(2),
      db,
      prices,
    );
    expect(outcome.removedMods.map((mod) => mod.id)).toEqual([abyssal.id]);
    expect(outcome.item.mods.some((mod) => mod.source === "desecrated")).toBe(false);
    expect(outcome.consumedOmens).toEqual(["omen_of_light"]);
    expect(outcome.remainingOmens.sinistral_annulment).toBe(true);
    expect(outcome.riskLevel).toBe("economic_loss");

    const noAbyssal = makeRare("gemini_bow", [naturalPrefix, naturalSuffix]);
    const before = cloneItem(noAbyssal);
    expectCraftingError(
      () =>
        applyAction(
          noAbyssal,
          { type: "annul" },
          { omen_of_light: true },
          mulberry32(2),
          db,
          prices,
        ),
      "光明预兆",
    );
    expect(noAbyssal).toEqual(before);

    const sided = applyAction(
      noAbyssal,
      { type: "annul" },
      { dextral_annulment: true, sinistral_annulment: false },
      mulberry32(2),
      db,
      prices,
    );
    expect(sided.removedMods[0]!.side).toBe("suffix");
    expect(sided.consumedOmens).toEqual(["dextral_annulment"]);
  });

  it("完美精髓 + 右旋结晶指定删后缀、校验同组冲突并保护破裂词", () => {
    const prefixA = fixedMod("bow_prefix_accuracy", 4);
    const prefixB = fixedMod("bow_prefix_projectile_damage", 3);
    const suffixA = fixedMod("suffix_fire_res", 3);
    const suffixB = fixedMod("suffix_attributes", 4);
    const item = makeRare("gemini_bow", [prefixA, prefixB, suffixA, suffixB]);

    const outcome = applyAction(
      item,
      { type: "essence_perfect", essenceId: "abrasion" },
      { dextral_crystallisation: true },
      mulberry32(41),
      db,
      prices,
    );
    expect(outcome.removedMods).toHaveLength(1);
    expect(outcome.removedMods[0]!.side).toBe("suffix");
    expect(outcome.addedMods).toHaveLength(1);
    expect(outcome.addedMods[0]!.modGroupId).toBe("bow_prefix_physical");
    expect(outcome.addedMods[0]!.source).toBe("essence");
    expect(outcome.addedMods[0]!.tier).toBe(2);
    expect(outcome.consumedOmens).toEqual(["dextral_crystallisation"]);
    expect(outcome.riskLevel).toBe("economic_loss");

    const conflict = makeRare("gemini_bow", [
      fixedMod("bow_prefix_physical", 3),
      fixedMod("suffix_fire_res", 4),
    ]);
    expectCraftingError(
      () =>
        applyAction(
          conflict,
          { type: "essence_perfect", essenceId: "abrasion" },
          { dextral_crystallisation: true },
          mulberry32(1),
          db,
          prices,
        ),
      "同类词缀冲突",
    );

    const protectedSuffix = makeRare("gemini_bow", [
      fixedMod("bow_prefix_accuracy", 4),
      fixedMod("suffix_fire_res", 4, { source: "fractured" }),
    ]);
    expectCraftingError(
      () =>
        applyAction(
          protectedSuffix,
          { type: "essence_perfect", essenceId: "abrasion" },
          { dextral_crystallisation: true },
          mulberry32(1),
          db,
          prices,
        ),
      "破裂保护",
    );

    const normalEssence = applyAction(
      makeRare("gemini_bow", [fixedMod("bow_prefix_accuracy", 4)]),
      { type: "essence_normal", essenceId: "life" },
      { sinistral_crystallisation: true },
      mulberry32(1),
      db,
      prices,
    );
    expect(normalEssence.remainingOmens.sinistral_crystallisation).toBe(true);
  });

  it("破裂石要求至少 4 条非深渊可破裂词缀，并输出不可逆风险", () => {
    const mods = [
      fixedMod("wand_prefix_spell_damage", 2),
      fixedMod("prefix_mana", 4),
      fixedMod("wand_suffix_cast_speed", 2),
      fixedMod("suffix_fire_res", 4),
    ];
    const item = makeRare("opal_wand", mods);
    const outcome = applyAction(item, { type: "fracture" }, {}, mulberry32(7), db, prices);
    expect(outcome.item.mods[0]!.source).toBe("fractured");
    expect(outcome.item.mods[0]!.originalSource).toBe("natural");
    expect(outcome.riskLevel).toBe("irreversible");
    expect(outcome.riskTags).toContain("不可逆");
    expect(outcome.stepCostDivine).toBe(prices.prices.fracture);

    const withAbyssal = makeRare("opal_wand", [
      ...mods.slice(0, 3),
      fixedMod("abyss_suffix_crit_damage", 3, { source: "desecrated" }),
    ]);
    expectCraftingError(
      () => applyAction(withAbyssal, { type: "fracture" }, {}, mulberry32(7), db, prices),
      "至少 4 条可破裂词缀",
    );

    const alreadyFractured = makeRare("opal_wand", [
      fixedMod("wand_prefix_spell_damage", 2, { source: "fractured" }),
      fixedMod("prefix_mana", 4),
      fixedMod("wand_suffix_cast_speed", 2),
      fixedMod("suffix_fire_res", 4),
    ]);
    expectCraftingError(
      () =>
        applyAction(alreadyFractured, { type: "fracture" }, {}, mulberry32(7), db, prices),
      "至少 4 条可破裂词缀",
    );
  });

  it("瓦尔宝珠腐化锁定后拒绝一切后续修改", () => {
    const item = makeRare("azure_amulet", [fixedMod("prefix_life", 3)]);
    const corrupted = applyAction(item, { type: "vaal" }, {}, mulberry32(1), db, prices);
    expect(corrupted.item.corrupted).toBe(true);
    expect(corrupted.riskLevel).toBe("destructive");
    expect(corrupted.riskTags).toEqual(expect.arrayContaining(["不可逆", "腐化锁定"]));

    const before = cloneItem(corrupted.item);
    for (const action of [
      { type: "exalt" as const },
      { type: "divine" as const },
      { type: "chaos" as const },
      { type: "vaal" as const },
    ]) {
      expectCraftingError(
        () => applyAction(corrupted.item, action, {}, mulberry32(1), db, prices),
        "已腐化",
      );
    }
    expect(corrupted.item).toEqual(before);
  });
});

describe("深渊闭环、发辫预示与预兆消耗", () => {
  it("desecrate 打上未揭示占位，reveal_desecrate 生成三选一并选中指定项", () => {
    const baseItem = makeRare("gemini_bow", [
      fixedMod("prefix_life", 4),
      fixedMod("bow_prefix_accuracy", 4),
      fixedMod("suffix_fire_res", 4),
    ]);
    const desecrated = applyAction(
      baseItem,
      { type: "desecrate" },
      { sinistral_necromancy: true },
      mulberry32(1),
      db,
      prices,
    );
    expect(desecrated.item.pendingDesecration?.side).toBe("prefix");
    expect(desecrated.consumedOmens).toEqual(["sinistral_necromancy"]);
    expect(desecrated.stepCostDivine).toBe(
      prices.prices.desecrate! + prices.prices.sinistral_necromancy!,
    );
    const placeholder = desecrated.item.mods.find((mod) => mod.revealed === false);
    expect(placeholder?.side).toBe("prefix");

    const revealed = applyAction(
      desecrated.item,
      { type: "reveal_desecrate", selectionIndex: 1 },
      {},
      mulberry32(12),
      db,
      prices,
    );
    const candidates = revealed.desecrationCandidates ?? [];
    expect(candidates).toHaveLength(3);
    expect(new Set(candidates.map((candidate) => candidate.modGroupId)).size).toBe(3);
    expect(candidates.every((candidate) => candidate.side === "prefix")).toBe(true);
    expect(candidates.every((candidate) => candidate.source === "desecrated")).toBe(true);
    expect(revealed.addedMods[0]!.modGroupId).toBe(candidates[1]!.modGroupId);
    expect(revealed.addedMods[0]!.tier).toBe(candidates[1]!.tier);
    expect(revealed.addedMods[0]!.value).toBe(candidates[1]!.value);
    expect(revealed.item.pendingDesecration).toBeNull();
    expect(revealed.item.mods.some((mod) => mod.revealed === false)).toBe(false);
  });

  it("深渊回响只能配合 reveal_desecrate reroll 使用，并重骰一次", () => {
    const baseItem = makeRare("gemini_bow", [
      fixedMod("prefix_life", 4),
      fixedMod("suffix_fire_res", 4),
    ]);
    const desecrated = applyAction(
      baseItem,
      { type: "desecrate", side: "prefix" },
      {},
      mulberry32(3),
      db,
      prices,
    );
    const outcome = applyAction(
      desecrated.item,
      { type: "reveal_desecrate", selectionIndex: 0, reroll: true },
      { abyssal_echoes: true },
      mulberry32(44),
      db,
      prices,
    );
    expect(outcome.desecrationCandidates).toHaveLength(3);
    expect(outcome.consumedOmens).toEqual(["abyssal_echoes"]);
    expect(outcome.stepCostDivine).toBe(prices.prices.abyssal_echoes);
    expect(outcome.logs.join("\n")).toContain("深渊回响重骰");

    const another = applyAction(
      baseItem,
      { type: "desecrate", side: "prefix" },
      {},
      mulberry32(3),
      db,
      prices,
    );
    expectCraftingError(
      () =>
        applyAction(
          another.item,
          { type: "reveal_desecrate", selectionIndex: 0, reroll: true },
          {},
          mulberry32(44),
          db,
          prices,
        ),
      "深渊回响",
    );
  });

  it("死亡/渎灵边界：无待揭示、非法下标和双死灵冲突均拒绝且不改输入", () => {
    const item = makeRare("gemini_bow", [fixedMod("prefix_life", 4)]);
    expectCraftingError(
      () => applyAction(item, { type: "reveal_desecrate" }, {}, mulberry32(1), db, prices),
      "没有待揭示",
    );
    expectCraftingError(
      () => applyAction(createItem("gemini_bow"), { type: "desecrate" }, {}, mulberry32(1), db, prices),
      "魔法或稀有",
    );
    expectCraftingError(
      () =>
        applyAction(
          item,
          { type: "desecrate" },
          { sinistral_necromancy: true, dextral_necromancy: true },
          mulberry32(1),
          db,
          prices,
        ),
      "不能同时启用",
    );

    const pending = applyAction(
      item,
      { type: "desecrate", side: "suffix" },
      {},
      mulberry32(1),
      db,
      prices,
    ).item;
    const before = cloneItem(pending);
    expectCraftingError(
      () =>
        applyAction(
          pending,
          { type: "reveal_desecrate", selectionIndex: 3 },
          {},
          mulberry32(1),
          db,
          prices,
        ),
      "selectionIndex",
    );
    expect(pending).toEqual(before);
  });

  it("发辫预示记录确定性种子，预览不修改输入且实际执行与预览完全一致", () => {
    const item = makeRare("azure_amulet", [
      fixedMod("amulet_prefix_spell_damage", 3),
      fixedMod("suffix_fire_res", 3),
    ]);
    const locked = applyAction(
      item,
      { type: "hinekora_lock" },
      {},
      mulberry32(42),
      db,
      prices,
    );
    expect(locked.item.hinekoraLock?.locked).toBe(true);
    expect(Number.isInteger(locked.item.hinekoraLock?.seed)).toBe(true);
    expect(locked.item.mods).toHaveLength(2);
    expect(locked.stepCostDivine).toBe(prices.prices.hinekora_lock);

    const lockedBeforePreview = cloneItem(locked.item);
    const preview = previewLockedAction(
      locked.item,
      { type: "greater_exalt" },
      { dextral_exaltation: true },
      mulberry32(123),
      db,
      prices,
    );
    expect(locked.item).toEqual(lockedBeforePreview);
    expect(preview.item.hinekoraLock).toBeNull();
    expect(preview.addedMods).toHaveLength(1);
    expect(preview.addedMods[0]!.side).toBe("suffix");

    const actual = applyAction(
      locked.item,
      { type: "greater_exalt" },
      { dextral_exaltation: true },
      mulberry32(999),
      db,
      prices,
    );
    expect(actual.addedMods).toEqual(preview.addedMods);
    expect(actual.item.mods.map((mod) => mod.id)).toEqual(
      preview.item.mods.map((mod) => mod.id),
    );
    expect(actual.item.hinekoraLock).toBeNull();
  });

  it("神圣石清除发辫锁定并只重掷非破裂数值", () => {
    const natural = fixedMod("prefix_life", 3, { value: 55 });
    const fractured = fixedMod("bow_suffix_attack_speed", 2, { value: 13, source: "fractured" });
    const item = makeRare("gemini_bow", [natural, fractured]);
    item.hinekoraLock = { locked: true, seed: 12345 };
    const outcome = applyAction(item, { type: "divine" }, {}, mulberry32(1), db, prices);
    expect(outcome.item.hinekoraLock).toBeNull();
    expect(outcome.item.mods.find((mod) => mod.id === fractured.id)?.value).toBe(13);
    const rerolled = outcome.item.mods.find((mod) => mod.id === natural.id)!;
    expect(rerolled.value).toBeGreaterThanOrEqual(rerolled.min);
    expect(rerolled.value).toBeLessThanOrEqual(rerolled.max);
    expect(rerolled.value).not.toBe(55);
    expect(outcome.riskLevel).toBe("economic_loss");
  });

  it("完整词缀满槽时崇高石拒绝执行且原状态不变", () => {
    const full = makeRare("gemini_bow", [
      fixedMod("prefix_life", 4),
      fixedMod("prefix_mana", 4),
      fixedMod("bow_prefix_accuracy", 4),
      fixedMod("suffix_fire_res", 4),
      fixedMod("suffix_cold_res", 4),
      fixedMod("suffix_attributes", 4),
    ]);
    const before = cloneItem(full);
    expectCraftingError(
      () => applyAction(full, { type: "exalt" }, {}, mulberry32(1), db, prices),
      "空词缀槽位",
    );
    expect(full).toEqual(before);
  });
});
