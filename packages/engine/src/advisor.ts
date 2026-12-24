import { RUNE_DEFS, SAMPLE_DATABASE } from "./data/sample-1.0.1.js";
import {
  buildAvailablePool,
  getBaseDef,
  getSideLimits,
  getWhittlingCandidates,
  type AvailablePool,
} from "./pool.js";
import {
  ACTION_NAMES_CN,
  applyAction,
  calculateStepCost,
  cloneItem,
  CraftingError,
  getUnitPrice,
  mulberry32,
  planOmenUsage,
} from "./simulator.js";
import type {
  ActionDistribution,
  ActiveOmens,
  AffixSide,
  AvailableActionCard,
  BaseItemDef,
  CraftingAction,
  CraftingActionType,
  CraftingDirectionDef,
  CraftStationGuide,
  GameDatabase,
  ItemState,
  ModGroupDef,
  ModTierDef,
  OmenId,
  PriceTable,
  RiskLevel,
  RuneDef,
  WeightedModOutcome,
} from "./types.js";

const CARD_CATEGORY_ORDER: Record<AvailableActionCard["category"], number> = {
  basic: 0,
  essence: 1,
  abyss: 2,
  meta: 3,
  finishing: 4,
};

const GREATER_ACTIONS = new Set<CraftingActionType>([
  "greater_transmute",
  "greater_augment",
  "greater_regal",
  "greater_exalt",
  "greater_chaos",
]);

const PERFECT_ACTIONS = new Set<CraftingActionType>([
  "perfect_transmute",
  "perfect_augment",
  "perfect_regal",
  "perfect_exalt",
  "perfect_chaos",
]);

const RANDOM_MOD_ACTIONS = new Set<CraftingActionType>([
  "transmute",
  "greater_transmute",
  "perfect_transmute",
  "augment",
  "greater_augment",
  "perfect_augment",
  "regal",
  "greater_regal",
  "perfect_regal",
  "alchemy",
  "exalt",
  "greater_exalt",
  "perfect_exalt",
  "chaos",
  "greater_chaos",
  "perfect_chaos",
  "essence_normal",
  "essence_greater",
  "essence_perfect",
  "desecrate",
  "reveal_desecrate",
]);

const FINISHING_ACTION_TYPES = new Set<CraftingActionType>([
  "artificer_orb",
  "quality_upgrade",
  "socket_rune",
  "breach_quality_cap",
  "anoint_emotion",
  "vaal",
]);

const SOCKETLESS_ACCESSORY_SLOTS: ReadonlySet<BaseItemDef["slot"]> = new Set([
  "ring",
  "belt",
  "amulet",
]);

const GRADE_NAMES_CN = {
  normal: "普通",
  greater: "高级",
  perfect: "完美",
} as const;

interface AccumulatedOutcome {
  group: ModGroupDef;
  tier: ModTierDef;
  weight: number;
  probability: number;
  source: WeightedModOutcome["source"];
}

interface DistributionBuild {
  accumulator: Map<string, AccumulatedOutcome>;
  totalWeight: number;
  notes: string[];
}

function actionMinModLevel(type: CraftingActionType): number | undefined {
  if (GREATER_ACTIONS.has(type)) {
    return 35;
  }
  if (PERFECT_ACTIONS.has(type)) {
    return 50;
  }
  return undefined;
}

function actionGrade(type: CraftingActionType): "normal" | "greater" | "perfect" | null {
  if (GREATER_ACTIONS.has(type)) {
    return "greater";
  }
  if (PERFECT_ACTIONS.has(type)) {
    return "perfect";
  }
  if (
    type === "transmute" ||
    type === "augment" ||
    type === "regal" ||
    type === "exalt" ||
    type === "chaos"
  ) {
    return "normal";
  }
  return null;
}

function groupMatchesId(group: Pick<ModGroupDef, "id" | "modGroup">, id: string): boolean {
  return group.id === id || group.modGroup === id;
}

function isEffectiveGroup(
  group: Pick<ModGroupDef, "id" | "modGroup">,
  effectiveModGroupIds: string[],
): boolean {
  return effectiveModGroupIds.some((id) => groupMatchesId(group, id));
}

function accumulatePool(
  build: DistributionBuild,
  pool: AvailablePool,
  branchWeight: number,
  source: WeightedModOutcome["source"],
): void {
  if (pool.denominatorWeight <= 0 || branchWeight <= 0) {
    return;
  }
  build.totalWeight += pool.denominatorWeight * branchWeight;
  for (const candidate of pool.candidates) {
    const key = `${candidate.group.id}:${candidate.tier.id}`;
    const existing = build.accumulator.get(key);
    const exactProbability = branchWeight * (candidate.weight / pool.denominatorWeight);
    if (existing) {
      existing.weight += candidate.weight * branchWeight;
      existing.probability += exactProbability;
    } else {
      build.accumulator.set(key, {
        group: candidate.group,
        tier: candidate.tier,
        weight: candidate.weight * branchWeight,
        probability: exactProbability,
        source,
      });
    }
  }
}

function finalizeDistribution(
  build: DistributionBuild,
  effectiveModGroupIds: string[],
  noteCn: string,
): ActionDistribution | null {
  const raw = [...build.accumulator.values()];
  if (raw.length === 0) {
    return null;
  }

  const probabilityTotal = raw.reduce((sum, entry) => sum + entry.probability, 0);
  if (probabilityTotal <= 0) {
    return null;
  }

  const effectiveSet = new Set(effectiveModGroupIds);
  const hasEffectiveRule = effectiveSet.size > 0;
  const outcomes: WeightedModOutcome[] = raw.map((entry) => ({
    modGroupId: entry.group.id,
    modGroupNameCn: entry.group.nameCn,
    side: entry.group.side,
    tierId: entry.tier.id,
    tier: entry.tier.tier,
    requiredLevel: entry.tier.requiredLevel,
    labelCn: entry.tier.labelCn,
    min: entry.tier.min,
    max: entry.tier.max,
    weight: entry.weight,
    probability: entry.probability / probabilityTotal,
    isEffective: isEffectiveGroup(entry.group, effectiveModGroupIds),
    source: entry.source,
  }));

  outcomes.sort((left, right) => {
    if (hasEffectiveRule && left.isEffective !== right.isEffective) {
      return left.isEffective ? -1 : 1;
    }
    if (right.probability !== left.probability) {
      return right.probability - left.probability;
    }
    if (left.modGroupId !== right.modGroupId) {
      return left.modGroupId.localeCompare(right.modGroupId);
    }
    return left.tier - right.tier;
  });

  const grouped = new Map<string, WeightedModOutcome[]>();
  for (const outcome of outcomes) {
    const bucket = grouped.get(outcome.modGroupId);
    if (bucket) {
      bucket.push(outcome);
    } else {
      grouped.set(outcome.modGroupId, [outcome]);
    }
  }

  const groupedByMod = [...grouped.entries()].map(([modGroupId, tiers]) => {
    const sortedTiers = [...tiers].sort((left, right) => left.tier - right.tier);
    const first = sortedTiers[0]!;
    return {
      modGroupId,
      modGroupNameCn: first.modGroupNameCn,
      side: first.side,
      isEffective: first.isEffective,
      totalProbability: sortedTiers.reduce((sum, tier) => sum + tier.probability, 0),
      bestTier: Math.min(...sortedTiers.map((tier) => tier.tier)),
      tiers: sortedTiers,
    };
  });

  groupedByMod.sort((left, right) => {
    if (hasEffectiveRule && left.isEffective !== right.isEffective) {
      return left.isEffective ? -1 : 1;
    }
    if (right.totalProbability !== left.totalProbability) {
      return right.totalProbability - left.totalProbability;
    }
    return left.modGroupId.localeCompare(right.modGroupId);
  });

  const effectiveHitProbability = outcomes.reduce(
    (sum, outcome) => sum + (outcome.isEffective ? outcome.probability : 0),
    0,
  );
  const orderingNote = hasEffectiveRule
    ? "有效词条已自动置顶（先按概率降序），其余词条随后按概率降序展示。"
    : "未选择做装方向，全部词条按概率降序展示。";

  return {
    totalWeight: build.totalWeight,
    effectiveHitProbability,
    outcomes,
    groupedByMod,
    noteCn: `${noteCn} ${orderingNote}`,
  };
}

