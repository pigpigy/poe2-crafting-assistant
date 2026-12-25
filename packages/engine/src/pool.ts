import type {
  ActiveOmens,
  AffixSide,
  AppliedMod,
  BaseItemDef,
  GameDatabase,
  ItemRarity,
  ItemState,
  ModGroupDef,
  ModTierDef,
  PoolExclusion,
} from "./types.js";

export type ModPoolKind = "natural" | "desecrated";

export interface PoolOptions {
  /** 不传则前后缀都参与；传入则只保留这些侧别。 */
  sides?: AffixSide[];
  pool?: ModPoolKind;
  /** 蜕变为魔法、富豪变稀有等动作应按目标稀有度计算槽位上限。 */
  rarityOverride?: ItemRarity;
  /** 高级=35、完美=50。 */
  minModLevel?: number;
}

export interface PoolCandidate {
  group: ModGroupDef;
  tier: ModTierDef;
  side: AffixSide;
  weight: number;
}

export interface AvailablePool {
  candidates: PoolCandidate[];
  exclusions: PoolExclusion[];
  denominatorWeight: number;
  eligibleGroups: number;
  eligibleTiers: number;
  sideLimits: Record<AffixSide, number>;
}

export function getBaseDef(item: ItemState, db: GameDatabase): BaseItemDef {
  const base = db.bases[item.baseId];
  if (!base) {
    throw new Error(`未知基底：${item.baseId}`);
  }
  return base;
}

export function getSideLimits(
  item: ItemState,
  db: GameDatabase,
  rarityOverride?: ItemRarity,
): Record<AffixSide, number> {
  const base = getBaseDef(item, db);
  const rarity = rarityOverride ?? item.rarity;
  if (rarity === "normal") {
    return { prefix: 0, suffix: 0 };
  }
  if (rarity === "magic") {
    return {
      prefix: Math.min(base.maxPrefixes, 1),
      suffix: Math.min(base.maxSuffixes, 1),
    };
  }
  let extraSuffixes = 0;
  for (const runeId of item.socketedRunes ?? []) {
    const rune = db.runes?.[runeId];
    if (rune?.extraSuffixes) {
      extraSuffixes += rune.extraSuffixes;
    }
  }
  return { prefix: base.maxPrefixes, suffix: base.maxSuffixes + extraSuffixes };
}

function countSide(mods: AppliedMod[], side: AffixSide): number {
  return mods.reduce((count, mod) => count + (mod.side === side ? 1 : 0), 0);
}

function sideMatchesTags(group: ModGroupDef, base: BaseItemDef): boolean {
  if (group.requiredBaseTags && !group.requiredBaseTags.every((tag) => base.tags.includes(tag))) {
    return false;
  }
  if (group.excludedBaseTags && group.excludedBaseTags.some((tag) => base.tags.includes(tag))) {
    return false;
  }
  return true;
}

function excludeTiers(
  exclusions: PoolExclusion[],
  group: ModGroupDef,
  reason: string,
): void {
  for (const tier of group.tiers) {
    exclusions.push({
      modGroupId: group.modGroup,
      tierId: tier.id,
      side: group.side,
      reason,
    });
  }
}

/**
 * 精确过滤当前可出现词缀池。
 * 任一不可行原因都会写入 exclusions，便于概率报告解释分母。
 */
