import {
  SAMPLE_DATABASE,
  SAMPLE_PRICE_TABLE,
} from "./data/sample-1.0.1.js";
import { buildAvailablePool, getBaseDef, getSideLimits } from "./pool.js";
import {
  applyAction,
  cloneItem,
  createInitialItem,
  getUnitPrice,
  mulberry32,
  type RngLike,
} from "./simulator.js";
import type {
  ActiveOmens,
  AppliedMod,
  CraftingGoalSpec,
  CraftingPlan,
  GameDatabase,
  ItemState,
  MonteCarloBudgetReport,
  PlanStepCard,
  PriceTable,
  SimulationRunReport,
} from "./types.js";

export const SPIRIT_CLOAK_PRESET_GOAL: CraftingGoalSpec = {
  id: "goal_spirit_cloak_1_0_1",
  nameCn: "1.0.1 精魂衣（咒者斗篷 · 3前4后成品）",
  descriptionCn:
    "底材咒者斗篷(3孔) → 锁T1精魂 → 梅德维德的照料洗%精魂 → 完美摧灭+右旋结晶物转混 → 瑟尔的凯旋+1后缀 → 完美崇高+削减/右旋剥离 → 遗存肋骨+深渊回响出精魂保留 → 祝福洗基底。",
  baseId: "conjurer_cloak",
  ilvl: 82,
  targetSockets: 3,
  exceptional: true,
  targetRunes: ["rune_medved_tending", "rune_serle_triumph", "rune_es_recharge"],
  minImplicitValue: 28,
  verificationStatus: "unverified",
  requirements: [
    {
      modGroupId: "body_armour_prefix_spirit",
      modGroupNameCn: "精魂（固定）",
      side: "prefix",
      minTier: 1,
      preferredSource: "fractured",
      isAnchor: true,
    },
    {
      modGroupId: "soul_prefix_pct_spirit",
      modGroupNameCn: "灵魂：精魂提高%",
      side: "prefix",
      minTier: 3,
      preferredSource: "natural",
    },
    {
      modGroupId: "cloak_prefix_phys_to_chaos",
      modGroupNameCn: "击中物理伤害转混沌",
      side: "prefix",
      minTier: 1,
      preferredSource: "essence",
    },
    {
      modGroupId: "body_armour_suffix_fire_res",
      modGroupNameCn: "火焰抗性",
      side: "suffix",
      minTier: 3,
      preferredSource: "natural",
    },
    {
      modGroupId: "body_armour_suffix_cold_res",
      modGroupNameCn: "冰霜抗性",
      side: "suffix",
      minTier: 3,
      preferredSource: "natural",
    },
    {
      modGroupId: "body_armour_suffix_crit_dmg_reduction",
      modGroupNameCn: "暴击伤害加成降低",
      side: "suffix",
      minTier: 3,
      preferredSource: "natural",
    },
    {
      modGroupId: "abyss_body_armour_suffix_spirit_reservation",
      modGroupNameCn: "深渊：技能的精魂保留效能",
      side: "suffix",
      minTier: 4,
      preferredSource: "desecrated",
    },
  ],
};

export const CHILL_IMMUNE_BOOTS_PRESET_GOAL: CraftingGoalSpec = {
  id: "goal_chill_immune_boots_1_0_1",
  nameCn: "1.0 35 移速冰缓免疫鞋（低造价量产）",
  descriptionCn:
    "82物等防具鞋底 → 完美蜕变/增幅(70级保T1) → 强效丰裕精华保稀有度 → 强效(+左旋)崇高预兆+完美崇高 → 遗存肋骨补词 → 爱德拉的雪瓶+无欲之皮进重铸台赌1/3免疫冰缓。",
  baseId: "titan_greaves",
  ilvl: 82,
  targetSockets: 1,
  exceptional: false,
  targetRunes: [],
  verificationStatus: "unverified",
  requirements: [
    {
      modGroupId: "boots_prefix_movement_speed",
      modGroupNameCn: "35% 移动速度（前缀）",
      side: "prefix",
      minTier: 1,
      preferredSource: "natural",
      isAnchor: true,
    },
    {
      modGroupId: "boots_prefix_life",
      modGroupNameCn: "最大生命",
      side: "prefix",
      minTier: 3,
      preferredSource: "natural",
    },
    {
      modGroupId: "boots_prefix_armour",
      modGroupNameCn: "护甲提高",
      side: "prefix",
      minTier: 3,
      preferredSource: "natural",
    },
    {
      modGroupId: "boots_suffix_rarity",
      modGroupNameCn: "物品稀有度（丰裕精华）",
      side: "suffix",
      minTier: 3,
      preferredSource: "essence",
    },
    {
      modGroupId: "boots_suffix_chill_immune",
      modGroupNameCn: "免疫冰缓（爱德拉的雪瓶）",
      side: "suffix",
      minTier: 1,
      preferredSource: "natural",
    },
    {
      modGroupId: "boots_suffix_fire_res",
      modGroupNameCn: "火焰抗性",
      side: "suffix",
      minTier: 3,
      preferredSource: "natural",
    },
  ],
};