function pooledDistribution(
  item: ItemState,
  db: GameDatabase,
  options: {
    sides?: AffixSide[];
    pool?: "natural" | "desecrated";
    rarityOverride?: ItemState["rarity"];
    minModLevel?: number;
  },
  effectiveModGroupIds: string[],
  noteCn: string,
): ActionDistribution | null {
  const pool = buildAvailablePool(item, db, options);
  const build: DistributionBuild = {
    accumulator: new Map(),
    totalWeight: 0,
    notes: [],
  };
  accumulatePool(build, pool, 1, options.pool === "desecrated" ? "desecrated" : "natural");
  const formulaNote = `按当前可出现池精确加权计算；${noteCn}`;
  return finalizeDistribution(build, effectiveModGroupIds, formulaNote);
}

function essenceDistribution(
  item: ItemState,
  action: CraftingAction,
  effectiveModGroupIds: string[],
  db: GameDatabase,
): ActionDistribution | null {
  if (!action.essenceId) {
    return null;
  }
  const recipe = db.essences[action.essenceId];
  if (!recipe) {
    return null;
  }
  if (recipe.allowedBaseIds && !recipe.allowedBaseIds.includes(item.baseId)) {
    return null;
  }
  const group = db.modGroups.find((entry) => entry.id === recipe.modGroupId);
  if (!group || item.mods.some((mod) => mod.modGroup === group.modGroup)) {
    return null;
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
    return null;
  }

  const outcome: WeightedModOutcome = {
    modGroupId: group.id,
    modGroupNameCn: group.nameCn,
    side: group.side,
    tierId: chosenTier.id,
    tier: chosenTier.tier,
    requiredLevel: chosenTier.requiredLevel,
    labelCn: chosenTier.labelCn,
    min: chosenTier.min,
    max: chosenTier.max,
    weight: 1,
    probability: 1,
    isEffective: isEffectiveGroup(group, effectiveModGroupIds),
    source: "essence",
  };
  const groupedByMod: ActionDistribution["groupedByMod"] = [
    {
      modGroupId: group.id,
      modGroupNameCn: group.nameCn,
      side: group.side,
      isEffective: outcome.isEffective,
      totalProbability: 1,
      bestTier: chosenTier.tier,
      tiers: [outcome],
    },
  ];
  return {
    totalWeight: 1,
    effectiveHitProbability: outcome.isEffective ? 1 : 0,
    outcomes: [outcome],
    groupedByMod,
    noteCn: `精髓保证结果：${group.nameCn} T${chosenTier.tier}，概率固定为 100%；按当前方向${outcome.isEffective ? "属于有效词条并置顶" : "不属于有效词条"}。`,
  };
}

/**
 * 解析当前生效方向与自定义有效词缀组；方向与自定义列表会合并并去重。
 */
export function resolveEffectiveModGroupIds(
  directionId: string | null | undefined,
  customModGroupIds: string[] | undefined,
  db: GameDatabase = SAMPLE_DATABASE,
): string[] {
  const ids: string[] = [];
  if (directionId) {
    const direction = (db.directions ?? []).find((entry) => entry.id === directionId);
    if (direction) {
      ids.push(...direction.targetModGroupIds);
    }
  }
  if (customModGroupIds) {
    ids.push(...customModGroupIds);
  }
  return [...new Set(ids)];
}

/**
 * 计算本次动作新增/揭示词缀的精确加权分布。
 * 多次抽取动作展示第一条新增词缀的边缘分布，确保所有 outcomes 概率和为 1。
 */