export function buildAvailablePool(
  item: ItemState,
  db: GameDatabase,
  options: PoolOptions = {},
): AvailablePool {
  const base = getBaseDef(item, db);
  const sideLimits = getSideLimits(item, db, options.rarityOverride);
  const allowedSides = new Set<AffixSide>(options.sides ?? ["prefix", "suffix"]);
  const sourceGroups = options.pool === "desecrated" ? db.abyssalModGroups : db.modGroups;
  const existingGroups = new Set(item.mods.map((mod) => mod.modGroup));
  const currentCounts = {
    prefix: countSide(item.mods, "prefix"),
    suffix: countSide(item.mods, "suffix"),
  };

  const candidates: PoolCandidate[] = [];
  const exclusions: PoolExclusion[] = [];

  const unlockedPools = new Set<string>();
  for (const runeId of item.socketedRunes ?? []) {
    const rune = db.runes?.[runeId];
    if (rune?.unlockModPool) {
      unlockedPools.add(rune.unlockModPool);
    }
  }

  for (const group of sourceGroups) {
    if (group.requiredUnlockedPool && !unlockedPools.has(group.requiredUnlockedPool)) {
      excludeTiers(exclusions, group, `需要镶嵌解锁「${group.requiredUnlockedPool}」的绑定符文`);
      continue;
    }
    if (!sideMatchesTags(group, base)) {
      excludeTiers(exclusions, group, "基底 tag 不匹配");
      continue;
    }
    if (existingGroups.has(group.modGroup)) {
      excludeTiers(exclusions, group, "同 modGroup 已存在");
      continue;
    }
    if (!allowedSides.has(group.side)) {
      excludeTiers(exclusions, group, "预兆/动作限定侧别");
      continue;
    }
    if (currentCounts[group.side] >= sideLimits[group.side]) {
      excludeTiers(
        exclusions,
        group,
        `${group.side === "prefix" ? "前缀" : "后缀"}已满（${currentCounts[group.side]}/${sideLimits[group.side]}）`,
      );
      continue;
    }

    let addedGroup = false;
    for (const tier of group.tiers) {
      if (tier.requiredLevel > item.ilvl) {
        exclusions.push({
          modGroupId: group.modGroup,
          tierId: tier.id,
          side: group.side,
          reason: `物品等级不足（需要 ${tier.requiredLevel}，当前 ${item.ilvl}）`,
        });
        continue;
      }
      if (options.minModLevel !== undefined && tier.requiredLevel < options.minModLevel) {
        exclusions.push({
          modGroupId: group.modGroup,
          tierId: tier.id,
          side: group.side,
          reason: `低于本次通货最低词缀等级 ${options.minModLevel}`,
        });
        continue;
      }
      if (tier.weight <= 0) {
        exclusions.push({
          modGroupId: group.modGroup,
          tierId: tier.id,
          side: group.side,
          reason: "权重为 0",
        });
        continue;
      }
      candidates.push({
        group,
        tier,
        side: group.side,
        weight: tier.weight,
      });
      addedGroup = true;
    }

    if (!addedGroup) {
      // 所有 Tier 都因 ilvl/minModLevel 被排除时无需额外记录。
      continue;
    }
  }

  return {
    candidates,
    exclusions,
    denominatorWeight: candidates.reduce((sum, candidate) => sum + candidate.weight, 0),
    eligibleGroups: new Set(candidates.map((candidate) => candidate.group.modGroup)).size,
    eligibleTiers: candidates.length,
    sideLimits,
  };
}

export function groupPoolCandidates(
  candidates: PoolCandidate[],
): Map<string, PoolCandidate[]> {
  const grouped = new Map<string, PoolCandidate[]>();
  for (const candidate of candidates) {
    const bucket = grouped.get(candidate.group.modGroup);
    if (bucket) {
      bucket.push(candidate);
    } else {
      grouped.set(candidate.group.modGroup, [candidate]);
    }
  }
  return grouped;
}

/**
 * 返回削减预兆实际会锁定的候选：先应用左/右旋擦除侧别，再取非破裂词缀中最低 requiredLevel。
 * 两个相反侧别同时启用时返回空数组（实际执行会在动作校验阶段拒绝）。
 */
export function getWhittlingCandidates(item: ItemState, omens: ActiveOmens): AppliedMod[] {
  const left = Boolean(omens.sinistral_erasure);
  const right = Boolean(omens.dextral_erasure);
  if (left && right) {
    return [];
  }

  let eligible = item.mods.filter(
    (mod) => mod.source !== "fractured" && mod.revealed !== false,
  );
  if (left) {
    eligible = eligible.filter((mod) => mod.side === "prefix");
  } else if (right) {
    eligible = eligible.filter((mod) => mod.side === "suffix");
  }
  if (eligible.length === 0) {
    return [];
  }

  const lowestRequiredLevel = Math.min(...eligible.map((mod) => mod.requiredLevel));
  return eligible.filter((mod) => mod.requiredLevel === lowestRequiredLevel);
}

/**
 * 复现游戏内橙色高亮：仅当削减预兆启用时，列出当前会被锁定的最低级非破裂词缀。
 * 可与 sinistral_erasure / dextral_erasure 叠加。
 */
export function previewWhittlingTargets(
  item: ItemState,
  omens: ActiveOmens,
): AppliedMod[] {
  if (!omens.whittling) {
    return [];
  }
  return getWhittlingCandidates(item, omens);
}

export function formatAppliedMod(mod: AppliedMod): string {
  const sideCn = mod.side === "prefix" ? "前缀" : "后缀";
  if (mod.revealed === false) {
    return `${sideCn} 未揭示的深渊词缀`;
  }
  const text = mod.labelCn.replace("{value}", String(mod.value));
  const sourceCn =
    mod.source === "desecrated"
      ? "深渊"
      : mod.source === "essence"
        ? "精髓"
        : mod.source === "fractured"
          ? "破裂"
          : mod.source === "crafted"
            ? "工艺"
            : "天然";
  return `${sideCn} ${text}（T${mod.tier}，来源：${sourceCn}）`;
}
