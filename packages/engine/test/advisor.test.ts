import { describe, expect, it } from "vitest";
import {
  applyAction,
  computeActionModDistribution,
  CRAFTING_DIRECTIONS,
  createInitialItem,
  getAvailableActions,
  mulberry32,
  resolveEffectiveModGroupIds,
  RUNE_DEFS,
  SAMPLE_BASES,
  SAMPLE_DATABASE,
  SAMPLE_PRICE_TABLE,
  type ActiveOmens,
  type AppliedMod,
  type CraftingAction,
  type ItemState,
} from "../src/index.js";

const db = SAMPLE_DATABASE;
const prices = SAMPLE_PRICE_TABLE;
let serial = 0;

function fixedMod(groupId: string, tierNumber: number, source: AppliedMod["source"] = "natural"): AppliedMod {
  const group =
    db.modGroups.find((entry) => entry.id === groupId) ??
    db.abyssalModGroups.find((entry) => entry.id === groupId);
  if (!group) {
    throw new Error(`未知词组 ${groupId}`);
  }
  const tier = group.tiers.find((entry) => entry.tier === tierNumber);
  if (!tier) {
    throw new Error(`未知阶级 ${groupId} T${tierNumber}`);
  }
  serial += 1;
  return {
    id: `advisor-${serial}`,
    modGroupId: group.id,
    modGroup: group.modGroup,
    tierId: tier.id,
    tier: tier.tier,
    side: group.side,
    source,
    requiredLevel: tier.requiredLevel,
    weight: tier.weight,
    min: tier.min,
    max: tier.max,
    value: Math.round((tier.min + tier.max) / 2),
    labelCn: tier.labelCn,
    revealed: true,
  };
}

function makeHelmet(mods: AppliedMod[] = [], options: Parameters<typeof createInitialItem>[1] = {}): ItemState {
  return createInitialItem(
    "vaaled_circlet",
    { rarity: mods.length > 0 ? "rare" : "normal", ilvl: 82, mods, ...options },
    db,
  );
}

function topAction(item: ItemState, directionId: string | null, omens: ActiveOmens = {}) {
  return getAvailableActions(item, omens, { directionId }, db, prices).available[0];
}