export function computeActionModDistribution(
  item: ItemState,
  action: CraftingAction,
  omens: ActiveOmens,
  effectiveModGroupIds: string[],
  db: GameDatabase = SAMPLE_DATABASE,
): ActionDistribution | null {
  if (item.corrupted || !RANDOM_MOD_ACTIONS.has(action.type)) {
    return null;
  }

  try {
    if (action.type.startsWith("essence_")) {
      return essenceDistribution(item, action, effectiveModGroupIds, db);
    }

    const plan = planOmenUsage(action, omens);
    const minModLevel = actionMinModLevel(action.type);

    switch (action.type) {
      case "transmute":
      case "greater_transmute":
      case "perfect_transmute": {
        if (item.rarity !== "normal" || item.mods.length > 0) {
          return null;
        }
        return pooledDistribution(
          item,
          db,
          { rarityOverride: "magic", minModLevel },
          effectiveModGroupIds,
          "蜕变只新增 1 条词缀。",
        );
      }

      case "augment":
      case "greater_augment":
      case "perfect_augment": {
        if (item.rarity !== "magic") {
          return null;
        }
        return pooledDistribution(
          item,
          db,
          { rarityOverride: "magic", minModLevel },
          effectiveModGroupIds,
          "增幅只新增 1 条词缀。",
        );
      }

      case "regal":
      case "greater_regal":
      case "perfect_regal": {
        if (item.rarity !== "magic") {
          return null;
        }
        const drawCount = plan.addCount;
        return pooledDistribution(
          item,
          db,
          {
            rarityOverride: "rare",
            sides: plan.side ? [plan.side] : undefined,
            minModLevel,
          },
          effectiveModGroupIds,
          drawCount > 1
            ? `富豪加冕会新增 ${drawCount} 条词缀；此处展示第一条新增词缀的边缘分布。`
            : "富豪升级为稀有并新增 1 条词缀。",
        );
      }

      case "alchemy": {
        if (item.rarity !== "normal" || item.mods.length > 0) {
          return null;
        }
        return pooledDistribution(
          item,
          db,
          { rarityOverride: "rare" },
          effectiveModGroupIds,
          "点金石会新增 4 条词缀；此处展示第一条新增词缀的精确边缘分布。",
        );
      }

      case "exalt":
      case "greater_exalt":
      case "perfect_exalt": {
        if (item.rarity !== "rare") {
          return null;
        }
        const drawCount = plan.addCount;
        return pooledDistribution(
          item,
          db,
          {
            sides: plan.side ? [plan.side] : undefined,
            minModLevel,
          },
          effectiveModGroupIds,
          drawCount > 1
            ? `本次会新增 ${drawCount} 条词缀；此处展示第一条新增词缀的边缘分布。`
            : "崇高新增 1 条词缀。",
        );
      }

      case "chaos":
      case "greater_chaos":
      case "perfect_chaos": {
        if (item.rarity !== "rare") {
          return null;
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
          return null;
        }

        const build: DistributionBuild = {
          accumulator: new Map(),
          totalWeight: 0,
          notes: [],
        };
        const branchWeight = 1 / removalCandidates.length;
        for (const candidate of removalCandidates) {
          const branch = cloneItem(item);
          const index = branch.mods.findIndex((mod) => mod.id === candidate.id);
          if (index >= 0) {
            branch.mods.splice(index, 1);
          }
          const pool = buildAvailablePool(branch, db, { minModLevel });
          accumulatePool(build, pool, branchWeight, "natural");
        }
        return finalizeDistribution(
          build,
          effectiveModGroupIds,
          `混沌先均匀移除 ${removalCandidates.length} 条合法词缀，再按移除后的加权池补入 1 条；概率为各移除分支的精确加权混合，outcomes 概率和为 1。`,
        );
      }

      case "desecrate": {
        if (item.rarity === "normal" || item.pendingDesecration) {
          return null;
        }
        if (action.side && plan.side && action.side !== plan.side) {
          return null;
        }
        const requestedSide = plan.side ?? action.side;
        const limits = getSideLimits(item, db);
        const openSides: AffixSide[] = (["prefix", "suffix"] as AffixSide[]).filter(
          (side) =>
            item.mods.filter((mod) => mod.side === side).length < limits[side],
        );
        const candidateSides = requestedSide
          ? openSides.includes(requestedSide)
            ? [requestedSide]
            : []
          : openSides;
        const validSides = candidateSides.filter(
          (side) =>
            buildAvailablePool(item, db, { pool: "desecrated", sides: [side] }).eligibleGroups >= 3,
        );
        if (validSides.length === 0) {
          return null;
        }
        const build: DistributionBuild = {
          accumulator: new Map(),
          totalWeight: 0,
          notes: [],
        };
        const branchWeight = 1 / validSides.length;
        for (const side of validSides) {
          const pool = buildAvailablePool(item, db, {
            pool: "desecrated",
            sides: [side],
          });
          accumulatePool(build, pool, branchWeight, "desecrated");
        }
        return finalizeDistribution(
          build,
          effectiveModGroupIds,
          `渎灵先打上未揭示占位；此处展示${requestedSide ? `指定${requestedSide === "prefix" ? "前缀" : "后缀"}` : "开放侧别均匀平均"}的深渊候选池单次理论分布，outcomes 概率和为 1。`,
        );
      }

      case "reveal_desecrate": {
        const pending = item.pendingDesecration;
        if (!pending || (action.reroll && pending.rerollUsed)) {
          return null;
        }
        const probe = cloneItem(item);
        const placeholderIndex = probe.mods.findIndex(
          (mod) => mod.id === pending.placeholderModId,
        );
        if (placeholderIndex >= 0) {
          probe.mods.splice(placeholderIndex, 1);
        }
        probe.pendingDesecration = null;
        const pool = buildAvailablePool(probe, db, {
          pool: "desecrated",
          sides: [pending.side],
        });
        if (pool.eligibleGroups < 3) {
          return null;
        }
        const build: DistributionBuild = {
          accumulator: new Map(),
          totalWeight: 0,
          notes: [],
        };
        accumulatePool(build, pool, 1, "desecrated");
        return finalizeDistribution(
          build,
          effectiveModGroupIds,
          "灵魂之井三选一按无放回抽取 3 个候选；每个候选项的边际分布与单抽加权池一致，此处展示单槽位精确分布，outcomes 概率和为 1。",
        );
      }

      default:
        return null;
    }
  } catch {
    return null;
  }
}

function riskForAction(type: CraftingActionType): RiskLevel {
  if (type === "vaal") {
    return "destructive";
  }
  if (type === "fracture") {
    return "irreversible";
  }
  if (
    type === "chaos" ||
    type === "greater_chaos" ||
    type === "perfect_chaos" ||
    type === "annul" ||
    type === "divine" ||
    type.startsWith("essence_")
  ) {
    return "economic_loss";
  }
  return "safe";
}