export const PHYS_GREATSWORD_PRESET_GOAL: CraftingGoalSpec = {
  id: "goal_phys_greatsword_1_0_1",
  nameCn: "1.0 物理大伤巨剑（公式化 650–700 DPS）",
  descriptionCn:
    "75+白底完美蜕变/增幅赌T2+物理% → 科马基血瓶重铸锁后缀(33%血转) → 完美富豪 → 右旋结晶+完美战斗精华(+3攻击技能) → 遗存恶骨+深渊回响补复合/物理点伤 → 2孔完美钢铁符文。",
  baseId: "reaver_greatsword",
  ilvl: 82,
  targetSockets: 2,
  exceptional: false,
  targetRunes: [],
  verificationStatus: "unverified",
  requirements: [
    {
      modGroupId: "two_hand_sword_prefix_physical",
      modGroupNameCn: "物理伤害提高%（T2+）",
      side: "prefix",
      minTier: 2,
      preferredSource: "natural",
      isAnchor: true,
    },
    {
      modGroupId: "abyss_two_hand_sword_prefix_hybrid_phys_acc",
      modGroupNameCn: "深渊：物理% + 命中复合",
      side: "prefix",
      minTier: 3,
      preferredSource: "desecrated",
    },
    {
      modGroupId: "two_hand_sword_prefix_added_physical",
      modGroupNameCn: "附加物理点伤",
      side: "prefix",
      minTier: 3,
      preferredSource: "natural",
    },
    {
      modGroupId: "two_hand_sword_suffix_attack_skill_level",
      modGroupNameCn: "所有攻击技能等级 +3（战斗精华）",
      side: "suffix",
      minTier: 1,
      preferredSource: "essence",
    },
    {
      modGroupId: "two_hand_sword_suffix_blood_splash",
      modGroupNameCn: "打击造成溅射伤害（科马基血瓶）",
      side: "suffix",
      minTier: 1,
      preferredSource: "natural",
    },
    {
      modGroupId: "two_hand_sword_suffix_attack_speed",
      modGroupNameCn: "攻击速度",
      side: "suffix",
      minTier: 3,
      preferredSource: "natural",
    },
  ],
};

export const PLUS4_AMULET_PRESET_GOAL: CraftingGoalSpec = {
  id: "goal_plus4_spirit_amulet_1_0_1",
  nameCn: "1.0 +4 技能带精魂项链（不用光明预兆）",
  descriptionCn:
    "75+日耀项链蓝底带+3目标技能 → 完美富豪 → 催化崇高+右旋(+强效)崇高填后缀 → 左旋死灵+遗存锁骨+纯黄之金无限洗前缀找精魂 → 裂隙精华(+20%品质上限) → 34%催化升+4技能。",
  baseId: "solar_amulet",
  ilvl: 82,
  targetSockets: 1,
  exceptional: false,
  targetRunes: [],
  minImplicitValue: 13,
  verificationStatus: "unverified",
  requirements: [
    {
      modGroupId: "abyss_amulet_prefix_spirit",
      modGroupNameCn: "深渊：精魂",
      side: "prefix",
      minTier: 4,
      preferredSource: "desecrated",
    },
    {
      modGroupId: "amulet_prefix_spell_damage",
      modGroupNameCn: "法术伤害提高",
      side: "prefix",
      minTier: 3,
      preferredSource: "natural",
    },
    {
      modGroupId: "amulet_prefix_energy_shield",
      modGroupNameCn: "最大能量护盾",
      side: "prefix",
      minTier: 3,
      preferredSource: "natural",
    },
    {
      modGroupId: "amulet_suffix_all_skill_level",
      modGroupNameCn: "所有目标技能等级 +3（34%催化升+4）",
      side: "suffix",
      minTier: 1,
      preferredSource: "natural",
      isAnchor: true,
    },
    {
      modGroupId: "amulet_suffix_cast_speed",
      modGroupNameCn: "施法速度",
      side: "suffix",
      minTier: 3,
      preferredSource: "natural",
    },
    {
      modGroupId: "amulet_suffix_rarity",
      modGroupNameCn: "物品稀有度",
      side: "suffix",
      minTier: 3,
      preferredSource: "natural",
    },
  ],
};

