import { SAMPLE_DATABASE } from "./data/sample-1.0.1.js";
import {
  buildAvailablePool,
  getSideLimits,
  getWhittlingCandidates,
  groupPoolCandidates,
  type AvailablePool,
  type PoolOptions,
} from "./pool.js";
import {
  ACTION_NAMES_CN,
  calculateStepCost,
  cloneItem,
  CraftingError,
  planOmenUsage,
  type OmenPlan,
} from "./simulator.js";
import type {
  ActiveOmens,
  AffixSide,
  AppliedMod,
  CraftingAction,
  CraftingActionType,
  GameDatabase,
  ItemRarity,
  ItemState,
  ModGroupDef,
  ModTierDef,
  PoolExclusion,
  PoolSummary,
  PriceTable,
  RiskLevel,
  StepOddsReport,
  TargetSpec,
} from "./types.js";

function clampProbability(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function groupMatches(group: Pick<ModGroupDef, "id" | "modGroup">, target: TargetSpec): boolean {
  return group.id === target.modGroupId || group.modGroup === target.modGroupId;
}

function sideMatches(side: AffixSide, target: TargetSpec): boolean {
  return target.side === undefined || target.side === side;
}

export function tierHitFraction(group: ModGroupDef, tier: ModTierDef, target: TargetSpec): number {
  if (!groupMatches(group, target) || !sideMatches(group.side, target)) {
    return 0;
  }
  if (target.type === "has_mod") {
    return 1;
  }
  if (target.type === "min_tier") {
    return tier.tier <= target.minTier ? 1 : 0;
  }
  if (!Number.isFinite(target.minValue)) {
    return 0;
  }
  if (target.minValue <= tier.min) {
    return 1;
  }
  if (target.minValue > tier.max) {
    return 0;
  }
  return (tier.max - target.minValue + 1) / (tier.max - tier.min + 1);
}

export function appliedModSatisfiesTarget(mod: AppliedMod, target: TargetSpec): boolean {
  if (mod.revealed === false) {
    return false;
  }
  if (mod.modGroupId !== target.modGroupId && mod.modGroup !== target.modGroupId) {
    return false;
  }
  if (!sideMatches(mod.side, target)) {
    return false;
  }
  if (target.type === "has_mod") {
    return true;
  }
  if (target.type === "min_tier") {
    return mod.tier <= target.minTier;
  }
  return mod.value >= target.minValue;
}

export function itemMeetsTarget(item: ItemState, target: TargetSpec): boolean {
  return item.mods.some((mod) => appliedModSatisfiesTarget(mod, target));
}

function compactExcludedReasons(exclusions: PoolExclusion[]): string[] {
  const counts = new Map<string, number>();
  for (const exclusion of exclusions) {
    counts.set(exclusion.reason, (counts.get(exclusion.reason) ?? 0) + 1);
  }
  return [...counts.entries()].map(([reason, count]) => `${reason} ×${count}`);
}

function summarizePool(
  pool: AvailablePool,
  numeratorWeight: number,
  formula: string,
  notes: string[] = [],
): PoolSummary {
  return {
    numeratorWeight,
    denominatorWeight: pool.denominatorWeight,
    eligibleGroups: pool.eligibleGroups,
    eligibleTiers: pool.eligibleTiers,
    excludedReasons: compactExcludedReasons(pool.exclusions),
    excluded: pool.exclusions,
    formula,
    notes,
  };
}

function emptySummary(
  formula: string,
  notes: string[] = [],
  numeratorWeight = 0,
  denominatorWeight = 0,
  exclusions: PoolExclusion[] = [],
): PoolSummary {
  return {
    numeratorWeight,
    denominatorWeight,
    eligibleGroups: 0,
    eligibleTiers: 0,
    excludedReasons: compactExcludedReasons(exclusions),
    excluded: exclusions,
    formula,
    notes,
  };
}

function initialNumeratorWeight(pool: AvailablePool, target: TargetSpec): number {
  return pool.candidates.reduce(
    (sum, candidate) =>
      sum + candidate.weight * tierHitFraction(candidate.group, candidate.tier, target),
    0,
  );
}

interface WeightedGroup {
  id: string;
  side: AffixSide;
  totalWeight: number;
  hitWeight: number;
}

function buildWeightedGroups(pool: AvailablePool, target: TargetSpec): WeightedGroup[] {
  const grouped = groupPoolCandidates(pool.candidates);
  const groups: WeightedGroup[] = [];
  for (const [id, candidates] of grouped.entries()) {
    const first = candidates[0];
    if (!first) {
      continue;
    }
    groups.push({
      id,
      side: first.side,
      totalWeight: candidates.reduce((sum, candidate) => sum + candidate.weight, 0),
      hitWeight: candidates.reduce(
        (sum, candidate) =>
          sum + candidate.weight * tierHitFraction(candidate.group, candidate.tier, target),
        0,
      ),
    });
  }
  return groups;
}

function exactAtLeastOneWithCapacity(
  groups: WeightedGroup[],
  caps: Record<AffixSide, number>,
  draws: number,
  memo = new Map<string, number>(),
): number {
  if (draws <= 0) {
    return 0;
  }
  const available = groups.filter((group) => caps[group.side] > 0);
  const totalWeight = available.reduce((sum, group) => sum + group.totalWeight, 0);
  if (totalWeight <= 0) {
    return 0;
  }

  const key = `${available.map((group) => group.id).join("|")}:${caps.prefix}:${caps.suffix}:${draws}`;
  const cached = memo.get(key);
  if (cached !== undefined) {
    return cached;
  }

  let probability = 0;
  for (const group of available) {
    const nextCaps = {
      prefix: caps.prefix - (group.side === "prefix" ? 1 : 0),
      suffix: caps.suffix - (group.side === "suffix" ? 1 : 0),
    };
    const conditionalHit = group.totalWeight > 0 ? group.hitWeight / group.totalWeight : 0;
    const remainingGroups = available.filter((entry) => entry.id !== group.id);
    const subsequent =
      draws > 1 ? exactAtLeastOneWithCapacity(remainingGroups, nextCaps, draws - 1, memo) : 0;
    probability +=
      (group.totalWeight / totalWeight) *
      (conditionalHit + (1 - conditionalHit) * subsequent);
  }

  const clamped = clampProbability(probability);
  memo.set(key, clamped);
  return clamped;
}

function exactAtLeastOneInGroupSample(groups: WeightedGroup[], draws: number): number {
  if (draws <= 0 || groups.length < draws) {
    return 0;
  }
  const totalWeight = groups.reduce((sum, group) => sum + group.totalWeight, 0);
  if (totalWeight <= 0) {
    return 0;
  }
  let probability = 0;
  for (const group of groups) {
    const conditionalHit = group.totalWeight > 0 ? group.hitWeight / group.totalWeight : 0;
    const remaining = groups.filter((entry) => entry.id !== group.id);
    const subsequent =
      draws > 1 ? exactAtLeastOneInGroupSample(remaining, draws - 1) : 0;
    probability +=
      (group.totalWeight / totalWeight) *
      (conditionalHit + (1 - conditionalHit) * subsequent);
  }
  return clampProbability(probability);
}

function countSide(mods: AppliedMod[], side: AffixSide): number {
  return mods.reduce((count, mod) => count + (mod.side === side ? 1 : 0), 0);
}

function remainingCapacities(
  item: ItemState,
  db: GameDatabase,
  rarityOverride?: ItemRarity,
  sides?: AffixSide[],
): Record<AffixSide, number> {
  const limits = getSideLimits(item, db, rarityOverride);
  const caps: Record<AffixSide, number> = {
    prefix: Math.max(0, limits.prefix - countSide(item.mods, "prefix")),
    suffix: Math.max(0, limits.suffix - countSide(item.mods, "suffix")),
  };
  if (sides && !sides.includes("prefix")) {
    caps.prefix = 0;
  }
  if (sides && !sides.includes("suffix")) {
    caps.suffix = 0;
  }
  return caps;
}

interface RandomDrawOptions {
  draws: number;
  sides?: AffixSide[];
  rarityOverride?: ItemRarity;
  minModLevel?: number;
  pool?: PoolOptions["pool"];
}

interface RandomDrawEvaluation {
  probability: number;
  summary: PoolSummary;
}

function evaluateRandomDraws(
  item: ItemState,
  db: GameDatabase,
  target: TargetSpec,
  options: RandomDrawOptions,
): RandomDrawEvaluation {
  const pool = buildAvailablePool(item, db, {
    sides: options.sides,
    rarityOverride: options.rarityOverride,
    minModLevel: options.minModLevel,
    pool: options.pool,
  });
  const numeratorWeight = initialNumeratorWeight(pool, target);
  const groups = buildWeightedGroups(pool, target);
  const caps = remainingCapacities(item, db, options.rarityOverride, options.sides);
  const probability =
    options.draws === 1
      ? pool.denominatorWeight > 0
        ? clampProbability(numeratorWeight / pool.denominatorWeight)
        : 0
      : exactAtLeastOneWithCapacity(groups, caps, options.draws);
  const formula =
    options.draws === 1
      ? "P = Σ可接受结果权重 / Σ当前可出现词缀权重"
      : `P(至少命中1次) = 1 - 连续 ${options.draws} 次加权无放回均未命中概率`;
  return {
    probability,
    summary: summarizePool(pool, numeratorWeight, formula),
  };
}

function actionMinModLevel(type: CraftingActionType): number | undefined {
  if (
    [
      "greater_transmute",
      "greater_augment",
      "greater_regal",
      "greater_exalt",
      "greater_chaos",
    ].includes(type)
  ) {
    return 35;
  }
  if (
    [
      "perfect_transmute",
      "perfect_augment",
      "perfect_regal",
      "perfect_exalt",
      "perfect_chaos",
    ].includes(type)
  ) {
    return 50;
  }
  return undefined;
}

function riskForAction(action: CraftingAction, item: ItemState, plan: OmenPlan): RiskLevel {
  if (action.type === "vaal") {
    return "destructive";
  }
  if (action.type === "fracture") {
    return "irreversible";
  }
  if (
    action.type === "chaos" ||
    action.type === "greater_chaos" ||
    action.type === "perfect_chaos" ||
    action.type === "annul" ||
    action.type === "divine" ||
    plan.consumedOmens.includes("whittling") ||
    plan.consumedOmens.includes("omen_of_light")
  ) {
    return "economic_loss";
  }
  if (action.type.startsWith("essence_")) {
    return "economic_loss";
  }
  if (item.corrupted) {
    return "destructive";
  }
  return "safe";
}

function failureConsequence(action: CraftingAction, target: TargetSpec): string {
  const targetName = target.labelCn ?? target.modGroupId;
  if (action.type === "fracture") {
    return `若锁定错误词缀，该词缀将永久不可移除，半成品价值可能下降；目标为锁定 ${targetName}。`;
  }
  if (action.type === "vaal") {
    return "腐化后装备被锁定，所有后续修改都会被拒绝；本原型不保证腐化增加目标词缀。";
  }
  if (action.type === "annul") {
    return "剥离会随机移除一条合法词缀，可能损失目标以外的半成品词缀。";
  }
  if (
    action.type === "chaos" ||
    action.type === "greater_chaos" ||
    action.type === "perfect_chaos"
  ) {
    return "混沌会先移除一条合法词缀再随机补入一条，可能破坏已有前/后缀结构。";
  }
  if (action.type.startsWith("essence_")) {
    return "精髓可能替换现有词缀；同组冲突会失败，破裂词缀不会被替换。";
  }
  if (action.type === "desecrate" || action.type === "reveal_desecrate") {
    return "三选一未命中会占用一个词缀槽；可用深渊回响重骰或光明预兆剥离后重做。";
  }
  if (action.type === "divine") {
    return "神圣石重掷全部非破裂数值，可能把目标数值洗低。";
  }
  if (action.type === "hinekora_lock") {
    return "发辫预示只锁定下一手结果，不提供新的词缀。";
  }
  return "未命中会占用一个空词缀槽，可能需要混沌、剥离或预兆补救。";
}

function suggestedRecovery(action: CraftingAction): string {
  if (action.type === "fracture") {
    return "破裂前先清理杂词，确保目标词缀在候选池中的占比可接受；错误则更换底材。";
  }
  if (action.type === "vaal") {
    return "腐化前先完成全部词缀与数值；腐化后只能更换成品。";
  }
  if (action.type === "annul") {
    return "搭配左/右旋剥离预兆定向，或对深渊杂词使用光明预兆。";
  }
  if (
    action.type === "chaos" ||
    action.type === "greater_chaos" ||
    action.type === "perfect_chaos"
  ) {
    return "叠加削减预兆与左/右旋擦除预兆，先锁定最低级指定侧词缀再补词。";
  }
  if (action.type.startsWith("essence_")) {
    return "先确保目标侧有可移除非破裂词缀，完美精髓可搭配结晶预兆指定删词侧。";
  }
  if (action.type === "desecrate" || action.type === "reveal_desecrate") {
    return "用死灵预兆定向侧别，必要时用深渊回响重骰；失败后用光明预兆 + 剥离石清理深渊词。";
  }
  if (action.type === "divine") {
    return "仅对已对齐词缀组的装备洗数值；若不满意继续重掷并设置成本止损线。";
  }
  return "补足对应侧空槽并移出同 modGroup 冲突后重试，必要时换用定向预兆提高命中率。";
}

function makeReport(
  action: CraftingAction,
  target: TargetSpec,
  summary: PoolSummary,
  hitProbability: number,
  stepCostDivine: number,
  riskLevel: RiskLevel,
): StepOddsReport {
  const probability = clampProbability(hitProbability);
  const expectedAttempts = probability > 0 ? 1 / probability : Number.POSITIVE_INFINITY;
  const expectedCostDivine =
    probability > 0 ? stepCostDivine / probability : Number.POSITIVE_INFINITY;
  return {
    hitProbability: probability,
    expectedAttempts,
    stepCostDivine,
    expectedCostDivine,
    riskLevel,
    failureConsequence: failureConsequence(action, target),
    suggestedRecovery: suggestedRecovery(action),
    poolSummary: summary,
    action,
    target,
  };
}

/**
 * 精确单步命中概率与神圣石成本评估。
 * 复杂动作按完整加权无放回过程求精确值，不使用蒙特卡洛近似。
 */
export function evaluateStepOdds(
  item: ItemState,
  action: CraftingAction,
  omens: ActiveOmens,
  target: TargetSpec,
  db: GameDatabase = SAMPLE_DATABASE,
  prices: PriceTable = db.prices,
): StepOddsReport {
  const plan = planOmenUsage(action, omens);
  const stepCost = calculateStepCost(action, plan, prices, item);
  const riskLevel = riskForAction(action, item, plan);

  const finish = (summary: PoolSummary, probability: number): StepOddsReport =>
    makeReport(action, target, summary, probability, stepCost, riskLevel);

  if (item.corrupted) {
    return finish(emptySummary("装备已腐化，拒绝修改", ["腐化锁定"]), 0);
  }

  const minModLevel = actionMinModLevel(action.type);

  switch (action.type) {
    case "transmute":
    case "greater_transmute":
    case "perfect_transmute": {
      if (item.rarity !== "normal") {
        return finish(emptySummary("无法执行：蜕变石要求普通装备"), 0);
      }
      if (item.mods.length > 0) {
        return finish(emptySummary("无法执行：普通装备不应已有词缀"), 0);
      }
      if (itemMeetsTarget(item, target)) {
        return finish(emptySummary("目标已满足"), 1);
      }
      const result = evaluateRandomDraws(item, db, target, {
        draws: 1,
        rarityOverride: "magic",
        minModLevel,
      });
      return finish(result.summary, result.probability);
    }

    case "augment":
    case "greater_augment":
    case "perfect_augment": {
      if (item.rarity !== "magic") {
        return finish(emptySummary("无法执行：增幅石要求魔法装备"), 0);
      }
      if (itemMeetsTarget(item, target)) {
        return finish(emptySummary("目标已满足"), 1);
      }
      const caps = remainingCapacities(item, db, "magic");
      if (caps.prefix + caps.suffix < 1) {
        return finish(emptySummary("无法执行：魔法装备词缀已满"), 0);
      }
      const result = evaluateRandomDraws(item, db, target, {
        draws: 1,
        rarityOverride: "magic",
        minModLevel,
      });
      return finish(result.summary, result.probability);
    }

    case "regal":
    case "greater_regal":
    case "perfect_regal": {
      if (item.rarity !== "magic") {
        return finish(emptySummary("无法执行：富豪石要求魔法装备"), 0);
      }
      if (itemMeetsTarget(item, target)) {
        return finish(emptySummary("目标已满足"), 1);
      }
      const sides = plan.side ? [plan.side] : undefined;
      const caps = remainingCapacities(item, db, "rare", sides);
      if (caps.prefix + caps.suffix < plan.addCount) {
        return finish(emptySummary("无法执行：稀有词缀槽位不足"), 0);
      }
      const result = evaluateRandomDraws(item, db, target, {
        draws: plan.addCount,
        sides,
        rarityOverride: "rare",
        minModLevel,
      });
      return finish(result.summary, result.probability);
    }

    case "alchemy": {
      if (item.rarity !== "normal" || item.mods.length > 0) {
        return finish(emptySummary("无法执行：点金石要求无词缀普通装备"), 0);
      }
      const result = evaluateRandomDraws(item, db, target, {
        draws: 4,
        rarityOverride: "rare",
      });
      return finish(result.summary, result.probability);
    }

    case "exalt":
    case "greater_exalt":
    case "perfect_exalt": {
      if (item.rarity !== "rare") {
        return finish(emptySummary("无法执行：崇高石要求稀有装备"), 0);
      }
      if (itemMeetsTarget(item, target)) {
        return finish(emptySummary("目标已满足"), 1);
      }
      const sides = plan.side ? [plan.side] : undefined;
      const caps = remainingCapacities(item, db, "rare", sides);
      if (caps.prefix + caps.suffix < plan.addCount) {
        return finish(emptySummary("无法执行：空词缀槽位不足"), 0);
      }
      const result = evaluateRandomDraws(item, db, target, {
        draws: plan.addCount,
        sides,
        rarityOverride: "rare",
        minModLevel,
      });
      return finish(result.summary, result.probability);
    }

    case "chaos":
    case "greater_chaos":
    case "perfect_chaos": {
      if (item.rarity !== "rare") {
        return finish(emptySummary("无法执行：混沌石要求稀有装备"), 0);
      }
      let removalCandidates = item.mods.filter(
        (mod) => mod.source !== "fractured" && mod.revealed !== false,
      );
      if (plan.useWhittling) {
        removalCandidates = getWhittlingCandidates(item, {
          whittling: true,
          sinistral_erasure: plan.side === "prefix",
          dextral_erasure: plan.side === "suffix",
        });
      } else if (plan.side) {
        removalCandidates = removalCandidates.filter((mod) => mod.side === plan.side);
      }
      if (removalCandidates.length === 0) {
        return finish(
          emptySummary("无法执行：没有可移除非破裂词缀", ["削减/擦除侧别内无合法词缀"]),
          0,
        );
      }

      let probabilitySum = 0;
      let numeratorSum = 0;
      let denominatorSum = 0;
      let groupSum = 0;
      let tierSum = 0;
      let poolBranchCount = 0;
      const allExclusions: PoolExclusion[] = [];
      for (const candidate of removalCandidates) {
        const branchState = cloneItem(item);
        const index = branchState.mods.findIndex((mod) => mod.id === candidate.id);
        branchState.mods.splice(index, 1);
        if (itemMeetsTarget(branchState, target)) {
          probabilitySum += 1;
          numeratorSum += 1;
          denominatorSum += 1;
          continue;
        }
        const result = evaluateRandomDraws(branchState, db, target, {
          draws: 1,
          rarityOverride: "rare",
          minModLevel,
        });
        probabilitySum += result.probability;
        numeratorSum += result.summary.numeratorWeight;
        denominatorSum += result.summary.denominatorWeight;
        groupSum += result.summary.eligibleGroups;
        tierSum += result.summary.eligibleTiers;
        poolBranchCount += 1;
        allExclusions.push(...result.summary.excluded);
      }
      const count = removalCandidates.length;
      const summary: PoolSummary = {
        numeratorWeight: numeratorSum / count,
        denominatorWeight: denominatorSum / count,
        eligibleGroups: poolBranchCount > 0 ? Math.round(groupSum / poolBranchCount) : 0,
        eligibleTiers: poolBranchCount > 0 ? Math.round(tierSum / poolBranchCount) : 0,
        excludedReasons: compactExcludedReasons(allExclusions),
        excluded: allExclusions,
        formula: "P = E_移除候选[Σ可接受权重 / Σ移除后当前可出现词缀权重]",
        notes: [
          `共有 ${count} 条合法移除候选；按均匀随机移除后求精确平均`,
          "预兆只限制移除候选，不限制随后新增词缀的侧别",
        ],
      };
      return finish(summary, probabilitySum / count);
    }

    case "annul": {
      if (item.rarity === "normal") {
        return finish(emptySummary("无法执行：剥离石要求魔法或稀有装备"), 0);
      }
      let removalCandidates = item.mods.filter(
        (mod) => mod.source !== "fractured" && mod.revealed !== false,
      );
      if (plan.useOmenOfLight) {
        removalCandidates = removalCandidates.filter((mod) => mod.source === "desecrated");
      } else if (plan.side) {
        removalCandidates = removalCandidates.filter((mod) => mod.side === plan.side);
      }
      if (removalCandidates.length === 0) {
        return finish(emptySummary("无法执行：没有合法剥离候选"), 0);
      }
      const matching = removalCandidates.filter((mod) =>
        appliedModSatisfiesTarget(mod, target),
      ).length;
      const summary = emptySummary(
        "P(移除目标) = 命中目标的可移除词缀数 / 全部可移除候选数",
        ["剥离类动作将 target 解释为希望被移除的目标词缀"],
        matching,
        removalCandidates.length,
      );
      return finish(summary, matching / removalCandidates.length);
    }

    case "essence_normal":
    case "essence_greater":
    case "essence_perfect": {
      if (!action.essenceId) {
        return finish(emptySummary("无法执行：未指定 essenceId"), 0);
      }
      const recipe = db.essences[action.essenceId];
      if (!recipe) {
        return finish(emptySummary(`无法执行：未知精髓配方 ${action.essenceId}`), 0);
      }
      if (recipe.allowedBaseIds && !recipe.allowedBaseIds.includes(item.baseId)) {
        return finish(emptySummary("无法执行：该精髓不适用于当前基底"), 0);
      }
      const group = db.modGroups.find((entry) => entry.id === recipe.modGroupId);
      if (!group) {
        return finish(emptySummary("无法执行：精髓目标词组不存在"), 0);
      }
      if (item.mods.some((mod) => mod.modGroup === group.modGroup)) {
        return finish(emptySummary("无法执行：同类词缀冲突", ["装备已存在同 modGroup 词缀"]), 0);
      }
      if (!groupMatches(group, target) || !sideMatches(group.side, target)) {
        return finish(emptySummary("该精髓不保证目标词缀", ["精髓只会加入其保证词缀"]), 0);
      }
      const grade = action.type === "essence_normal"
        ? "normal"
        : action.type === "essence_greater"
          ? "greater"
          : "perfect";
      const minLevel = recipe.gradeMinRequiredLevel[grade];
      const chosenTier = group.tiers
        .filter((tier) => tier.requiredLevel <= item.ilvl)
        .sort((left, right) => left.requiredLevel - right.requiredLevel)
        .find((tier) => tier.requiredLevel >= minLevel);
      if (!chosenTier) {
        return finish(emptySummary("无法执行：物品等级不足"), 0);
      }
      const probability = tierHitFraction(group, chosenTier, target);
      const summary = emptySummary(
        "精髓保证词缀：P = 保证 Tier 内的目标命中比例",
        [`保证阶级：T${chosenTier.tier}（需要词缀等级 ${chosenTier.requiredLevel}）`],
        probability,
        1,
      );
      return finish(summary, probability);
    }

    case "fracture": {
      if (item.rarity !== "rare") {
        return finish(emptySummary("无法执行：破裂石要求稀有装备"), 0);
      }
      const eligible = item.mods.filter(
        (mod) =>
          mod.source !== "fractured" &&
          mod.source !== "desecrated" &&
          mod.revealed !== false,
      );
      if (eligible.length < 4) {
        return finish(
          emptySummary(
            "无法执行：可破裂词缀不足 4 条",
            [
              `当前可破裂词缀 ${eligible.length} 条；深渊词不计入门槛，已破裂词不可再次破裂`,
            ],
            0,
            eligible.length,
          ),
          0,
        );
      }
      const matching = eligible.filter((mod) => appliedModSatisfiesTarget(mod, target)).length;
      const summary = emptySummary(
        "P(锁定目标) = 目标可破裂词缀数 / 全部可破裂词缀数",
        ["破裂候选在非深渊、未破裂词缀中均匀抽取"],
        matching,
        eligible.length,
      );
      return finish(summary, matching / eligible.length);
    }

    case "desecrate": {
      if (item.rarity === "normal") {
        return finish(emptySummary("无法执行：渎灵要求魔法或稀有装备"), 0);
      }
      if (item.pendingDesecration) {
        return finish(emptySummary("无法执行：已有未揭示深渊词缀"), 0);
      }
      return finish(
        emptySummary(
          "desecrate 仅打上未揭示占位，不直接产生词缀命中概率",
          ["请随后使用 reveal_desecrate 计算三选一至少命中 1 条目标的概率"],
        ),
        0,
      );
    }

    case "reveal_desecrate": {
      if (item.pendingDesecration?.rerollUsed && action.reroll) {
        return finish(emptySummary("无法执行：本次已重骰过"), 0);
      }
      const probeState = cloneItem(item);
      let side: AffixSide | undefined = item.pendingDesecration?.side;
      if (item.pendingDesecration) {
        const placeholderIndex = probeState.mods.findIndex(
          (mod) => mod.id === item.pendingDesecration!.placeholderModId,
        );
        if (placeholderIndex >= 0) {
          probeState.mods.splice(placeholderIndex, 1);
        }
        probeState.pendingDesecration = null;
      }
      side ??= action.side ?? plan.side;
      if (!side) {
        const limits = getSideLimits(probeState, db);
        const openSides = (["prefix", "suffix"] as AffixSide[]).filter(
          (candidateSide) =>
            countSide(probeState.mods, candidateSide) < limits[candidateSide],
        );
        if (openSides.length === 0) {
          return finish(emptySummary("无法执行：没有空词缀槽"), 0);
        }
        let probabilitySum = 0;
        let numeratorSum = 0;
        let denominatorSum = 0;
        let evaluatedSides = 0;
        const notes: string[] = [];
        for (const openSide of openSides) {
          const pool = buildAvailablePool(probeState, db, {
            pool: "desecrated",
            sides: [openSide],
          });
          if (pool.eligibleGroups < 3) {
            notes.push(`${openSide === "prefix" ? "前缀" : "后缀"}侧词组不足 3 个，已排除`);
            continue;
          }
          const numerator = initialNumeratorWeight(pool, target);
          const groups = buildWeightedGroups(pool, target);
          probabilitySum += exactAtLeastOneInGroupSample(groups, 3);
          numeratorSum += numerator;
          denominatorSum += pool.denominatorWeight;
          evaluatedSides += 1;
          notes.push(`${openSide === "prefix" ? "前缀" : "后缀"}侧 ${pool.eligibleGroups} 组`);
        }
        if (evaluatedSides === 0) {
          return finish(
            emptySummary(
              "无法执行：没有任何侧别具备 3 个深渊词组",
              notes,
            ),
            0,
          );
        }
        const summary = emptySummary(
          "P(三选一至少命中1条) = 1 - 三次加权无放回均未命中概率",
          ["未指定侧别时对具备三选一条件的侧别均匀平均", ...notes],
          numeratorSum / evaluatedSides,
          denominatorSum / evaluatedSides,
        );
        return finish(summary, probabilitySum / evaluatedSides);
      }

      const pool = buildAvailablePool(probeState, db, {
        pool: "desecrated",
        sides: [side],
      });
      const numerator = initialNumeratorWeight(pool, target);
      if (pool.eligibleGroups < 3) {
        return finish(
          summarizePool(pool, numerator, "无法执行：深渊词组不足 3 个"),
          0,
        );
      }
      const groups = buildWeightedGroups(pool, target);
      const probability = exactAtLeastOneInGroupSample(groups, 3);
      const notes = [
        `在${side === "prefix" ? "前缀" : "后缀"}侧 ${pool.eligibleGroups} 个深渊词组中无放回抽取 3 个候选`,
      ];
      if (action.reroll) {
        notes.push("启用深渊回响：无条件重骰一次后的最终候选分布仍为同一三选一加权过程");
      }
      return finish(
        summarizePool(
          pool,
          numerator,
          "P(三选一至少命中1条) = 1 - 三次加权无放回均未命中概率",
          notes,
        ),
        probability,
      );
    }

    case "hinekora_lock": {
      if (item.hinekoraLock) {
        return finish(emptySummary("无法执行：已存在发辫锁定"), 0);
      }
      if (itemMeetsTarget(item, target)) {
        return finish(emptySummary("目标已满足"), 1);
      }
      return finish(
        emptySummary(
          "发辫预示本身不改变词缀",
          ["锁定后可用 previewLockedAction 预览下一手精确结果"],
        ),
        0,
      );
    }

    case "divine": {
      if (item.rarity === "normal") {
        return finish(emptySummary("无法执行：神圣石要求魔法或稀有装备"), 0);
      }
      const matchingMods = item.mods.filter((mod) => {
        if (mod.revealed === false) {
          return false;
        }
        if (mod.modGroupId !== target.modGroupId && mod.modGroup !== target.modGroupId) {
          return false;
        }
        return sideMatches(mod.side, target);
      });
      if (matchingMods.length === 0) {
        return finish(
          emptySummary("目标词缀不存在", ["神圣石只重掷已有词缀数值，不会新增或改阶"]),
          0,
        );
      }
      const mod = matchingMods[0]!;
      let probability = 0;
      if (target.type === "has_mod") {
        probability = 1;
      } else if (target.type === "min_tier") {
        probability = mod.tier <= target.minTier ? 1 : 0;
      } else if (mod.source === "fractured") {
        probability = mod.value >= target.minValue ? 1 : 0;
      } else {
        if (target.minValue <= mod.min) {
          probability = 1;
        } else if (target.minValue > mod.max) {
          probability = 0;
        } else {
          probability = (mod.max - target.minValue + 1) / (mod.max - mod.min + 1);
        }
      }
      const summary = emptySummary(
        "P(神圣石命中目标) = 目标 Tier 内可接受整数结果数 / 总整数结果数",
        [
          mod.source === "fractured"
            ? "目标为破裂词缀，数值不会被神圣石重掷"
            : "非破裂词缀数值区间内均匀取整",
        ],
        probability,
        1,
      );
      return finish(summary, probability);
    }

    case "vaal": {
      if (itemMeetsTarget(item, target)) {
        return finish(emptySummary("目标已存在；原型腐化不会改动词缀", ["腐化锁定"]), 1);
      }
      return finish(
        emptySummary("瓦尔宝珠原型不模拟随机新增词缀", ["风险：腐化后拒绝一切修改"]),
        0,
      );
    }

    case "artificer_orb":
    case "quality_upgrade":
    case "socket_rune":
    case "breach_quality_cap":
    case "anoint_emotion": {
      return finish(
        emptySummary(
          "收尾动作不产生或替换随机词缀",
          ["请使用 getAvailableActions 查看该动作的可用性、成本与工艺指引"],
        ),
        0,
      );
    }

    default: {
      const exhaustive: never = action.type;
      throw new CraftingError(`未实现动作概率：${String(exhaustive)}`);
    }
  }
}