function guideFor(
  action: CraftingAction,
  db: GameDatabase,
  item: ItemState,
  rune?: RuneDef,
): CraftStationGuide {
  const riskLevel = riskForAction(action.type);
  const verificationStatus = rune?.verificationStatus ?? db.meta.verificationStatus;
  const type = action.type;

  if (type.startsWith("essence_")) {
    const recipe = action.essenceId ? db.essences[action.essenceId] : undefined;
    return {
      stationNameCn: "精髓工艺（背包直接使用）",
      whereToFindCn: "打开背包 → 右键对应精髓 → 左键装备；确认该精髓适用于当前基底与侧别。",
      effectCn: `保证加入「${recipe?.nameCn ?? "精髓词缀"}」，并可能替换已有合法词缀。`,
      failureAndRecoveryCn: "同组词缀冲突、侧别已满且受破裂保护时会失败；先移除冲突词缀，破裂词需改走非破裂路线。",
      riskLevel,
      verificationStatus,
    };
  }

  switch (type) {
    case "transmute":
    case "greater_transmute":
    case "perfect_transmute":
      return {
        stationNameCn: "背包通货（无需工艺台）",
        whereToFindCn: "打开背包 → 右键蜕变石/高级蜕变石/完美蜕变石 → 左键无词缀普通装备。",
        effectCn: "将普通装备变为魔法装备，并随机新增 1 条符合本次最低词缀等级的词缀。",
        failureAndRecoveryCn: "未命中方向时可继续增幅或直接重来；已生成错误词缀时通常回到普通底材重新蜕变。",
        riskLevel,
        verificationStatus,
      };
    case "augment":
    case "greater_augment":
    case "perfect_augment":
      return {
        stationNameCn: "背包通货（无需工艺台）",
        whereToFindCn: "打开背包 → 右键增幅石/高级增幅石/完美增幅石 → 左键尚未满词的魔法装备。",
        effectCn: "为魔法装备随机新增 1 条词缀；高级/完美版本提高最低词缀等级门槛。",
        failureAndRecoveryCn: "魔法装备前后缀各最多 1 条，已满时无法使用；未命中方向需回到蜕变阶段或改走富豪路线。",
        riskLevel,
        verificationStatus,
      };
    case "regal":
    case "greater_regal":
    case "perfect_regal":
      return {
        stationNameCn: "背包通货（无需工艺台）",
        whereToFindCn: "打开背包 → 右键富豪石/高级富豪石/完美富豪石 → 左键魔法装备。",
        effectCn: "把魔法装备升级为稀有，并随机新增 1 条词缀；加冕预兆可改为同侧新增 2 条。",
        failureAndRecoveryCn: "升级后无法退回魔法品质；未命中方向可用混沌、剥离或预兆补救，成本过高时更换底材。",
        riskLevel,
        verificationStatus,
      };
    case "alchemy":
      return {
        stationNameCn: "背包通货（无需工艺台）",
        whereToFindCn: "打开背包 → 右键点金石 → 左键无词缀普通装备。",
        effectCn: "直接把无词缀普通装备变为 4 词缀稀有装备。",
        failureAndRecoveryCn: "词缀完全随机，方向不匹配时通常直接重铸；建议仅在低成本或白板开荒阶段使用。",
        riskLevel,
        verificationStatus,
      };
    case "exalt":
    case "greater_exalt":
    case "perfect_exalt":
      return {
        stationNameCn: "背包通货（无需工艺台）",
        whereToFindCn: "打开背包 → 右键崇高石/高级崇高石/完美崇高石 → 左键尚有空词缀槽的稀有装备。",
        effectCn: "为稀有装备随机新增 1 条词缀；强效崇高预兆可增加 1 条，左右旋崇高预兆可指定侧别。",
        failureAndRecoveryCn: "空槽被错词占用后需用混沌、剥离或削减/擦除预兆清理；确认词缀池和侧别后再消耗高价通货。",
        riskLevel,
        verificationStatus,
      };
    case "chaos":
    case "greater_chaos":
    case "perfect_chaos":
      return {
        stationNameCn: "背包通货（无需工艺台）",
        whereToFindCn: "打开背包 → 右键混沌石/高级混沌石/完美混沌石 → 左键稀有装备。",
        effectCn: "先随机移除 1 条非破裂词缀，再补入 1 条随机词缀；可叠加左右旋擦除与削减预兆定向。",
        failureAndRecoveryCn: "可能删掉已有有效词缀；先用削减预兆与擦除侧别锁定移除目标，失败后按空槽用崇高或继续混沌补回。",
        riskLevel,
        verificationStatus,
      };
    case "divine":
      return {
        stationNameCn: "背包通货（无需工艺台）",
        whereToFindCn: "打开背包 → 右键神圣石 → 左键魔法或稀有装备。",
        effectCn: "重掷全部非破裂词缀的数值，不改变词缀组与阶数。",
        failureAndRecoveryCn: "数值可能下降；先设置止损线，不满意可继续重掷或接受当前数值，发辫锁定会被清除。",
        riskLevel,
        verificationStatus,
      };
    case "annul":
      return {
        stationNameCn: "背包通货（无需工艺台）",
        whereToFindCn: "打开背包 → 右键剥离石 → 左键魔法或稀有装备；清理深渊词时先启用光明预兆。",
        effectCn: "随机移除 1 条可移除非破裂词缀；左右旋剥离预兆可限侧，光明预兆限定深渊/渎灵词缀。",
        failureAndRecoveryCn: "错删有效词缀后需用崇高、精髓或混沌补回；清理深渊废词务必先启用光明预兆再点击。",
        riskLevel,
        verificationStatus,
      };
    case "fracture":
      return {
        stationNameCn: "破裂石（背包直接使用）",
        whereToFindCn: "打开背包 → 右键破裂石 → 左键至少 4 条非深渊、未破裂词缀的稀有装备。",
        effectCn: "随机锁定 1 条非深渊、未破裂词缀，使其永久不可被通货移除。",
        failureAndRecoveryCn: "不可逆：锁错杂词会永久占用词缀位；先清理非目标杂词，锁错后建议更换底材。",
        riskLevel,
        verificationStatus,
      };
    case "desecrate":
      return {
        stationNameCn: "深渊渎灵台",
        whereToFindCn: "完成深渊相关玩法后，在渎灵交互处对魔法或稀有装备打上未揭示深渊词缀；具体入口以国服 1.0.1 为准。",
        effectCn: "占用 1 个空词缀槽打上未揭示深渊占位；死灵预兆可指定前后缀。",
        failureAndRecoveryCn: "没有空词缀槽或词池不足 3 组时无法执行；若打出的侧别不理想，只能先揭示再按光明预兆剥离重做。",
        riskLevel,
        verificationStatus,
      };
    case "reveal_desecrate":
      return {
        stationNameCn: "灵魂之井",
        whereToFindCn: "在深渊灵魂之井界面处理未揭示深渊词缀，从 3 个候选中选择 1 个；具体路线以国服 1.0.1 为准。",
        effectCn: "揭示三选一深渊词缀；承载未揭示占位后，选定候选会替换占位。",
        failureAndRecoveryCn: "三选一未命中会占住词缀槽；可先用深渊回响重骰，仍失败则启用光明预兆 + 剥离石清理后重做。",
        riskLevel,
        verificationStatus,
      };
    case "hinekora_lock":
      return {
        stationNameCn: "发辫预示",
        whereToFindCn: "在背包或对应交互中使用发辫预示，记录下一手制作动作的确定性种子；入口以国服 1.0.1 实际内容为准。",
        effectCn: "锁定下一次动作的确定性结果，可先预览再决定是否真正提交。",
        failureAndRecoveryCn: "只锁下一手，使用神圣石会清除锁定；预览不满意时改做其他动作或重新锁定，不要提交错误动作。",
        riskLevel,
        verificationStatus,
      };
    case "artificer_orb":
      return {
        stationNameCn: "工艺台（开孔）/ 巧匠石",
        whereToFindCn: "藏身处工艺台 → 装备开孔；或打开背包 → 右键巧匠石 → 左键装备。",
        effectCn: "为装备增加 1 个符文孔，直至当前底材的孔数上限；卓越底材上限更高。",
        failureAndRecoveryCn: "孔数已满时无法继续使用；开孔不会改变词缀，误用只消耗通货，不会毁底。",
        riskLevel,
        verificationStatus,
      };
    case "quality_upgrade":
      return {
        stationNameCn: "工艺台（品质强化）",
        whereToFindCn: "藏身处工艺台 → 品质强化；也可按品质类型从背包使用护甲片、磨刀石或催化剂。",
        effectCn:
          item.quality >= item.qualityCap
            ? `当前品质已达上限 ${item.qualityCap}%，无法继续提升。`
            : `把当前品质从 ${item.quality}% 一次补至 ${item.qualityCap}%；费用按缺失品质比例计算。`,
        failureAndRecoveryCn: "达到品质上限后无法继续提升；品质强化不会降低词缀或数值，误点仅消耗对应材料。",
        riskLevel,
        verificationStatus,
      };
    case "socket_rune":
      return {
        stationNameCn: "工艺台（符文镶嵌）",
        whereToFindCn: "藏身处工艺台 → 符文镶嵌，选择空孔并放入与当前部位兼容的符文；部分界面也可从背包直接操作。",
      effectCn: `在当前空孔镶嵌「${rune?.nameCn ?? action.runeId ?? "符文"}」：${rune?.effectCn ?? "按符文说明生效"}`,
        failureAndRecoveryCn: "没有空孔或符文与部位不兼容时会失败；镶嵌前确认部位、孔数与符文价格，原型暂不提供退孔。",
        riskLevel,
        verificationStatus,
      };
    case "breach_quality_cap":
      return {
        stationNameCn: "裂隙精华 / 品质突破",
        whereToFindCn: "通过裂隙玩法取得裂隙精华后，在背包或对应制作界面对项链使用；国服 1.0.1 具体入口待核实。",
        effectCn: "仅项链可用：把品质上限从 20 提升至 40，并可配合催化剂将原生 +3 技能词进位为 +4。",
        failureAndRecoveryCn: "非项链或品质上限已达 40 时不可用；该步骤不改动词缀，误用只损失材料。",
        riskLevel,
        verificationStatus,
      };
    case "anoint_emotion":
      return {
        stationNameCn: "液化情感涂油台",
        whereToFindCn: "打开背包 → 选择液化情感与项链涂油；或在藏身处涂油界面按配方选择核心天赋。入口以国服 1.0.1 为准。",
        effectCn: `写入核心天赋「${action.notableCn ?? "待选择"}」；涂油只改变项链的涂油记录。`,
        failureAndRecoveryCn: "只有项链可涂油且必须选择有效核心天赋；重涂会覆盖旧涂油并再次消耗情感，请先确认配方成本。",
        riskLevel,
        verificationStatus,
      };
    case "vaal":
      return {
        stationNameCn: "瓦尔宝珠（背包直接使用）",
        whereToFindCn: "打开背包 → 右键瓦尔宝珠 → 左键装备；腐化前先完成词缀、孔数、品质、符文与涂油。",
        effectCn: "尝试腐化装备并可能改变词缀/插槽；本原型简化为腐化锁死，不模拟随机新增。",
        failureAndRecoveryCn: "腐化不可逆，之后一切修改都会被拒绝；失败只能更换底材或重新制作成品。",
        riskLevel,
        verificationStatus,
      };
    default:
      return {
        stationNameCn: "背包通货 / 工艺台",
        whereToFindCn: "在背包直接使用对应通货，或前往藏身处工艺台完成对应制作步骤。",
        effectCn: `${ACTION_NAMES_CN[type] ?? type}按当前装备状态生效。`,
        failureAndRecoveryCn: "执行前确认稀有度、空槽与预兆冲突；失败后按提示补槽或使用对应剥离/混沌补救。",
        riskLevel,
        verificationStatus,
      };
  }
}