describe("阶段 A：头盔、收尾工艺与智能推荐", () => {
  it("创建头盔与卓越底材时初始化孔数、品质上限和涂油字段", () => {
    expect(SAMPLE_BASES.vaaled_circlet.slot).toBe("helmet");
    expect(SAMPLE_BASES.warlord_greathelm.slot).toBe("helmet");
    expect(SAMPLE_BASES.phantom_mask.slot).toBe("helmet");
    expect(Object.keys(RUNE_DEFS).length).toBeGreaterThanOrEqual(5);
    expect(CRAFTING_DIRECTIONS.length).toBeGreaterThanOrEqual(5);

    const item = createInitialItem(
      "vaaled_circlet",
      { ilvl: 82, sockets: 1, exceptional: true, quality: 0 },
      db,
    );
    expect(item.sockets).toBe(1);
    expect(item.maxSockets).toBe(SAMPLE_BASES.vaaled_circlet!.exceptionalMaxSockets);
    expect(item.exceptional).toBe(true);
    expect(item.socketedRunes).toEqual([]);
    expect(item.qualityCap).toBe(20);
    expect(item.anointedNotable).toBeNull();

    expect(() =>
      createInitialItem("vaaled_circlet", { sockets: 99 }, db),
    ).toThrow("初始孔数非法");
  });

  it("收尾动作：开孔、品质、符文、裂隙上限与涂油按规则生效", () => {
    let helmet = createInitialItem("vaaled_circlet", { ilvl: 82, quality: 0 }, db);
    const maxSockets = helmet.maxSockets;
    for (let index = 0; index < maxSockets; index += 1) {
      expect(topAction(helmet, null)).toBeDefined();
      helmet = applyAction(helmet, { type: "artificer_orb" }, {}, mulberry32(index + 1), db, prices).item;
    }
    expect(helmet.sockets).toBe(maxSockets);
    expect(() =>
      applyAction(helmet, { type: "artificer_orb" }, {}, mulberry32(1), db, prices),
    ).toThrow("孔数已达上限");

    const qualityBefore = helmet.quality;
    const qualityOutcome = applyAction(
      { ...helmet, quality: 10 },
      { type: "quality_upgrade" },
      {},
      mulberry32(1),
      db,
      prices,
    );
    expect(qualityOutcome.item.quality).toBe(qualityOutcome.item.qualityCap);
    expect(qualityOutcome.stepCostDivine).toBeCloseTo(prices.prices.quality_upgrade! * 0.5, 6);
    expect(qualityBefore).toBe(0);

    expect(() =>
      applyAction(
        helmet,
        { type: "socket_rune", runeId: "rune_steel" },
        {},
        mulberry32(1),
        db,
        prices,
      ),
    ).toThrow("不适用");
    const socketed = applyAction(
      helmet,
      { type: "socket_rune", runeId: "rune_shield" },
      {},
      mulberry32(1),
      db,
      prices,
    );
    expect(socketed.item.socketedRunes).toEqual(["rune_shield"]);
    expect(socketed.stepCostDivine).toBe(prices.prices.rune_shield);

    let amulet = createInitialItem("azure_amulet", { ilvl: 82, quality: 0 }, db);
    expect(() =>
      applyAction(helmet, { type: "breach_quality_cap" }, {}, mulberry32(1), db, prices),
    ).toThrow("仅适用于项链");
    const breached = applyAction(
      amulet,
      { type: "breach_quality_cap" },
      {},
      mulberry32(1),
      db,
      prices,
    );
    expect(breached.item.qualityCap).toBe(40);
    expect(breached.logs.join("\n")).toContain("+3 技能词进位为 +4");
    expect(() =>
      applyAction(breached.item, { type: "breach_quality_cap" }, {}, mulberry32(1), db, prices),
    ).toThrow("已达 40");

    const anointed = applyAction(
      amulet,
      { type: "anoint_emotion", notableCn: "元素超载" },
      {},
      mulberry32(1),
      db,
      prices,
    );
    expect(anointed.item.anointedNotable).toBe("元素超载");
    expect(() =>
      applyAction(helmet, { type: "anoint_emotion", notableCn: "元素超载" }, {}, mulberry32(1), db, prices),
    ).toThrow("仅适用于项链");
  });

  it("不选方向时列出全部词缀且按概率降序；选方向后有效词条置顶且概率和为 1", () => {
    const item = createInitialItem("vaaled_circlet", { rarity: "rare", ilvl: 82 }, db);
    const action: CraftingAction = { type: "exalt" };
    const all = computeActionModDistribution(item, action, {}, [], db);
    expect(all).not.toBeNull();
    expect(all!.outcomes.length).toBeGreaterThan(10);
    expect(all!.outcomes.every((outcome) => !outcome.isEffective)).toBe(true);
    expect(all!.outcomes.reduce((sum, outcome) => sum + outcome.probability, 0)).toBeCloseTo(1, 12);
    for (let index = 1; index < all!.outcomes.length; index += 1) {
      expect(all!.outcomes[index - 1]!.probability).toBeGreaterThanOrEqual(
        all!.outcomes[index]!.probability,
      );
    }

    const effectiveIds = resolveEffectiveModGroupIds("helmet_energy_shield_stack", undefined, db);
    expect(effectiveIds).toContain("helmet_prefix_energy_shield_percent");
    const directed = computeActionModDistribution(item, action, {}, effectiveIds, db);
    expect(directed).not.toBeNull();
    expect(directed!.outcomes.reduce((sum, outcome) => sum + outcome.probability, 0)).toBeCloseTo(1, 12);
    const firstIneffective = directed!.outcomes.findIndex((outcome) => !outcome.isEffective);
    expect(firstIneffective).toBeGreaterThan(0);
    expect(
      directed!.outcomes.slice(0, firstIneffective).every((outcome) => outcome.isEffective),
    ).toBe(true);
    expect(
      directed!.outcomes.slice(firstIneffective).every((outcome) => !outcome.isEffective),
    ).toBe(true);
    expect(directed!.groupedByMod[0]!.isEffective).toBe(true);
    expect(directed!.totalWeight).toBeGreaterThan(0);
  });

  it("选方向后最优先通货置顶，未选方向时展示通用低成本通货", () => {
    const white = makeHelmet();
    const directedWhite = getAvailableActions(
      white,
      {},
      { directionId: "helmet_energy_shield_stack" },
      db,
      prices,
    );
    expect(directedWhite.available[0]!.action.type).toBe("perfect_transmute");
    expect(directedWhite.available.filter((card) => card.isRecommended)).toHaveLength(1);

    const plainWhite = getAvailableActions(white, {}, { directionId: null }, db, prices);
    expect(plainWhite.available[0]!.action.type).toBe("transmute");

    const magicOne = applyAction(white, { type: "perfect_transmute" }, {}, mulberry32(2), db, prices).item;
    expect(topAction(magicOne, "helmet_energy_shield_stack")!.action.type).toBe("perfect_augment");

    const magicTwo = applyAction(magicOne, { type: "augment" }, {}, mulberry32(3), db, prices).item;
    expect(topAction(magicTwo, "helmet_energy_shield_stack")!.action.type).toBe("perfect_regal");

    const rare = applyAction(magicTwo, { type: "regal" }, {}, mulberry32(4), db, prices).item;
    expect(topAction(rare, "helmet_energy_shield_stack")!.action.type).toBe("perfect_exalt");
  });

  it("白→蓝→黄→深渊揭示→光明预兆清理→收尾→腐化锁死全链路切换正确", () => {
    const directionId = "helmet_energy_shield_stack";
    let item = makeHelmet();

    const transmuteCard = topAction(item, directionId)!;
    expect(transmuteCard.action.type).toBe("perfect_transmute");
    item = applyAction(item, transmuteCard.action, {}, mulberry32(11), db, prices).item;

    const augmentCard = topAction(item, directionId)!;
    expect(augmentCard.action.type).toBe("perfect_augment");
    item = applyAction(item, augmentCard.action, {}, mulberry32(12), db, prices).item;

    const regalCard = topAction(item, directionId)!;
    expect(regalCard.action.type).toBe("perfect_regal");
    item = applyAction(item, regalCard.action, {}, mulberry32(13), db, prices).item;

    const exaltCard = topAction(item, directionId)!;
    expect(exaltCard.action.type).toBe("perfect_exalt");
    item = applyAction(item, exaltCard.action, {}, mulberry32(14), db, prices).item;

    item = applyAction(item, { type: "desecrate", side: "suffix" }, {}, mulberry32(15), db, prices).item;
    const pendingActions = getAvailableActions(item, {}, { directionId }, db, prices);
    expect(pendingActions.available[0]!.action.type).toBe("reveal_desecrate");
    expect(pendingActions.available.map((card) => card.action.type)).not.toContain("exalt");

    item = applyAction(
      item,
      { type: "reveal_desecrate", selectionIndex: 0 },
      {},
      mulberry32(16),
      db,
      prices,
    ).item;
    expect(item.mods.some((mod) => mod.source === "desecrated")).toBe(true);

    const cleanup = getAvailableActions(
      item,
      { omen_of_light: true },
      { directionId },
      db,
      prices,
    );
    expect(cleanup.available[0]!.action.type).toBe("annul");
    expect(cleanup.available[0]!.recommendedOmens).toContain("omen_of_light");
    expect(cleanup.available[0]!.guide.whereToFindCn).toContain("背包");
    item = applyAction(
      item,
      cleanup.available[0]!.action,
      { omen_of_light: true },
      mulberry32(17),
      db,
      prices,
    ).item;
    expect(item.mods.some((mod) => mod.source === "desecrated")).toBe(false);

    item = makeHelmet(
      [
        fixedMod("helmet_prefix_energy_shield_percent", 2),
        fixedMod("helmet_prefix_energy_shield", 2),
        fixedMod("helmet_prefix_life", 2),
        fixedMod("helmet_suffix_fire_res", 2),
        fixedMod("helmet_suffix_cold_res", 2),
        fixedMod("helmet_suffix_chaos_res", 2),
      ],
      { quality: 0 },
    );

    const openSocketCard = topAction(item, directionId)!;
    expect(openSocketCard.action.type).toBe("artificer_orb");
    expect(openSocketCard.guide.stationNameCn).toContain("工艺台");
    expect(openSocketCard.guide.whereToFindCn).toContain("藏身处");
    item = applyAction(item, openSocketCard.action, {}, mulberry32(18), db, prices).item;
    while (item.sockets < item.maxSockets) {
      item = applyAction(
        item,
        { type: "artificer_orb" },
        {},
        mulberry32(19 + item.sockets),
        db,
        prices,
      ).item;
    }

    const qualityCard = topAction(item, directionId)!;
    expect(qualityCard.action.type).toBe("quality_upgrade");
    item = applyAction(item, qualityCard.action, {}, mulberry32(21), db, prices).item;

    const runeCard = topAction(item, directionId)!;
    expect(runeCard.action.type).toBe("socket_rune");
    expect(runeCard.guide.effectCn).toContain("镶嵌");
    while (item.socketedRunes.length < item.sockets) {
      item = applyAction(
        item,
        { type: "socket_rune", runeId: "rune_shield" },
        {},
        mulberry32(22 + item.socketedRunes.length),
        db,
        prices,
      ).item;
    }

    const finalCard = topAction(item, directionId)!;
    expect(finalCard.action.type).toBe("vaal");
    expect(finalCard.guide.riskLevel).toBe("destructive");
    item = applyAction(item, finalCard.action, {}, mulberry32(30), db, prices).item;
    expect(item.corrupted).toBe(true);

    const locked = getAvailableActions(item, {}, { directionId }, db, prices);
    expect(locked.available).toHaveLength(0);
    expect(locked.unavailable.length).toBeGreaterThan(0);
    expect(locked.unavailable.every((card) => card.unavailableReasonCn?.includes("已腐化"))).toBe(true);
  });

  it("每张动作卡都提供完整的去哪找指引与风险标记", () => {
    const item = makeHelmet();
    const { available, unavailable } = getAvailableActions(
      item,
      {},
      { directionId: "helmet_energy_shield_stack" },
      db,
      prices,
    );
    for (const card of [...available, ...unavailable]) {
      expect(card.guide.stationNameCn.length).toBeGreaterThan(0);
      expect(card.guide.whereToFindCn.length).toBeGreaterThan(0);
      expect(card.guide.effectCn.length).toBeGreaterThan(0);
      expect(card.guide.failureAndRecoveryCn.length).toBeGreaterThan(0);
      expect(card.guide.riskLevel).toBeTruthy();
      expect(card.guide.verificationStatus).toBe("unverified");
      expect(card.recommendReasonCn.length).toBeGreaterThan(0);
    }
  });

  it("蜕变/增幅/富豪/点金/崇高/混沌/精髓/深渊动作的分布概率和均为 1", () => {
    const normal = createInitialItem("vaaled_circlet", { rarity: "normal", ilvl: 82 }, db);
    const magic = applyAction(normal, { type: "transmute" }, {}, mulberry32(41), db, prices).item;
    const rare = createInitialItem(
      "vaaled_circlet",
      {
        rarity: "rare",
        ilvl: 82,
        mods: [fixedMod("helmet_prefix_life", 2), fixedMod("helmet_suffix_fire_res", 2)],
      },
      db,
    );
    const distributions = [
      computeActionModDistribution(normal, { type: "transmute" }, {}, [], db),
      computeActionModDistribution(normal, { type: "alchemy" }, {}, [], db),
      computeActionModDistribution(magic, { type: "augment" }, {}, [], db),
      computeActionModDistribution(magic, { type: "regal" }, {}, [], db),
      computeActionModDistribution(rare, { type: "exalt" }, {}, ["helmet_prefix_energy_shield"], db),
      computeActionModDistribution(rare, { type: "chaos" }, {}, [], db),
      computeActionModDistribution(
        rare,
        { type: "essence_normal", essenceId: "helmet_energy_shield" },
        {},
        ["helmet_prefix_energy_shield"],
        db,
      ),
    ];
    for (const distribution of distributions) {
      expect(distribution).not.toBeNull();
      expect(distribution!.outcomes.length).toBeGreaterThan(0);
      expect(distribution!.outcomes.reduce((sum, outcome) => sum + outcome.probability, 0)).toBeCloseTo(1, 12);
    }

    const pending = applyAction(
      rare,
      { type: "desecrate", side: "prefix" },
      {},
      mulberry32(42),
      db,
      prices,
    ).item;
    const reveal = computeActionModDistribution(
      pending,
      { type: "reveal_desecrate", selectionIndex: 0 },
      {},
      ["abyss_prefix_spirit"],
      db,
    );
    expect(reveal).not.toBeNull();
    expect(reveal!.outcomes.reduce((sum, outcome) => sum + outcome.probability, 0)).toBeCloseTo(1, 12);

    const underFour = getAvailableActions(rare, {}, {}, db, prices);
    expect(underFour.unavailable.find((card) => card.action.type === "fracture")?.unavailableReasonCn).toContain(
      "至少 4 条",
    );
    const fourMods = makeHelmet([
      fixedMod("helmet_prefix_life", 2),
      fixedMod("helmet_prefix_energy_shield", 2),
      fixedMod("helmet_suffix_fire_res", 2),
      fixedMod("helmet_suffix_cold_res", 2),
    ]);
    const fractureCard = getAvailableActions(fourMods, {}, {}, db, prices).available.find(
      (card) => card.action.type === "fracture",
    );
    expect(fractureCard?.available).toBe(true);
    expect(fractureCard?.guide.riskLevel).toBe("irreversible");
  });

  it("全 11 部位冒烟测试：每个底材都能启动制作且每个部位都有预设方向", () => {
    const bases = Object.values(SAMPLE_BASES);
    expect(new Set(bases.map((base) => base.slot))).toEqual(
      new Set([
        "helmet",
        "body_armour",
        "gloves",
        "boots",
        "shield",
        "amulet",
        "ring",
        "belt",
        "bow",
        "wand",
        "two_hand_sword",
      ]),
    );

    bases.forEach((base, index) => {
      const direction = CRAFTING_DIRECTIONS.find((entry) => entry.slot === base.slot);
      expect(direction).toBeDefined();

      const item = createInitialItem(base.id, { ilvl: base.defaultIlvl }, db);
      const actions = getAvailableActions(
        item,
        {},
        { directionId: direction!.id },
        db,
        prices,
      );
      expect(actions.available.length).toBeGreaterThan(0);

      const outcome = applyAction(
        item,
        actions.available[0]!.action,
        {},
        mulberry32(index + 1),
        db,
        prices,
      );
      expect(outcome.item.history).toHaveLength(1);
    });
  });
});