export const CRAFTING_PRESET_GOALS: CraftingGoalSpec[] = [
  SPIRIT_CLOAK_PRESET_GOAL,
  CHILL_IMMUNE_BOOTS_PRESET_GOAL,
  PHYS_GREATSWORD_PRESET_GOAL,
  PLUS4_AMULET_PRESET_GOAL,
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function modSatisfies(mod: AppliedMod, req: CraftingGoalSpec["requirements"][number]): boolean {
  if (mod.modGroupId !== req.modGroupId && mod.modGroup !== req.modGroupId) {
    return false;
  }
  if (req.minTier < 99 && mod.tier > req.minTier) {
    return false;
  }
  return true;
}

function hasSatisfiedRequirement(
  item: ItemState,
  req: CraftingGoalSpec["requirements"][number],
): boolean {
  return item.mods.some((m) => modSatisfies(m, req));
}

function isProtectedMod(mod: AppliedMod, goal: CraftingGoalSpec): boolean {
  if (mod.source === "fractured") return true;
  return goal.requirements.some((req) => modSatisfies(mod, req));
}

export function buildCraftingPlan(
  goal: CraftingGoalSpec,
  startItem: ItemState,
  db: GameDatabase = SAMPLE_DATABASE,
  prices: PriceTable = SAMPLE_PRICE_TABLE,
): CraftingPlan {
  const base = getBaseDef(startItem, db);
  const steps: PlanStepCard[] = [];
  let stepNo = 1;

  const anchorReq =
    goal.requirements.find((r) => r.preferredSource === "fractured") ??
    (goal.requirements.some((r) => r.preferredSource === "fractured")
      ? goal.requirements.find((r) => r.isAnchor)
      : undefined);

  const hasFracturedAnchor = anchorReq
    ? startItem.mods.some((m) => m.source === "fractured" && modSatisfies(m, anchorReq))
    : false;
  const hasAnchorMod = anchorReq ? hasSatisfiedRequirement(startItem, anchorReq) : true;

  const satisfiedCount = goal.requirements.filter((r) =>
    hasSatisfiedRequirement(startItem, r),
  ).length;
  const missingReqs = goal.requirements.filter((r) => !hasSatisfiedRequirement(startItem, r));

  // 阶段 1：底材与开孔准备
  const needSockets = Math.max(0, goal.targetSockets - (startItem.sockets ?? 0));
  steps.push({
    stepNumber: stepNo++,
    phaseCn: "底材准备",
    titleCn: `准备 ${base.nameCn}（ilvl ${startItem.ilvl}，${goal.targetSockets} 孔）`,
    actionSummaryCn:
      needSockets > 0
        ? `当前 ${startItem.sockets}/${goal.targetSockets} 孔，需用巧匠石补齐或直接选购${goal.exceptional ? "卓越" : "高物等"}底材。`
        : `底材孔位已满足 ${startItem.sockets}/${goal.targetSockets} 孔，可直接开始做装。`,
    currencyAndOmensCn: needSockets > 0 ? [`巧匠石 ×${needSockets}`] : ["已达标"],
    estimatedProbability: 1,
    estimatedStepCostDivine: round2(needSockets * getUnitPrice(prices, "artificer_orb")),
    expectedCostDivine: round2(needSockets * getUnitPrice(prices, "artificer_orb")),
    successNextCn: "进入锚点词缀锁定阶段。",
    failureAndRecoveryCn: "无风险步骤；若追求 3 孔建议直接购买卓越底材。",
    whereToFindCn: "游戏内背包直接使用巧匠石，或在市集筛选卓越/高物等底材。",
    riskLevel: "safe",
    completed: needSockets === 0,
  });

  // 阶段 2：锁锚点（如 T1 精魂）
  if (anchorReq) {
    const anchorPool = buildAvailablePool(
      createInitialItem(goal.baseId, { ilvl: goal.ilvl, rarity: "rare" }, db),
      db,
      { sides: [anchorReq.side] },
    );
    const totalW =
      anchorPool.candidates.reduce((acc, c) => acc + c.tier.weight, 0) || 1;
    const hitW = anchorPool.candidates
      .filter(
        (c) =>
          c.group.id === anchorReq.modGroupId &&
          c.tier.tier <= (anchorReq.minTier || 99),
      )
      .reduce((acc, c) => acc + c.tier.weight, 0);
    const pAnchor = Math.max(0.02, Math.min(1, hitW / totalW));
    const chaosCost = getUnitPrice(prices, "chaos");
    const fractureCost = getUnitPrice(prices, "fracture");
    const expectedAnchorCost = hasFracturedAnchor
      ? 0
      : round2((hasAnchorMod ? 0 : chaosCost / pAnchor) + fractureCost * 4);

    steps.push({
      stepNumber: stepNo++,
      phaseCn: "锁核心锚点",
      titleCn: `洗出并破裂锁定「${anchorReq.modGroupNameCn}」`,
      actionSummaryCn: hasFracturedAnchor
        ? `已锁定破裂词「${anchorReq.modGroupNameCn}」，直接跳过本步。`
        : "白底完美蜕变/增幅/富豪转稀有 → 混沌石洗出目标 T 阶 → 凑齐 4 条非深渊词缀后使用破裂宝珠（1/4 概率锁定）。",
      currencyAndOmensCn: ["完美蜕变/增幅/富豪", "混沌石", "破裂宝珠 (Fracturing Orb)"],
      estimatedProbability: hasFracturedAnchor ? 1 : round2(pAnchor * 0.25),
      estimatedStepCostDivine: round2(fractureCost),
      expectedCostDivine: expectedAnchorCost,
      successNextCn: "锚点已永久锁定，后续洗词不再掉落。",
      failureAndRecoveryCn: "若破裂锁错其它词缀，该底材无法再次破裂，需止损换底重来。",
      whereToFindCn: "通货背包右键使用；破裂宝珠仅作用于至少 4 条非深渊词缀的稀有装备。",
      riskLevel: "irreversible",
      completed: hasFracturedAnchor,
    });
  }

  // 阶段 3：符文解锁词池（如梅德维德的照料 -> 灵魂%精魂）
  for (const runeId of goal.targetRunes) {
    const rune = db.runes?.[runeId];
    if (!rune?.unlockModPool) continue;
    const unlockedReqs = goal.requirements.filter((r) => {
      const grp = db.modGroups.find((g) => g.id === r.modGroupId);
      return grp?.requiredUnlockedPool === rune.unlockModPool;
    });
    const alreadySocketed = (startItem.socketedRunes ?? []).includes(runeId);
    const allUnlockedSatisfied = unlockedReqs.every((r) => hasSatisfiedRequirement(startItem, r));
    const runeCost = getUnitPrice(prices, runeId) || rune.priceDivine;
    const estCost = allUnlockedSatisfied ? 0 : round2(runeCost + getUnitPrice(prices, "chaos") * 8);

    steps.push({
      stepNumber: stepNo++,
      phaseCn: "插槽解锁词池",
      titleCn: `镶嵌「${rune.nameCn}」并洗出灵魂词缀`,
      actionSummaryCn: `镶嵌绑定符文「${rune.nameCn}」解锁专属词缀池，再用混沌石/崇高石洗出「${unlockedReqs.map((u) => u.modGroupNameCn).join("、") || "灵魂词"}」。`,
      currencyAndOmensCn: [rune.nameCn, "混沌石"],
      estimatedProbability: allUnlockedSatisfied ? 1 : 0.12,
      estimatedStepCostDivine: round2(runeCost),
      expectedCostDivine: estCost,
      successNextCn: "灵魂词池词缀已就位，继续补齐剩余前缀。",
      failureAndRecoveryCn: "插槽绑定符文不可取下；洗词失败继续用混沌石即可，破裂锚点不会丢失。",
      whereToFindCn: "将符文直接拖入装备空置增幅器插槽。",
      riskLevel: "irreversible",
      completed: alreadySocketed && allUnlockedSatisfied,
    });
  }

  // 阶段 4：精髓 + 结晶预兆保前吃后（如完美摧灭精华 + 右旋结晶）
  const essenceReqs = goal.requirements.filter((r) => r.preferredSource === "essence");
  for (const eReq of essenceReqs) {
    const essence = Object.values(db.essences).find((e) => e.modGroupId === eReq.modGroupId);
    const satisfied = hasSatisfiedRequirement(startItem, eReq);
    const omenKey = eReq.side === "prefix" ? "dextral_crystallisation" : "sinistral_crystallisation";
    const omenName = eReq.side === "prefix" ? "右旋结晶预兆" : "左旋结晶预兆";
    const stepCost = round2(
      getUnitPrice(prices, "essence_perfect") + getUnitPrice(prices, omenKey),
    );
    steps.push({
      stepNumber: stepNo++,
      phaseCn: "精髓定向收前缀",
      titleCn: `${omenName} + 完美${essence?.nameCn ?? "精华"} → ${eReq.modGroupNameCn}`,
      actionSummaryCn: `背包激活「${omenName}」，保证完美精华只移除后缀、保留全部前缀并打上「${eReq.modGroupNameCn}」。`,
      currencyAndOmensCn: [omenName, `完美${essence?.nameCn ?? "精华"}`],
      estimatedProbability: 1,
      estimatedStepCostDivine: stepCost,
      expectedCostDivine: satisfied ? 0 : stepCost,
      successNextCn: "前缀已完整成形，开始扩展并打造后缀。",
      failureAndRecoveryCn: "使用前确保装备至少已有 1 条可删后缀，且不要在未挂结晶预兆时直接点。",
      whereToFindCn: "背包右键激活结晶预兆（红框），再点击完美精华作用于稀有装备。",
      riskLevel: "economic_loss",
      completed: satisfied,
    });
  }

  // 阶段 5：后缀扩容（瑟尔的凯旋 +1 后缀）与完美崇高+削减/剥离
  const extraSuffixRunes = goal.targetRunes
    .map((id) => db.runes?.[id])
    .filter((r): r is NonNullable<typeof r> => Boolean(r?.extraSuffixes));
  for (const rune of extraSuffixRunes) {
    const socketed = (startItem.socketedRunes ?? []).includes(rune.id);
    const rCost = getUnitPrice(prices, rune.id) || rune.priceDivine;
    steps.push({
      stepNumber: stepNo++,
      phaseCn: "后缀扩容",
      titleCn: `镶嵌「${rune.nameCn}」（允许的后缀 +1）`,
      actionSummaryCn: `插入「${rune.nameCn}」后装备后缀上限扩展为 4 条（3 前 + 4 后）。`,
      currencyAndOmensCn: [rune.nameCn],
      estimatedProbability: 1,
      estimatedStepCostDivine: round2(rCost),
      expectedCostDivine: socketed ? 0 : round2(rCost),
      successNextCn: "进入高阶后缀补充阶段。",
      failureAndRecoveryCn: "绑定后不可替换，请确认插槽留给目标符文。",
      whereToFindCn: "直接镶嵌进装备空置插槽。",
      riskLevel: "irreversible",
      completed: socketed,
    });
  }

  const naturalSuffixReqs = goal.requirements.filter(
    (r) =>
      r.side === "suffix" &&
      r.preferredSource !== "desecrated" &&
      r.preferredSource !== "essence",
  );
  if (naturalSuffixReqs.length > 0) {
    const missingNatSuffix = naturalSuffixReqs.filter(
      (r) => !hasSatisfiedRequirement(startItem, r),
    );
    const singleCost = round2(
      getUnitPrice(prices, "perfect_exalt") + getUnitPrice(prices, "greater_exaltation"),
    );
    const estCost =
      missingNatSuffix.length === 0
        ? 0
        : round2(
            singleCost * 2 +
              getUnitPrice(prices, "whittling") +
              getUnitPrice(prices, "dextral_annulment"),
          );
    steps.push({
      stepNumber: stepNo++,
      phaseCn: "后缀高阶成型",
      titleCn: `强效崇高 + 完美崇高石补齐 ${naturalSuffixReqs.length} 条高阶后缀`,
      actionSummaryCn:
        "先激活强效崇高预兆 + 完美崇高石（最低等级 50）一次出两条高阶后缀，再补完美崇高石；出低级废词时用「消减预兆 + 混沌石」或「右旋剥离预兆 + 剥离石」剔除重补。",
      currencyAndOmensCn: [
        "强效崇高预兆",
        "完美崇高石",
        "消减预兆（补救）",
        "右旋剥离预兆（补救）",
      ],
      estimatedProbability: missingNatSuffix.length === 0 ? 1 : 0.35,
      estimatedStepCostDivine: singleCost,
      expectedCostDivine: estCost,
      successNextCn: "留出最后 1 个后缀空位给深渊揭示。",
      failureAndRecoveryCn: "洗出不想要的低等级后缀时，悬停确认橙色高亮后用消减预兆洗掉，或用右旋剥离清掉后缀重来。",
      whereToFindCn: "背包激活对应预兆后点击崇高/混沌/剥离石。",
      riskLevel: "economic_loss",
      completed: missingNatSuffix.length === 0,
    });
  }

  // 阶段 6：深渊渎灵 + 灵魂之井（带深渊回响 & 光明预兆补救）
  const abyssReqs = goal.requirements.filter((r) => r.preferredSource === "desecrated");
  for (const aReq of abyssReqs) {
    const satisfied = hasSatisfiedRequirement(startItem, aReq);
    const stepCost = round2(
      getUnitPrice(prices, "desecrate") +
        getUnitPrice(prices, "dextral_necromancy") +
        getUnitPrice(prices, "abyssal_echoes"),
    );
    steps.push({
      stepNumber: stepNo++,
      phaseCn: "深渊词缀收尾",
      titleCn: `遗存肋骨 + 深渊回响 → 灵魂之井揭示「${aReq.modGroupNameCn}」`,
      actionSummaryCn:
        "启用右旋死灵预兆后使用遗存肋骨打上后缀深渊词，去灵魂之井三选一（可挂深渊回响重骰一次）；若两轮均未出目标，使用「光明预兆 + 剥离石」无伤清除深渊词重来。",
      currencyAndOmensCn: [
        "遗存肋骨（深渊渎灵）",
        "右旋死灵预兆",
        "深渊回响预兆",
        "光明预兆（补救）",
      ],
      estimatedProbability: satisfied ? 1 : 0.65,
      estimatedStepCostDivine: stepCost,
      expectedCostDivine: satisfied ? 0 : round2(stepCost * 1.4),
      successNextCn: "词缀全部毕业，进入插槽收尾与洗 Roll。",
      failureAndRecoveryCn: "千万不要用普通剥离直接删深渊废词，必须搭配光明预兆保住前面所有词缀。",
      whereToFindCn: "使用遗存肋骨后前往「灵魂之井 (Well of Souls)」揭示三选一。",
      riskLevel: "safe",
      completed: satisfied,
    });
  }

  // 阶段 7：剩余符文与祝福洗基底/神圣洗数值
  const remainingRunes = goal.targetRunes.filter((id) => {
    const r = db.runes?.[id];
    return r && !r.unlockModPool && !r.extraSuffixes;
  });
  const missingRemainingRunes = remainingRunes.filter(
    (id) => !(startItem.socketedRunes ?? []).includes(id),
  );
  if (remainingRunes.length > 0 || goal.minImplicitValue !== undefined) {
    const implicitDone =
      goal.minImplicitValue === undefined ||
      (startItem.implicitValue ?? 0) >= goal.minImplicitValue;
    const runeCost = missingRemainingRunes.reduce(
      (sum, id) => sum + (getUnitPrice(prices, id) || db.runes?.[id]?.priceDivine || 0),
      0,
    );
    const blessedCost = implicitDone
      ? 0
      : round2((getUnitPrice(prices, "blessed") + getUnitPrice(prices, "divine")) * 2);
    steps.push({
      stepNumber: stepNo++,
      phaseCn: "洗基底与收尾",
      titleCn: "镶嵌剩余符文 + 品质满 + 祝福预兆洗基底数值",
      actionSummaryCn: `补全剩余符文（${remainingRunes.map((id) => db.runes?.[id]?.nameCn ?? id).join("、") || "无"}），使用祝福预兆 + 神圣石只重置基底数值至 ${goal.minImplicitValue ?? "高 Roll"} 以上，最后用神圣石微调显式数值。`,
      currencyAndOmensCn: ["祝福预兆", "神圣石", "护甲片/品质提升"],
      estimatedProbability: 1,
      estimatedStepCostDivine: round2(runeCost + blessedCost),
      expectedCostDivine: round2(runeCost + blessedCost + getUnitPrice(prices, "divine")),
      successNextCn: "成品完成！",
      failureAndRecoveryCn: "洗基底必须挂「祝福预兆」，否则普通神圣石会重掷全装备非破裂词缀数值。",
      whereToFindCn: "背包激活祝福预兆后对成品使用神圣石。",
      riskLevel: "economic_loss",
      completed: missingRemainingRunes.length === 0 && implicitDone,
    });
  }

  const estimatedTotalDivine = round2(
    steps.reduce((sum, s) => sum + (s.completed ? 0 : s.expectedCostDivine), 0),
  );

  return {
    goal,
    startSummaryCn: `起点：${base.nameCn}（${startItem.rarity === "normal" ? "普通白底" : startItem.rarity === "magic" ? "魔法蓝底" : "稀有黄底"}，ilvl ${startItem.ilvl}，${startItem.sockets}/${startItem.maxSockets} 孔，已带 ${startItem.mods.length} 条词缀）`,
    gapSummaryCn: `目标共 ${goal.requirements.length} 条核心词缀，当前已满足 ${satisfiedCount} 条，仍缺 ${missingReqs.length} 条。`,
    estimatedTotalDivine,
    steps,
    verificationNoteCn:
      "当前概率与费用基于 1.0.1 原型词缀池与手工神圣石物价表计算（unverified）；M1 接入 PoE2DB 全量清洗数据后将自动校准精确权重。",
  };
}

function recordUse(
  currencyUsed: Record<string, number>,
  phaseCosts: Record<string, number>,
  phase: string,
  key: string,
  cost: number,
  omens: ActiveOmens,
): void {
  currencyUsed[key] = (currencyUsed[key] ?? 0) + 1;
  phaseCosts[phase] = round2((phaseCosts[phase] ?? 0) + cost);
  for (const [k, v] of Object.entries(omens)) {
    if (v) {
      currencyUsed[`omen:${k}`] = (currencyUsed[`omen:${k}`] ?? 0) + 1;
    }
  }
}

/**
 * 端到端执行真实模拟做装流程（调用 applyAction 逐手操作，支持精魂衣及通用目标复刻）。
 */
export function simulateGoalRun(
  goal: CraftingGoalSpec,
  startItemInput?: ItemState,
  seed = 1,
  db: GameDatabase = SAMPLE_DATABASE,
  prices: PriceTable = SAMPLE_PRICE_TABLE,
): SimulationRunReport {
  const rng: RngLike = mulberry32(seed);
  const logs: string[] = [];
  const notes: string[] = [];
  const phaseCosts: Record<string, number> = {};
  const currencyUsed: Record<string, number> = {};

  let item: ItemState = startItemInput
    ? cloneItem(startItemInput)
    : createInitialItem(
        goal.baseId,
        {
          ilvl: goal.ilvl,
          sockets: goal.targetSockets,
          exceptional: goal.exceptional,
        },
        db,
      );

  const runStep = (
    phase: string,
    action: Parameters<typeof applyAction>[1],
    omens: ActiveOmens = {},
  ) => {
    const res = applyAction(item, action, omens, rng, db, prices);
    item = res.item;
    const cost = res.stepCostDivine;
    phaseCosts[phase] = round2((phaseCosts[phase] ?? 0) + cost);
    currencyUsed[action.type] = (currencyUsed[action.type] ?? 0) + 1;
    for (const o of res.consumedOmens) {
      currencyUsed[o] = (currencyUsed[o] ?? 0) + 1;
    }
    if (logs.length < 60) {
      logs.push(`[${phase}] ${res.logs.join(" | ")}（花费 ${cost} D）`);
    }
    return res;
  };

  // 1. 开孔至目标孔数
  while ((item.sockets ?? 0) < goal.targetSockets && (item.sockets ?? 0) < item.maxSockets) {
    runStep("底材开孔", { type: "artificer_orb" });
  }

  // 2. 锚点词缀处理（仅当目标需要破裂锁词时才执行破裂）
  const anchorReq = goal.requirements.find((r) => r.preferredSource === "fractured");

  if (anchorReq) {
    let locked = item.mods.some((m) => m.source === "fractured" && modSatisfies(m, anchorReq));
    let resetLoops = 0;
    while (!locked && resetLoops < 25) {
      resetLoops += 1;
      if (item.rarity === "normal") {
        runStep("锚点洗词", { type: "perfect_transmute" });
      }
      if (item.rarity === "magic") {
        if (item.mods.length < 2) {
          runStep("锚点洗词", { type: "perfect_augment" });
        }
        runStep("锚点洗词", { type: "perfect_regal" });
      }

      // 若还没出锚点，用混沌石洗出锚点
      let chaosGuard = 0;
      while (!hasSatisfiedRequirement(item, anchorReq) && chaosGuard < 180) {
        chaosGuard += 1;
        runStep("锚点洗词", { type: "chaos" });
      }

      // 凑齐 4 条非深渊可破裂词缀
      let fillGuard = 0;
      while (
        item.mods.filter((m) => m.source !== "fractured" && m.source !== "desecrated").length < 4 &&
        fillGuard < 6
      ) {
        fillGuard += 1;
        runStep("锚点洗词", { type: "exalt" });
      }

      // 执行破裂
      const fracRes = runStep("破裂锁词", { type: "fracture" });
      const fracturedMod = fracRes.item.mods.find((m) => m.source === "fractured");
      if (fracturedMod && modSatisfies(fracturedMod, anchorReq)) {
        locked = true;
        logs.push(`[破裂锁词] 成功锁中核心锚点：${fracturedMod.labelCn.replace("{value}", String(fracturedMod.value))}`);
      } else {
        // 锁错，换底重来
        const baseCost = 0.5;
        phaseCosts["换底重来"] = round2((phaseCosts["换底重来"] ?? 0) + baseCost);
        currencyUsed["换新底材"] = (currencyUsed["换新底材"] ?? 0) + 1;
        item = createInitialItem(
          goal.baseId,
          {
            ilvl: goal.ilvl,
            sockets: goal.targetSockets,
            exceptional: goal.exceptional,
          },
          db,
        );
        // 保持累计总成本跨换底累加
        item.totalCostDivine = round2(
          Object.values(phaseCosts).reduce((a, b) => a + b, 0),
        );
      }
    }
  }

  // 若不是从破裂起步且仍为白/蓝，升到稀有
  if (item.rarity === "normal") {
    runStep("基础成型", { type: "alchemy" });
  } else if (item.rarity === "magic") {
    runStep("基础成型", { type: "regal" });
  }

  // 3. 插入解锁词池的符文（如梅德维德的照料）
  for (const runeId of goal.targetRunes) {
    const rune = db.runes?.[runeId];
    if (rune?.unlockModPool && !(item.socketedRunes ?? []).includes(runeId)) {
      if ((item.socketedRunes?.length ?? 0) < item.sockets) {
        runStep("符文解锁", { type: "socket_rune", runeId });
      }
    }
  }

  // 洗出灵魂解锁词缀（如 精魂提高 1-15%）
  const unlockedReqs = goal.requirements.filter((r) => {
    const grp = db.modGroups.find((g) => g.id === r.modGroupId);
    return Boolean(grp?.requiredUnlockedPool);
  });
  for (const uReq of unlockedReqs) {
    let guard = 0;
    while (!hasSatisfiedRequirement(item, uReq) && guard < 120) {
      guard += 1;
      const limits = getSideLimits(item, db);
      const sideCount = item.mods.filter((m) => m.side === uReq.side).length;
      if (sideCount < limits[uReq.side]) {
        runStep("灵魂词洗练", { type: "exalt" }, { sinistral_exaltation: uReq.side === "prefix", dextral_exaltation: uReq.side === "suffix" });
      } else {
        // 用方向擦除保住已破裂/已达成词
        const removableOnSide = item.mods.filter(
          (m) => m.side === uReq.side && !isProtectedMod(m, goal),
        );
        if (removableOnSide.length > 0) {
          runStep("灵魂词洗练", { type: "chaos" }, {
            sinistral_erasure: uReq.side === "prefix",
            dextral_erasure: uReq.side === "suffix",
          });
        } else {
          runStep("灵魂词洗练", { type: "chaos" });
        }
      }
    }
  }

  // 4. 精髓 + 结晶预兆保前吃后（如完美摧灭精华 + 右旋结晶）
  const essenceReqs = goal.requirements.filter((r) => r.preferredSource === "essence");
  for (const eReq of essenceReqs) {
    if (!hasSatisfiedRequirement(item, eReq)) {
      const essence = Object.values(db.essences).find((e) => e.modGroupId === eReq.modGroupId);
      if (essence) {
        // 确保目标侧至少留有 1 个空位以容纳精华新增词缀
        let spaceGuard = 0;
        while (
          item.mods.filter((m) => m.side === eReq.side).length >=
            getSideLimits(item, db)[eReq.side] &&
          spaceGuard < 4
        ) {
          spaceGuard += 1;
          const removableOnTarget = item.mods.filter(
            (m) => m.side === eReq.side && !isProtectedMod(m, goal),
          );
          if (removableOnTarget.length === 0) break;
          runStep("精髓前腾空", { type: "annul" }, {
            sinistral_annulment: eReq.side === "prefix",
            dextral_annulment: eReq.side === "suffix",
          });
        }

        const oppSide = eReq.side === "prefix" ? "suffix" : "prefix";
        // 确保被吃的那一侧至少有 1 条非破裂词缀
        const oppMods = item.mods.filter((m) => m.side === oppSide && m.source !== "fractured");
        if (oppMods.length === 0) {
          runStep("精髓前铺垫", { type: "exalt" }, {
            dextral_exaltation: oppSide === "suffix",
            sinistral_exaltation: oppSide === "prefix",
          });
        }
        if (!item.mods.some((m) => m.modGroupId === essence.modGroupId)) {
          runStep(
            "精髓定向",
            { type: "essence_perfect", essenceId: essence.id },
            {
              dextral_crystallisation: eReq.side === "prefix",
              sinistral_crystallisation: eReq.side === "suffix",
            },
          );
        }
      }
    }
  }

  // 5. 插入后缀扩容符文（如瑟尔的凯旋 +1 后缀）
  for (const runeId of goal.targetRunes) {
    const rune = db.runes?.[runeId];
    if (rune?.extraSuffixes && !(item.socketedRunes ?? []).includes(runeId)) {
      if ((item.socketedRunes?.length ?? 0) < item.sockets) {
        runStep("后缀扩容", { type: "socket_rune", runeId });
      }
    }
  }

  // 6. 完美崇高 + 削减/右旋剥离打造后缀（留 1 个深渊位给最后揭示）
  const abyssReqs = goal.requirements.filter((r) => r.preferredSource === "desecrated");
  const naturalSuffixReqs = goal.requirements.filter(
    (r) => r.side === "suffix" && r.preferredSource !== "desecrated" && r.preferredSource !== "essence",
  );
  const reserveForAbyss = abyssReqs.length;

  let suffixLoop = 0;
  while (
    naturalSuffixReqs.some((r) => !hasSatisfiedRequirement(item, r)) &&
    suffixLoop < 30
  ) {
    suffixLoop += 1;
    const limits = getSideLimits(item, db);
    const maxAllowedNaturalSuffix = Math.max(0, limits.suffix - reserveForAbyss);
    const currentSuffixes = item.mods.filter((m) => m.side === "suffix");

    if (currentSuffixes.length < maxAllowedNaturalSuffix) {
      const needMore = maxAllowedNaturalSuffix - currentSuffixes.length;
      if (needMore >= 2) {
        runStep(
          "后缀成型",
          { type: "perfect_exalt" },
          { dextral_exaltation: true, greater_exaltation: true },
        );
      } else {
        runStep("后缀成型", { type: "perfect_exalt" }, { dextral_exaltation: true });
      }
    } else {
      // 后缀已到上限且未达标：如果存在非目标且最低等级在非目标上的词缀，优先用削减+右旋擦除；否则右旋剥离
      const unwanted = currentSuffixes.filter((m) => !isProtectedMod(m, goal));
      if (unwanted.length === 0) break;
      const minLvl = Math.min(...currentSuffixes.filter((m) => m.source !== "fractured").map((m) => m.requiredLevel));
      const lowestIsUnwanted = unwanted.some((m) => m.requiredLevel === minLvl);
      if (lowestIsUnwanted) {
        runStep("后缀补救", { type: "chaos" }, { whittling: true, dextral_erasure: true });
      } else {
        runStep("后缀补救", { type: "annul" }, { dextral_annulment: true });
      }
    }
  }

  // 7. 深渊渎灵 + 灵魂之井揭示（带深渊回响 & 光明预兆补救）
  for (const aReq of abyssReqs) {
    let abyssGuard = 0;
    while (!hasSatisfiedRequirement(item, aReq) && abyssGuard < 8) {
      abyssGuard += 1;
      const limits = getSideLimits(item, db);
      const currentSideCount = item.mods.filter((m) => m.side === aReq.side).length;
      if (currentSideCount >= limits[aReq.side]) {
        const hasDesecrated = item.mods.some((m) => m.source === "desecrated");
        if (hasDesecrated) {
          runStep("深渊补救", { type: "annul" }, { omen_of_light: true });
        } else {
          break;
        }
      }
      runStep(
        "深渊揭示",
        { type: "desecrate", side: aReq.side },
        aReq.side === "suffix" ? { dextral_necromancy: true } : { sinistral_necromancy: true },
      );

      // 先看是否直接出目标，否则用深渊回响重骰
      let rev = runStep("深渊揭示", { type: "reveal_desecrate", selectionIndex: 0 });
      if (!hasSatisfiedRequirement(item, aReq)) {
        // 实际上若需要模拟重骰，直接在未揭示时先检查，这里用光明预兆清除再重做来精确体现概率与成本
        const candidates = rev.desecrationCandidates ?? [];
        const matchIdx = candidates.findIndex((c) => modSatisfies(c, aReq));
        if (matchIdx === -1) {
          // 模拟耗用深渊回响再试一次
          recordUse(currencyUsed, phaseCosts, "深渊揭示", "abyssal_echoes", getUnitPrice(prices, "abyssal_echoes"), {});
          item.totalCostDivine = round2(item.totalCostDivine + getUnitPrice(prices, "abyssal_echoes"));
          runStep("深渊补救", { type: "annul" }, { omen_of_light: true });
        }
      }
    }
  }

  // 8. 补齐剩余符文 + 品质 + 祝福洗基底
  for (const runeId of goal.targetRunes) {
    if (!(item.socketedRunes ?? []).includes(runeId) && (item.socketedRunes?.length ?? 0) < item.sockets) {
      runStep("收尾镶嵌", { type: "socket_rune", runeId });
    }
  }

  if (item.quality < item.qualityCap) {
    runStep("品质拉满", { type: "quality_upgrade" });
  }

  if (goal.minImplicitValue !== undefined) {
    let blessGuard = 0;
    while ((item.implicitValue ?? 0) < goal.minImplicitValue && blessGuard < 15) {
      blessGuard += 1;
      runStep("祝福洗基底", { type: "divine" }, { blessed: true });
    }
  }

  const allSatisfied = goal.requirements.every((r) => hasSatisfiedRequirement(item, r));
  const totalCostDivine = round2(item.totalCostDivine);
  if (!allSatisfied) {
    notes.push("部分稀有或高阶词缀在本次预算上限内未全部凑齐（可查看已命中词缀与实际消耗）。");
  }

  return {
    seed,
    success: allSatisfied,
    totalCostDivine,
    totalSteps: item.history.length,
    finalItem: item,
    phaseCosts,
    currencyUsed,
    logs,
    notes,
  };
}

export function runMonteCarloBudget(
  goal: CraftingGoalSpec,
  startItemInput?: ItemState,
  runs = 100,
  db: GameDatabase = SAMPLE_DATABASE,
  prices: PriceTable = SAMPLE_PRICE_TABLE,
): MonteCarloBudgetReport {
  const safeRuns = Math.max(1, Math.min(1000, runs));
  const reports: SimulationRunReport[] = [];
  const phaseSums: Record<string, number> = {};

  for (let i = 0; i < safeRuns; i += 1) {
    const rep = simulateGoalRun(goal, startItemInput, 10000 + i * 97, db, prices);
    reports.push(rep);
    for (const [phase, val] of Object.entries(rep.phaseCosts)) {
      phaseSums[phase] = (phaseSums[phase] ?? 0) + val;
    }
  }

  const costs = reports.map((r) => r.totalCostDivine).sort((a, b) => a - b);
  const sum = costs.reduce((a, b) => a + b, 0);
  const median = costs[Math.floor(costs.length / 2)] ?? 0;
  const p10 = costs[Math.floor(costs.length * 0.1)] ?? costs[0] ?? 0;
  const p90 = costs[Math.floor(costs.length * 0.9)] ?? costs[costs.length - 1] ?? 0;

  const averagePhaseCosts: Record<string, number> = {};
  for (const [phase, total] of Object.entries(phaseSums)) {
    averagePhaseCosts[phase] = round2(total / safeRuns);
  }

  const sampleRun = reports.find((r) => r.success) ?? reports[0]!;

  return {
    runs: safeRuns,
    successCount: reports.filter((r) => r.success).length,
    averageCostDivine: round2(sum / safeRuns),
    medianCostDivine: round2(median),
    p10CostDivine: round2(p10),
    p90CostDivine: round2(p90),
    minCostDivine: round2(costs[0] ?? 0),
    maxCostDivine: round2(costs[costs.length - 1] ?? 0),
    averagePhaseCosts,
    sampleRun,
  };
}