interface ActionTemplate {
  category: AvailableActionCard["category"];
  action: CraftingAction;
  titleCn: string;
  rune?: RuneDef;
}

function listActionTemplates(
  item: ItemState,
  omens: ActiveOmens,
  db: GameDatabase,
): ActionTemplate[] {
  const templates: ActionTemplate[] = [];
  const basicTypes: CraftingActionType[] = [
    "transmute",
    "greater_transmute",
    "perfect_transmute",
    "augment",
    "greater_augment",
    "perfect_augment",
    "regal",
    "greater_regal",
    "perfect_regal",
    "alchemy",
    "exalt",
    "greater_exalt",
    "perfect_exalt",
    "chaos",
    "greater_chaos",
    "perfect_chaos",
    "divine",
  ];
  for (const type of basicTypes) {
    templates.push({
      category: "basic",
      action: { type },
      titleCn: ACTION_NAMES_CN[type],
    });
  }

  for (const type of ["annul", "fracture", "hinekora_lock"] as CraftingActionType[]) {
    templates.push({
      category: "meta",
      action: { type },
      titleCn: ACTION_NAMES_CN[type],
    });
  }

  templates.push(
    {
      category: "abyss",
      action: {
        type: "desecrate",
        side: item.pendingDesecration?.side,
      },
      titleCn: ACTION_NAMES_CN.desecrate,
    },
    {
      category: "abyss",
      action: {
        type: "reveal_desecrate",
        selectionIndex: 0,
        reroll: Boolean(
          item.pendingDesecration &&
            !item.pendingDesecration.rerollUsed &&
            omens.abyssal_echoes,
        ),
      },
      titleCn: ACTION_NAMES_CN.reveal_desecrate,
    },
  );

  for (const recipe of Object.values(db.essences).sort((left, right) => left.id.localeCompare(right.id))) {
    for (const grade of ["normal", "greater", "perfect"] as const) {
      const type: CraftingActionType =
        grade === "normal"
          ? "essence_normal"
          : grade === "greater"
            ? "essence_greater"
            : "essence_perfect";
      templates.push({
        category: "essence",
        action: { type, essenceId: recipe.id },
        titleCn: `${recipe.nameCn}（${GRADE_NAMES_CN[grade]}）`,
      });
    }
  }

  templates.push(
    {
      category: "finishing",
      action: { type: "artificer_orb" },
      titleCn: ACTION_NAMES_CN.artificer_orb,
    },
    {
      category: "finishing",
      action: { type: "quality_upgrade" },
      titleCn: ACTION_NAMES_CN.quality_upgrade,
    },
  );

  const runes = db.runes ?? RUNE_DEFS;
  for (const rune of Object.values(runes).sort((left, right) => left.id.localeCompare(right.id))) {
    templates.push({
      category: "finishing",
      action: { type: "socket_rune", runeId: rune.id },
      titleCn: `镶嵌：${rune.nameCn}`,
      rune,
    });
  }

  templates.push(
    {
      category: "finishing",
      action: { type: "breach_quality_cap" },
      titleCn: ACTION_NAMES_CN.breach_quality_cap,
    },
    {
      category: "finishing",
      action: { type: "anoint_emotion", notableCn: "待选择核心天赋" },
      titleCn: ACTION_NAMES_CN.anoint_emotion,
    },
    {
      category: "finishing",
      action: { type: "vaal" },
      titleCn: ACTION_NAMES_CN.vaal,
    },
  );

  return templates;
}

function safeStepCost(
  item: ItemState,
  action: CraftingAction,
  omens: ActiveOmens,
  prices: PriceTable,
): number {
  try {
    const plan = planOmenUsage(action, omens);
    return calculateStepCost(action, plan, prices, item);
  } catch {
    if (action.type === "socket_rune" && action.runeId) {
      const runePrice = prices.prices[action.runeId];
      if (runePrice !== undefined && Number.isFinite(runePrice)) {
        return runePrice;
      }
    }
    const price = prices.prices[action.type];
    return price !== undefined && Number.isFinite(price) ? price : 0;
  }
}

function dryRunAvailability(
  item: ItemState,
  action: CraftingAction,
  omens: ActiveOmens,
  db: GameDatabase,
  prices: PriceTable,
): { available: boolean; stepCostDivine: number; reason?: string } {
  try {
    const outcome = applyAction(item, action, omens, mulberry32(1), db, prices);
    return { available: true, stepCostDivine: outcome.stepCostDivine };
  } catch (error) {
    if (error instanceof CraftingError) {
      return {
        available: false,
        stepCostDivine: safeStepCost(item, action, omens, prices),
        reason: error.message,
      };
    }
    throw error;
  }
}

function recommendedOmensFor(
  action: CraftingAction,
  omens: ActiveOmens,
  hasWasteAbyssal: boolean,
): OmenId[] | undefined {
  const recommended = new Set<OmenId>();
  try {
    for (const omen of planOmenUsage(action, omens).consumedOmens) {
      recommended.add(omen);
    }
  } catch {
    // 冲突预兆会由可用性检查报告，不在推荐列表中重复推断。
  }
  if (action.type === "annul" && hasWasteAbyssal) {
    recommended.add("omen_of_light");
  }
  return recommended.size > 0 ? [...recommended] : undefined;
}

function preferredGrade(
  direction: CraftingDirectionDef | undefined,
  ilvl: number,
): "normal" | "greater" | "perfect" {
  if (!direction) {
    return "normal";
  }
  const minTier = direction.preferredMinTier ?? 2;
  if (ilvl >= 50 && minTier <= 2) {
    return "perfect";
  }
  if (ilvl >= 35) {
    return "greater";
  }
  return "normal";
}

function currencyPriority(
  type: CraftingActionType,
  direction: CraftingDirectionDef | undefined,
  ilvl: number,
): number {
  const grade = actionGrade(type);
  if (!grade) {
    return 0;
  }
  const target = preferredGrade(direction, ilvl);
  if (grade === target) {
    return 1000;
  }
  if (!direction) {
    if (grade === "greater") {
      return 950;
    }
    if (grade === "perfect") {
      return 900;
    }
    return 0;
  }
  if (grade === "normal") {
    return 930;
  }
  if (grade === "greater") {
    return 965;
  }
  return 930;
}

interface ScoreContext {
  item: ItemState;
  base: BaseItemDef;
  direction?: CraftingDirectionDef;
  effectiveModGroupIds: string[];
  matchedEffectiveCount: number;
  fullAffixes: boolean;
  affixesReadyForFinishing: boolean;
  finishingComplete: boolean;
  wasteAbyssalCount: number;
  fracturableCount: number;
  omens: ActiveOmens;
  distribution: ActionDistribution | null;
}

function scoreAction(
  action: CraftingAction,
  context: ScoreContext,
): { score: number; reason: string } {
  const { item, direction, omens, distribution } = context;
  if (item.corrupted) {
    return { score: 0, reason: "装备已腐化，当前没有任何可继续修改的动作。" };
  }

  if (item.pendingDesecration) {
    if (action.type === "reveal_desecrate") {
      return {
        score: 1300,
        reason: "存在待揭示的深渊词缀，先到灵魂之井完成三选一，再决定保留或清理。",
      };
    }
    return { score: 100, reason: "必须先在灵魂之井揭示待处理深渊词缀。" };
  }

  if (context.wasteAbyssalCount > 0) {
    if (action.type === "annul") {
      return {
        score: omens.omen_of_light ? 1200 : 1150,
        reason: omens.omen_of_light
          ? "检测到不符合方向的深渊废词，已启用光明预兆：先用剥离石定点清理。"
          : "检测到不符合方向的深渊废词，建议开启光明预兆后用剥离石定点清理。",
      };
    }
  }

  if (item.rarity === "normal") {
    if (action.type.endsWith("transmute")) {
      const gradeScore = currencyPriority(action.type, direction, item.ilvl);
      if (gradeScore > 0) {
        return {
          score: 1100 + gradeScore / 100,
          reason: direction
            ? `普通底材启动：该方向优先使用${ACTION_NAMES_CN[action.type]}，尽量抬高起始词缀阶级。`
            : `普通底材启动：先用${ACTION_NAMES_CN[action.type]}进入魔法阶段，未选方向时默认低成本通货。`,
        };
      }
    }
    if (action.type === "alchemy") {
      return {
        score: direction ? 900 : 960,
        reason: direction
          ? "点金石会直接生成 4 条随机稀有词缀，适合无方向时铺量；已选方向时优先级低于定向蜕变。"
          : "未选方向时可用点金石快速获得 4 词缀稀有装备。",
      };
    }
    if (action.type.startsWith("essence_")) {
      return {
        score: direction ? 840 : 620,
        reason: direction
          ? "精髓可保证单条词缀；白板阶段仍先用蜕变建立魔法底，再按需使用精髓。"
          : "可用精髓保证词缀，但未选方向时不优先推荐。",
      };
    }
    if (FINISHING_ACTION_TYPES.has(action.type)) {
      return { score: 300, reason: "白板阶段应先建立词缀基础，开孔/品质/符文/腐化放到后面。" };
    }
    return { score: 180, reason: "当前稀有度不适合该动作。" };
  }

  if (item.rarity === "magic") {
    const limits = context.item.mods.length < 2;
    if (action.type.endsWith("augment") && limits) {
      const gradeScore = currencyPriority(action.type, direction, item.ilvl);
      if (gradeScore > 0) {
        return {
          score: 1100 + gradeScore / 100,
          reason: direction
            ? `魔法底已就绪：先用${ACTION_NAMES_CN[action.type]}补第二条词缀，再决定是否富豪。`
            : `魔法底尚有空槽：优先用${ACTION_NAMES_CN[action.type]}补齐第二条词缀。`,
        };
      }
    }
    if (action.type.endsWith("regal")) {
      const gradeScore = currencyPriority(action.type, direction, item.ilvl);
      if (gradeScore > 0) {
        return {
          score: limits ? 880 + gradeScore / 100 : 1100 + gradeScore / 100,
          reason: limits
            ? "魔法装备仍有空槽，建议先增幅补满再做富豪升级。"
            : direction
              ? `魔法词缀已满：用${ACTION_NAMES_CN[action.type]}升级稀有并继续冲方向词缀。`
              : `魔法词缀已满：用${ACTION_NAMES_CN[action.type]}升级稀有装备。`,
        };
      }
    }
    if (action.type.startsWith("essence_")) {
      return {
        score: direction && (distribution?.effectiveHitProbability ?? 0) > 0 ? 930 : 560,
        reason: "精髓可提供保证词缀；是否优先取决于当前方向与槽位冲突。",
      };
    }
    if (action.type === "desecrate") {
      return { score: direction ? 760 : 600, reason: "魔法阶段可预留空槽给深渊词缀，但通常先补基础词缀。" };
    }
    if (FINISHING_ACTION_TYPES.has(action.type)) {
      return { score: 300, reason: "魔法阶段应先确定稀有路线，再执行收尾工艺。" };
    }
    return { score: 180, reason: "当前魔法阶段不是最高优先动作。" };
  }

  const openAffixSlots = context.item.mods.filter((mod) => mod.revealed !== false).length < 6;

  if (action.type === "exalt" || action.type === "greater_exalt" || action.type === "perfect_exalt") {
    if (!context.fullAffixes) {
      const gradeScore = currencyPriority(action.type, direction, item.ilvl);
      return {
        score: 1100 + gradeScore / 100,
        reason: direction
          ? `稀有装备仍有空词缀槽：优先使用${ACTION_NAMES_CN[action.type]}补充方向词缀（已命中 ${context.matchedEffectiveCount} 条有效词缀）。`
          : `稀有装备仍有空词缀槽：可用${ACTION_NAMES_CN[action.type]}继续补词。`,
      };
    }
    return { score: 520, reason: "稀有词缀已满，崇高石无法继续加词。" };
  }

  if (action.type === "chaos" || action.type === "greater_chaos" || action.type === "perfect_chaos") {
    const gradeScore = currencyPriority(action.type, direction, item.ilvl);
    if (!context.fullAffixes) {
      return {
        score: 650 + gradeScore / 100,
        reason: "尚有空格时优先补词；混沌更适合满词后重做或清杂。",
      };
    }
    if (!context.affixesReadyForFinishing) {
      return {
        score: 1100 + gradeScore / 100,
        reason: direction
          ? `词缀已满但仅命中 ${context.matchedEffectiveCount} 条有效词缀：用${ACTION_NAMES_CN[action.type]}继续换词。`
          : `词缀已满：可用${ACTION_NAMES_CN[action.type]}继续重做词缀。`,
      };
    }
    return { score: 600, reason: "有效词缀已达标，优先完成收尾工艺而不是继续混沌重做。" };
  }

  if (action.type.startsWith("essence_")) {
    const effective = (distribution?.effectiveHitProbability ?? 0) > 0;
    return {
      score: effective ? 960 : 430,
      reason: effective
        ? "精髓可保证命中的方向有效词缀；在主路线通货之后作为定向补词选择。"
        : "该精髓不直接命中当前方向，通常作为低成本替代或补特定词缀。",
    };
  }

  if (action.type === "desecrate") {
    return {
      score: openAffixSlots && direction ? 860 : 500,
      reason: openAffixSlots
        ? "当前有空词缀槽，可打深渊词；先补基础方向词缀，再视需要进入深渊流程。"
        : "没有空词缀槽，无法打上新的深渊占位。",
    };
  }

  if (action.type === "fracture") {
    const canFracture = context.fracturableCount >= 4;
    return {
      score: canFracture && direction && context.matchedEffectiveCount > 0 ? 940 : 420,
      reason: canFracture
        ? context.matchedEffectiveCount > 0
          ? "已满足 4 条可破裂词缀且存在有效词缀；合成方向基本成型后可考虑破裂锁定，但锁错不可逆。"
          : "已满足破裂门槛，但当前没有命中有效词缀，不建议锁定。"
        : `可破裂词缀仅 ${context.fracturableCount} 条，未达到 4 条门槛。`,
    };
  }

  if (action.type === "annul") {
    return {
      score: context.wasteAbyssalCount > 0 ? 1150 : 460,
      reason: context.wasteAbyssalCount > 0
        ? "检测到深渊废词，应先用剥离石清理。"
        : "剥离石适合在词缀满且需要腾出可控空槽时使用；普通错词优先级较低。",
    };
  }

  if (action.type === "divine") {
    return {
      score: context.affixesReadyForFinishing ? 900 : 360,
      reason: context.affixesReadyForFinishing
        ? "词缀结构与方向已基本完成，可在收尾阶段重掷数值。"
        : "词缀尚未定型时不必消耗神圣石洗数值。",
    };
  }

  if (action.type === "hinekora_lock") {
    return {
      score: 700,
      reason: "发辫预示用于预览下一手高风险通货结果；未指定下一手时保持较低优先级。",
    };
  }

  const socketlessAccessory = SOCKETLESS_ACCESSORY_SLOTS.has(context.base.slot);

  if (action.type === "artificer_orb") {
    if (socketlessAccessory) {
      return {
        score: 40,
        reason:
          "戒指、腰带和项链按无孔位饰品处理：不推荐用巧匠石开孔，改用催化剂/品质或对应涂油收尾。",
      };
    }
    return {
      score: context.affixesReadyForFinishing && context.item.sockets < context.item.maxSockets ? 1190 : 320,
      reason: context.affixesReadyForFinishing
        ? `主词缀已达标，当前孔数 ${context.item.sockets}/${context.item.maxSockets}：先用巧匠石开孔。`
        : "先完成词缀方向，再使用巧匠石开孔；提前开孔不影响词缀但会分散预算。",
    };
  }

  if (action.type === "quality_upgrade") {
    const qualityMethod = context.base.qualityType === "catalyst" ? "催化剂" : "品质强化";
    return {
      score: context.affixesReadyForFinishing && context.item.quality < context.item.qualityCap ? 1180 : 310,
      reason: context.affixesReadyForFinishing
        ? `主词缀已达标，当前品质 ${context.item.quality}/${context.item.qualityCap}：用${qualityMethod}补齐品质并按缺失比例计费。`
        : "先完成词缀方向，再补品质；品质强化本身不会破坏词缀。",
    };
  }

  if (action.type === "socket_rune") {
    if (socketlessAccessory) {
      return {
        score: 40,
        reason: "戒指、腰带和项链按无孔位饰品处理：不推荐镶嵌符文，优先完成催化剂/品质或对应涂油。",
      };
    }
    const emptySockets = Math.max(0, context.item.sockets - context.item.socketedRunes.length);
    return {
      score: context.affixesReadyForFinishing && emptySockets > 0 ? 1170 : 300,
      reason: context.affixesReadyForFinishing
        ? `已有 ${emptySockets} 个空孔：镶嵌与当前部位兼容的符文。`
        : "词缀方向尚未完成，符文镶嵌放到收尾阶段。",
    };
  }

  if (action.type === "breach_quality_cap") {
    const isAmulet = context.base.slot === "amulet";
    return {
      score:
        context.affixesReadyForFinishing &&
        isAmulet &&
        context.item.qualityCap < 40
          ? 1160
          : isAmulet
            ? 280
            : 120,
      reason: isAmulet
        ? context.item.qualityCap < 40
          ? "项链品质上限尚未达到 40：使用裂隙精华突破上限，并为催化剂 +3→+4 做准备。"
          : "项链品质上限已达 40。"
        : "裂隙品质突破仅适用于项链。",
    };
  }

  if (action.type === "anoint_emotion") {
    const isAmulet = context.base.slot === "amulet";
    return {
      score:
        context.affixesReadyForFinishing && isAmulet && !context.item.anointedNotable
          ? 1150
          : isAmulet
            ? 260
            : 120,
      reason: isAmulet
        ? context.item.anointedNotable
          ? `项链已涂油「${context.item.anointedNotable}」；重涂会覆盖并再次消耗情感。`
          : "项链尚未涂油：在主词缀与品质完成后选择核心天赋。"
        : "液化情感涂油仅适用于项链。",
    };
  }

  if (action.type === "vaal") {
    return {
      score: context.finishingComplete && context.affixesReadyForFinishing ? 1210 : 160,
      reason: context.finishingComplete && context.affixesReadyForFinishing
        ? "词缀、孔数、品质、符文及项链涂油均已完成：最后使用瓦尔宝珠腐化锁死，操作不可逆。"
        : "腐化会锁死装备，必须等所有词缀与收尾工艺完成后再使用。",
    };
  }

  return { score: 200, reason: "当前状态下不是最高优先操作。" };
}

function formatCost(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function cardSubtitle(
  card: Pick<AvailableActionCard, "available" | "stepCostDivine" | "effectiveHitProbability" | "distribution">,
  unavailableReason?: string,
): string {
  if (!card.available) {
    return unavailableReason ?? "当前状态不可用";
  }
  const costPart = `${formatCost(card.stepCostDivine)} 神圣石`;
  if (card.distribution) {
    const rate = ((card.effectiveHitProbability ?? 0) * 100).toFixed(1);
    return `${costPart} · 有效命中 ${rate}%`;
  }
  return `${costPart} · 不产生随机词缀`;
}

/**
 * 计算当前装备状态下全部可用/不可用动作，并按做装方向与装备阶段动态置顶推荐。
 */
export function getAvailableActions(
  item: ItemState,
  omens: ActiveOmens = {},
  options: { directionId?: string | null; customModGroupIds?: string[] } = {},
  db: GameDatabase = SAMPLE_DATABASE,
  prices: PriceTable = db.prices,
): { available: AvailableActionCard[]; unavailable: AvailableActionCard[] } {
  const base = getBaseDef(item, db);
  const direction = options.directionId
    ? (db.directions ?? []).find((entry) => entry.id === options.directionId)
    : undefined;
  const effectiveModGroupIds = resolveEffectiveModGroupIds(
    options.directionId,
    options.customModGroupIds,
    db,
  );
  const effectiveSet = new Set(effectiveModGroupIds);
  const revealedMods = item.mods.filter((mod) => mod.revealed !== false);
  const matchedEffectiveGroups = new Set(
    revealedMods
      .filter((mod) => effectiveSet.has(mod.modGroupId) || effectiveSet.has(mod.modGroup))
      .map((mod) => mod.modGroupId),
  );
  const matchedEffectiveCount = matchedEffectiveGroups.size;
  const wasteAbyssalCount = effectiveModGroupIds.length === 0
    ? 0
    : revealedMods.filter(
        (mod) =>
          mod.source === "desecrated" &&
          !effectiveSet.has(mod.modGroupId) &&
          !effectiveSet.has(mod.modGroup),
      ).length;
  const fullAffixes =
    item.rarity === "rare" &&
    revealedMods.length >= base.maxPrefixes + base.maxSuffixes;
  const effectiveTargetCount =
    effectiveModGroupIds.length > 0
      ? Math.min(3, effectiveModGroupIds.length)
      : 0;
  const affixesReadyForFinishing =
    fullAffixes &&
    (effectiveModGroupIds.length === 0 || matchedEffectiveCount >= effectiveTargetCount);
  const socketsFull = item.sockets >= item.maxSockets;
  const runesFull = item.socketedRunes.length >= item.sockets;
  const socketFinishingComplete =
    SOCKETLESS_ACCESSORY_SLOTS.has(base.slot) || (socketsFull && runesFull);
  const qualityFull = item.quality >= item.qualityCap;
  const amuletFinishingComplete =
    base.slot !== "amulet" ||
    (item.qualityCap >= 40 && Boolean(item.anointedNotable));
  const finishingComplete =
    affixesReadyForFinishing &&
    socketFinishingComplete &&
    qualityFull &&
    amuletFinishingComplete;
  const fracturableCount = revealedMods.filter(
    (mod) =>
      mod.source !== "fractured" &&
      mod.source !== "desecrated",
  ).length;

  const templates = listActionTemplates(item, omens, db);
  const cards: AvailableActionCard[] = templates.map((template) => {
    const dryRun = dryRunAvailability(item, template.action, omens, db, prices);
    const distribution = dryRun.available
      ? computeActionModDistribution(
          item,
          template.action,
          omens,
          effectiveModGroupIds,
          db,
        )
      : null;
    const scoring = scoreAction(template.action, {
      item,
      base,
      direction,
      effectiveModGroupIds,
      matchedEffectiveCount,
      fullAffixes,
      affixesReadyForFinishing,
      finishingComplete,
      wasteAbyssalCount,
      fracturableCount,
      omens,
      distribution,
    });
    const recommendedOmens = recommendedOmensFor(
      template.action,
      omens,
      wasteAbyssalCount > 0,
    );
    const id = `${template.category}:${template.action.type}${
      template.action.essenceId ? `:${template.action.essenceId}` : ""
    }${template.action.runeId ? `:${template.action.runeId}` : ""}`;
    const card: AvailableActionCard = {
      id,
      category: template.category,
      titleCn: template.titleCn,
      subtitleCn: "",
      action: template.action,
      recommendedOmens,
      available: dryRun.available,
      unavailableReasonCn: dryRun.available ? undefined : dryRun.reason,
      priorityScore: scoring.score,
      isRecommended: false,
      recommendReasonCn: scoring.reason,
      stepCostDivine: dryRun.stepCostDivine,
      effectiveHitProbability: distribution ? distribution.effectiveHitProbability : null,
      distribution,
      guide: guideFor(template.action, db, item, template.rune),
    };
    card.subtitleCn = cardSubtitle(card, dryRun.reason);
    return card;
  });

  const sortCards = (left: AvailableActionCard, right: AvailableActionCard): number => {
    if (right.priorityScore !== left.priorityScore) {
      return right.priorityScore - left.priorityScore;
    }
    const categoryDifference =
      CARD_CATEGORY_ORDER[left.category] - CARD_CATEGORY_ORDER[right.category];
    if (categoryDifference !== 0) {
      return categoryDifference;
    }
    return left.id.localeCompare(right.id);
  };

  const available = cards.filter((card) => card.available).sort(sortCards);
  const unavailable = cards.filter((card) => !card.available).sort(sortCards);
  if (available[0]) {
    available[0].isRecommended = true;
    available[0].recommendReasonCn = `【最优先】${available[0].recommendReasonCn}`;
  }

  return { available, unavailable };
}
