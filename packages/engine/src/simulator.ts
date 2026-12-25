import { RUNE_DEFS, SAMPLE_DATABASE } from "./data/sample-1.0.1.js";
import {
  buildAvailablePool,
  formatAppliedMod,
  getBaseDef,
  getSideLimits,
  getWhittlingCandidates,
  groupPoolCandidates,
  type PoolOptions,
} from "./pool.js";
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
  ModSource,
  ModTierDef,
  OmenId,
  PriceTable,
  RiskLevel,
  ActionOutcome,
} from "./types.js";

export interface Rng {
  next(): number;
}

export type RngLike = Rng | (() => number);

/** 可复现的 Mulberry32 PRNG。 */
export function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return {
    next(): number {
      state = (state + 0x6d2b79f5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
    },
  };
}

export function nextRandom(rng: RngLike): number {
  const value = typeof rng === "function" ? rng() : rng.next();
  if (!Number.isFinite(value)) {
    throw new CraftingError("随机数源返回了非有限数");
  }
  return Math.min(0.999999999999, Math.max(0, value));
}

export class CraftingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CraftingError";
  }
}

export interface CreateItemOptions {
  ilvl?: number;
  rarity?: ItemRarity;
  mods?: AppliedMod[];
  quality?: number;
  catalystType?: string | null;
  sockets?: number;
  exceptional?: boolean;
  implicitValue?: number;
}

export function createInitialItem(
  baseId: string,
  options: CreateItemOptions = {},
  db: GameDatabase = SAMPLE_DATABASE,
): ItemState {
  const base = db.bases[baseId];
  if (!base) {
    throw new CraftingError(`未知基底：${baseId}`);
  }
  const exceptional = options.exceptional ?? false;
  const maxSockets = exceptional ? base.exceptionalMaxSockets : base.maxSockets;
  const sockets = options.sockets ?? 0;
  if (!Number.isInteger(sockets) || sockets < 0 || sockets > maxSockets) {
    throw new CraftingError(
      `初始孔数非法：${sockets}（当前基底${exceptional ? "卓越" : "普通"}上限为 ${maxSockets}）`,
    );
  }
  const implicitValue =
    options.implicitValue ??
    (base.implicitMin !== undefined && base.implicitMax !== undefined
      ? Math.round((base.implicitMin + base.implicitMax) / 2)
      : undefined);
  return {
    baseId,
    ilvl: options.ilvl ?? base.defaultIlvl,
    rarity: options.rarity ?? "normal",
    mods: (options.mods ?? []).map((mod) => ({ ...mod })),
    pendingDesecration: null,
    hinekoraLock: null,
    quality: options.quality ?? 20,
    catalystType: options.catalystType ?? null,
    implicitValue,
    sockets,
    maxSockets,
    exceptional,
    socketedRunes: [],
    qualityCap: 20,
    anointedNotable: null,
    corrupted: false,
    totalCostDivine: 0,
    history: [],
    modSerial: 0,
  };
}

/** 兼容旧调用方的别名；新代码可直接使用 createInitialItem。 */
export function createItem(
  baseId: string,
  options: CreateItemOptions = {},
  db: GameDatabase = SAMPLE_DATABASE,
): ItemState {
  return createInitialItem(baseId, options, db);
}

export function cloneItem(item: ItemState): ItemState {
  return {
    ...item,
    mods: item.mods.map((mod) => ({ ...mod })),
    pendingDesecration: item.pendingDesecration
      ? {
          ...item.pendingDesecration,
          candidates: item.pendingDesecration.candidates.map((candidate) => ({ ...candidate })),
        }
      : null,
    hinekoraLock: item.hinekoraLock ? { ...item.hinekoraLock } : null,
    socketedRunes: [...(item.socketedRunes ?? [])],
    history: [...item.history],
  };
}

export const ACTION_NAMES_CN: Record<CraftingActionType, string> = {
  transmute: "蜕变石",
  greater_transmute: "高级蜕变石",
  perfect_transmute: "完美蜕变石",
  augment: "增幅石",
  greater_augment: "高级增幅石",
  perfect_augment: "完美增幅石",
  regal: "富豪石",
  greater_regal: "高级富豪石",
  perfect_regal: "完美富豪石",
  alchemy: "点金石",
  exalt: "崇高石",
  greater_exalt: "高级崇高石",
  perfect_exalt: "完美崇高石",
  chaos: "混沌石",
  greater_chaos: "高级混沌石",
  perfect_chaos: "完美混沌石",
  annul: "剥离石",
  divine: "神圣石",
  fracture: "破裂石",
  vaal: "瓦尔宝珠",
  essence_normal: "普通精髓",
  essence_greater: "高级精髓",
  essence_perfect: "完美精髓",
  desecrate: "深渊渎灵",
  reveal_desecrate: "灵魂之井揭示",
  hinekora_lock: "发辫预示",
  artificer_orb: "巧匠石",
  quality_upgrade: "品质提升",
  socket_rune: "镶嵌符文",
  breach_quality_cap: "裂隙品质突破",
  anoint_emotion: "液化情感涂油",
};

const OMEN_NAMES_CN: Record<OmenId, string> = {
  sinistral_exaltation: "左旋崇高预兆",
  dextral_exaltation: "右旋崇高预兆",
  greater_exaltation: "强效崇高预兆",
  sinistral_coronation: "左旋加冕预兆",
  dextral_coronation: "右旋加冕预兆",
  sinistral_erasure: "左旋擦除预兆",
  dextral_erasure: "右旋擦除预兆",
  whittling: "削减预兆",
  sinistral_annulment: "左旋剥离预兆",
  dextral_annulment: "右旋剥离预兆",
  omen_of_light: "光明预兆",
  sinistral_crystallisation: "左旋结晶预兆",
  dextral_crystallisation: "右旋结晶预兆",
  sinistral_necromancy: "左旋死灵预兆",
  dextral_necromancy: "右旋死灵预兆",
  abyssal_echoes: "深渊回响",
  blessed: "祝福预兆",
};

const EXALT_ACTIONS = new Set<CraftingActionType>(["exalt", "greater_exalt", "perfect_exalt"]);
const REGAL_ACTIONS = new Set<CraftingActionType>(["regal", "greater_regal", "perfect_regal"]);
const CHAOS_ACTIONS = new Set<CraftingActionType>(["chaos", "greater_chaos", "perfect_chaos"]);
const ESSENCE_PERFECT_ACTIONS = new Set<CraftingActionType>(["essence_perfect"]);

export interface OmenPlan {
  side?: AffixSide;
  addCount: number;
  useWhittling: boolean;
  useOmenOfLight: boolean;
  consumedOmens: OmenId[];
  remainingOmens: ActiveOmens;
}

function assertNotBoth(left: boolean | undefined, right: boolean | undefined, label: string): void {
  if (left && right) {
    throw new CraftingError(`不能同时启用左旋与右旋${label}`);
  }
}

/**
 * 计算本次动作真正生效的预兆。未触发的预兆原样保留在 remainingOmens 中。
 */
export function planOmenUsage(action: CraftingAction, omens: ActiveOmens = {}): OmenPlan {
  const remaining: ActiveOmens = { ...omens };
  const consumedOmens: OmenId[] = [];
  const consume = (id: OmenId): void => {
    if (remaining[id]) {
      remaining[id] = false;
      consumedOmens.push(id);
    }
  };

  let side: AffixSide | undefined;
  let addCount = 1;
  let useWhittling = false;
  let useOmenOfLight = false;

  if (EXALT_ACTIONS.has(action.type)) {
    assertNotBoth(remaining.sinistral_exaltation, remaining.dextral_exaltation, "崇高预兆");
    if (remaining.sinistral_exaltation) {
      side = "prefix";
      consume("sinistral_exaltation");
    } else if (remaining.dextral_exaltation) {
      side = "suffix";
      consume("dextral_exaltation");
    }
    if (remaining.greater_exaltation) {
      addCount = 2;
      consume("greater_exaltation");
    }
  } else if (REGAL_ACTIONS.has(action.type)) {
    assertNotBoth(remaining.sinistral_coronation, remaining.dextral_coronation, "加冕预兆");
    if (remaining.sinistral_coronation) {
      side = "prefix";
      addCount = 2;
      consume("sinistral_coronation");
    } else if (remaining.dextral_coronation) {
      side = "suffix";
      addCount = 2;
      consume("dextral_coronation");
    }
  } else if (ESSENCE_PERFECT_ACTIONS.has(action.type)) {
    assertNotBoth(remaining.sinistral_crystallisation, remaining.dextral_crystallisation, "结晶预兆");
    if (remaining.sinistral_crystallisation) {
      side = "prefix";
      consume("sinistral_crystallisation");
    } else if (remaining.dextral_crystallisation) {
      side = "suffix";
      consume("dextral_crystallisation");
    }
  } else if (CHAOS_ACTIONS.has(action.type)) {
    assertNotBoth(remaining.sinistral_erasure, remaining.dextral_erasure, "擦除预兆");
    if (remaining.sinistral_erasure) {
      side = "prefix";
      consume("sinistral_erasure");
    } else if (remaining.dextral_erasure) {
      side = "suffix";
      consume("dextral_erasure");
    }
    if (remaining.whittling) {
      useWhittling = true;
      consume("whittling");
    }
  } else if (action.type === "annul") {
    if (remaining.omen_of_light) {
      useOmenOfLight = true;
      consume("omen_of_light");
    } else {
      assertNotBoth(remaining.sinistral_annulment, remaining.dextral_annulment, "剥离预兆");
      if (remaining.sinistral_annulment) {
        side = "prefix";
        consume("sinistral_annulment");
      } else if (remaining.dextral_annulment) {
        side = "suffix";
        consume("dextral_annulment");
      }
    }
  } else if (action.type === "desecrate") {
    assertNotBoth(remaining.sinistral_necromancy, remaining.dextral_necromancy, "死灵预兆");
    if (remaining.sinistral_necromancy) {
      side = "prefix";
      consume("sinistral_necromancy");
    } else if (remaining.dextral_necromancy) {
      side = "suffix";
      consume("dextral_necromancy");
    }
  } else if (action.type === "reveal_desecrate" && action.reroll) {
    if (!remaining.abyssal_echoes) {
      throw new CraftingError("灵魂之井重骰需要启用深渊回响预兆");
    }
    consume("abyssal_echoes");
  } else if (action.type === "divine") {
    if (remaining.blessed) {
      consume("blessed");
    }
  }

  return {
    side,
    addCount,
    useWhittling,
    useOmenOfLight,
    consumedOmens,
    remainingOmens: remaining,
  };
}

function roundMoney(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function getUnitPrice(prices: PriceTable, key: string): number {
  const price = prices.prices[key];
  if (price === undefined || !Number.isFinite(price) || price < 0) {
    throw new CraftingError(`价格表缺少或包含无效单价：${key}`);
  }
  return price;
}

export function calculateStepCost(
  action: CraftingAction,
  plan: OmenPlan,
  prices: PriceTable,
  item?: ItemState,
): number {
  let total: number;
  if (action.type === "socket_rune") {
    const runePriceKey =
      action.runeId && prices.prices[action.runeId] !== undefined
        ? action.runeId
        : action.type;
    total = getUnitPrice(prices, runePriceKey);
  } else if (action.type === "quality_upgrade" && item) {
    const qualityCap = item.qualityCap > 0 ? item.qualityCap : 20;
    const missingRatio = Math.max(0, qualityCap - item.quality) / qualityCap;
    total = roundMoney(getUnitPrice(prices, action.type) * missingRatio);
  } else {
    total = getUnitPrice(prices, action.type);
  }
  for (const omen of plan.consumedOmens) {
    total += getUnitPrice(prices, omen);
  }
  return roundMoney(total);
}

function formatMoney(value: number): string {
  return Number.isInteger(value) ? String(value) : String(roundMoney(value));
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

function pickWeighted<T>(
  items: T[],
  weightOf: (item: T) => number,
  rng: RngLike,
): T {
  if (items.length === 0) {
    throw new CraftingError("候选池为空，无法随机抽取");
  }
  const total = items.reduce((sum, item) => sum + weightOf(item), 0);
  if (total <= 0) {
    throw new CraftingError("候选池权重和必须大于 0");
  }
  let roll = nextRandom(rng) * total;
  for (const item of items) {
    const weight = weightOf(item);
    if (roll < weight) {
      return item;
    }
    roll -= weight;
  }
  return items[items.length - 1]!;
}

function pickUniform<T>(items: T[], rng: RngLike): T {
  if (items.length === 0) {
    throw new CraftingError("没有可随机选择的候选");
  }
  const index = Math.min(items.length - 1, Math.floor(nextRandom(rng) * items.length));
  return items[index]!;
}

function rollBetween(min: number, max: number, rng: RngLike): number {
  if (min === max) {
    return min;
  }
  return min + Math.floor(nextRandom(rng) * (max - min + 1));
}

function nextModSerial(item: ItemState): number {
  const next = (item.modSerial ?? item.mods.length) + 1;
  item.modSerial = next;
  return next;
}

function makeAppliedMod(
  item: ItemState,
  group: ModGroupDef,
  tier: ModTierDef,
  rng: RngLike,
  source: ModSource = "natural",
  idOverride?: string,
): AppliedMod {
  const serial = idOverride ? (item.modSerial ?? item.mods.length) : nextModSerial(item);
  return {
    id: idOverride ?? `mod-${serial}`,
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
    value: rollBetween(tier.min, tier.max, rng),
    labelCn: tier.labelCn,
  };
}

function makePoolError(exclusions: string[]): CraftingError {
  const sample = exclusions.slice(0, 3).join("；");
  return new CraftingError(
    `当前可出现词缀池为空，无法继续操作${sample ? `（${sample}）` : ""}`,
  );
}

function drawFromPool(
  item: ItemState,
  db: GameDatabase,
  rng: RngLike,
  options: PoolOptions,
): AppliedMod {
  const pool = buildAvailablePool(item, db, options);
  if (pool.candidates.length === 0) {
    const reasons = [...new Set(pool.exclusions.map((entry) => entry.reason))];
    throw makePoolError(reasons);
  }
  const candidate = pickWeighted(pool.candidates, (entry) => entry.weight, rng);
  return makeAppliedMod(item, candidate.group, candidate.tier, rng, "natural");
}

function assertNotCorrupted(item: ItemState): void {
  if (item.corrupted) {
    throw new CraftingError("装备已腐化，拒绝任何后续修改");
  }
}

function assertNoPendingDesecration(item: ItemState): void {
  if (item.pendingDesecration) {
    throw new CraftingError("存在未揭示的深渊词缀，必须先执行灵魂之井揭示");
  }
}

function rarityLabelCn(rarity: ItemRarity): string {
  return rarity === "normal" ? "普通" : rarity === "magic" ? "魔法" : "稀有";
}

function assertRarity(
  item: ItemState,
  allowed: ItemRarity[],
  actionName: string,
): void {
  if (!allowed.includes(item.rarity)) {
    const allowedCn = allowed.map(rarityLabelCn).join("或");
    throw new CraftingError(
      `${actionName}要求${allowedCn}装备，当前为${rarityLabelCn(item.rarity)}`,
    );
  }
}

function sideCount(item: ItemState, side: AffixSide): number {
  return item.mods.filter((mod) => mod.side === side).length;
}

function assertOpenSlots(
  item: ItemState,
  db: GameDatabase,
  side: AffixSide | undefined,
  needed: number,
  actionName: string,
): void {
  const limits = getSideLimits(item, db);
  if (side) {
    const open = limits[side] - sideCount(item, side);
    if (open < needed) {
      throw new CraftingError(
        `${actionName}需要 ${needed} 个${side === "prefix" ? "前缀" : "后缀"}槽位，当前仅剩 ${open} 个`,
      );
    }
    return;
  }
  const open = limits.prefix + limits.suffix - item.mods.length;
  if (open < needed) {
    throw new CraftingError(`${actionName}需要 ${needed} 个空词缀槽位，当前仅剩 ${open} 个`);
  }
}

function removeModAt(state: ItemState, index: number): AppliedMod {
  const [removed] = state.mods.splice(index, 1);
  if (!removed) {
    throw new CraftingError("移除词缀失败：索引不存在");
  }
  return removed;
}

function addMod(state: ItemState, mod: AppliedMod): void {
  state.mods.push(mod);
}

function formatOmenList(plan: OmenPlan): string {
  return plan.consumedOmens.map((omen) => OMEN_NAMES_CN[omen]).join("、");
}

function riskTagsFor(risk: RiskLevel, actionType: CraftingActionType): string[] {
  if (risk === "destructive") {
    return ["不可逆", "腐化锁定", "毁底/锁死风险"];
  }
  if (risk === "irreversible") {
    return ["不可逆", "词缀被锁定"];
  }
  if (risk === "consumes_quality") {
    return ["消耗品质"];
  }
  if (risk === "economic_loss") {
    return actionType === "divine" ? ["数值可能下降"] : ["可能损失已有词缀"];
  }
  return [];
}

function riskLabel(risk: RiskLevel): string {
  const labels: Record<RiskLevel, string> = {
    safe: "安全",
    economic_loss: "经济/词缀损失",
    consumes_quality: "消耗品质",
    irreversible: "不可逆",
    destructive: "毁底/锁死",
  };
  return labels[risk];
}

function sampleAbyssalCandidates(
  state: ItemState,
  db: GameDatabase,
  side: AffixSide,
  rng: RngLike,
  count: number,
): AppliedMod[] {
  const pool = buildAvailablePool(state, db, { pool: "desecrated", sides: [side] });
  if (pool.eligibleGroups < count) {
    throw new CraftingError(
      `深渊词池在${side === "prefix" ? "前缀" : "后缀"}侧仅有 ${pool.eligibleGroups} 个可选词缀组，不足 ${count} 选 1`,
    );
  }

  const grouped = [...groupPoolCandidates(pool.candidates).entries()];
  const remaining = grouped.map(([modGroup, candidates]) => ({
    modGroup,
    candidates,
    weight: candidates.reduce((sum, candidate) => sum + candidate.weight, 0),
  }));
  const result: AppliedMod[] = [];

  for (let index = 0; index < count; index += 1) {
    const chosenGroup = pickWeighted(remaining, (entry) => entry.weight, rng);
    const chosenCandidate = pickWeighted(
      chosenGroup.candidates,
      (candidate) => candidate.weight,
      rng,
    );
    const candidate = makeAppliedMod(
      state,
      chosenCandidate.group,
      chosenCandidate.tier,
      rng,
      "desecrated",
      `candidate-${index + 1}`,
    );
    result.push(candidate);
    const removeIndex = remaining.findIndex((entry) => entry.modGroup === chosenGroup.modGroup);
    remaining.splice(removeIndex, 1);
  }

  return result;
}

interface ExecuteResult {
  state: ItemState;
  remainingOmens: ActiveOmens;
  consumedOmens: OmenId[];
  removedMods: AppliedMod[];
  addedMods: AppliedMod[];
  riskLevel: RiskLevel;
  riskTags: string[];
  stepCostDivine: number;
  logs: string[];
  desecrationCandidates?: AppliedMod[];
}

function executeAction(
  input: ItemState,
  action: CraftingAction,
  omens: ActiveOmens,
  rng: RngLike,
  db: GameDatabase,
  prices: PriceTable,
): ExecuteResult {
  const state = cloneItem(input);
  assertNotCorrupted(state);
  getBaseDef(state, db);

  const actionName = ACTION_NAMES_CN[action.type] ?? action.type;
  if (action.type !== "reveal_desecrate" && action.type !== "desecrate") {
    assertNoPendingDesecration(state);
  }
  if (action.type === "desecrate") {
    assertNoPendingDesecration(state);
  }

  if ((action.type === "divine" || action.type === "hinekora_lock") && state.hinekoraLock) {
    if (action.type === "hinekora_lock") {
      throw new CraftingError("装备已处于发辫预示锁定状态，请先执行预示操作或使用神圣石重置");
    }
  }

  const usesLockedSeed =
    Boolean(state.hinekoraLock) &&
    action.type !== "divine" &&
    action.type !== "hinekora_lock";
  const effectiveRng: RngLike = usesLockedSeed
    ? mulberry32(state.hinekoraLock!.seed)
    : rng;

  const omenPlan = planOmenUsage(action, omens);
  const stepCostDivine = calculateStepCost(action, omenPlan, prices, state);
  const removedMods: AppliedMod[] = [];
  const addedMods: AppliedMod[] = [];
  const logs: string[] = [`执行${actionName}`];
  let riskLevel: RiskLevel = "safe";
  let desecrationCandidates: AppliedMod[] | undefined;

  if (omenPlan.consumedOmens.length > 0) {
    const omenCost = omenPlan.consumedOmens.reduce(
      (sum, omen) => sum + getUnitPrice(prices, omen),
      0,
    );
    logs.push(
      `消耗预兆：${formatOmenList(omenPlan)}（${formatMoney(omenCost)} 神圣石）`,
    );
  }

  const minModLevel = actionMinModLevel(action.type);

  try {
    switch (action.type) {
      case "transmute":
      case "greater_transmute":
      case "perfect_transmute": {
        assertRarity(state, ["normal"], actionName);
        if (state.mods.length > 0) {
          throw new CraftingError("蜕变石要求装备没有现有词缀");
        }
        state.rarity = "magic";
        assertOpenSlots(state, db, undefined, 1, actionName);
        const added = drawFromPool(state, db, effectiveRng, { minModLevel });
        addMod(state, added);
        addedMods.push(added);
        logs.push(`稀有度变为魔法；新增：${formatAppliedMod(added)}`);
        break;
      }

      case "augment":
      case "greater_augment":
      case "perfect_augment": {
        assertRarity(state, ["magic"], actionName);
        assertOpenSlots(state, db, undefined, 1, actionName);
        const added = drawFromPool(state, db, effectiveRng, { minModLevel });
        addMod(state, added);
        addedMods.push(added);
        logs.push(`新增：${formatAppliedMod(added)}`);
        break;
      }

      case "regal":
      case "greater_regal":
      case "perfect_regal": {
        assertRarity(state, ["magic"], actionName);
        state.rarity = "rare";
        assertOpenSlots(state, db, omenPlan.side, omenPlan.addCount, actionName);
        for (let index = 0; index < omenPlan.addCount; index += 1) {
          const added = drawFromPool(state, db, effectiveRng, {
            sides: omenPlan.side ? [omenPlan.side] : undefined,
            minModLevel,
          });
          addMod(state, added);
          addedMods.push(added);
          logs.push(`稀有度变为稀有；新增：${formatAppliedMod(added)}`);
        }
        break;
      }

      case "alchemy": {
        assertRarity(state, ["normal"], actionName);
        if (state.mods.length > 0) {
          throw new CraftingError("点金石要求装备没有现有词缀");
        }
        state.rarity = "rare";
        assertOpenSlots(state, db, undefined, 4, actionName);
        for (let index = 0; index < 4; index += 1) {
          const added = drawFromPool(state, db, effectiveRng, {});
          addMod(state, added);
          addedMods.push(added);
          logs.push(`点金新增：${formatAppliedMod(added)}`);
        }
        break;
      }

      case "exalt":
      case "greater_exalt":
      case "perfect_exalt": {
        assertRarity(state, ["rare"], actionName);
        assertOpenSlots(state, db, omenPlan.side, omenPlan.addCount, actionName);
        for (let index = 0; index < omenPlan.addCount; index += 1) {
          const added = drawFromPool(state, db, effectiveRng, {
            sides: omenPlan.side ? [omenPlan.side] : undefined,
            minModLevel,
          });
          addMod(state, added);
          addedMods.push(added);
          logs.push(`新增：${formatAppliedMod(added)}`);
        }
        break;
      }

      case "chaos":
      case "greater_chaos":
      case "perfect_chaos": {
        assertRarity(state, ["rare"], actionName);
        let removalCandidates = state.mods.filter(
          (mod) => mod.source !== "fractured" && mod.revealed !== false,
        );
        if (omenPlan.useWhittling) {
          removalCandidates = getWhittlingCandidates(state, {
            whittling: true,
            sinistral_erasure: omenPlan.side === "prefix",
            dextral_erasure: omenPlan.side === "suffix",
          });
        } else if (omenPlan.side) {
          removalCandidates = removalCandidates.filter((mod) => mod.side === omenPlan.side);
        }
        if (removalCandidates.length === 0) {
          throw new CraftingError("没有可移除非破裂词缀，混沌石无法执行");
        }
        const chosenRemoval = pickUniform(removalCandidates, effectiveRng);
        const removalIndex = state.mods.findIndex((mod) => mod.id === chosenRemoval.id);
        const removed = removeModAt(state, removalIndex);
        removedMods.push(removed);
        logs.push(`移除：${formatAppliedMod(removed)}`);

        const added = drawFromPool(state, db, effectiveRng, { minModLevel });
        addMod(state, added);
        addedMods.push(added);
        logs.push(`新增：${formatAppliedMod(added)}`);
        riskLevel = "economic_loss";
        break;
      }

      case "annul": {
        assertRarity(state, ["magic", "rare"], actionName);
        let removalCandidates = state.mods.filter(
          (mod) => mod.source !== "fractured" && mod.revealed !== false,
        );
        if (omenPlan.useOmenOfLight) {
          removalCandidates = removalCandidates.filter((mod) => mod.source === "desecrated");
        } else if (omenPlan.side) {
          removalCandidates = removalCandidates.filter((mod) => mod.side === omenPlan.side);
        }
        if (removalCandidates.length === 0) {
          throw new CraftingError(
            omenPlan.useOmenOfLight
              ? "光明预兆要求装备上存在可剥离的深渊词缀"
              : "没有可移除的非破裂词缀",
          );
        }
        const chosenRemoval = pickUniform(removalCandidates, effectiveRng);
        const removalIndex = state.mods.findIndex((mod) => mod.id === chosenRemoval.id);
        const removed = removeModAt(state, removalIndex);
        removedMods.push(removed);
        logs.push(`移除：${formatAppliedMod(removed)}`);
        riskLevel = "economic_loss";
        break;
      }

      case "divine": {
        assertRarity(state, ["magic", "rare"], actionName);
        const hadLock = Boolean(state.hinekoraLock);
        state.hinekoraLock = null;
        if (omenPlan.consumedOmens.includes("blessed")) {
          const base = getBaseDef(state, db);
          if (base.implicitMin === undefined || base.implicitMax === undefined) {
            throw new CraftingError(`${base.nameCn}没有可重掷的数值型基底词缀`);
          }
          const oldImplicit = state.implicitValue ?? base.implicitMin;
          const nextImplicit = rollBetween(base.implicitMin, base.implicitMax, effectiveRng);
          state.implicitValue = nextImplicit;
          logs.push(
            `祝福预兆生效：仅重掷基底词缀「${base.implicitLabelCn ?? base.implicitTextCn}」(${oldImplicit} → ${nextImplicit})`,
          );
          riskLevel = "economic_loss";
          break;
        }
        const rerollable = state.mods.filter(
          (mod) => mod.source !== "fractured" && mod.revealed !== false,
        );
        if (rerollable.length === 0 && !hadLock) {
          throw new CraftingError("没有可重掷数值的非破裂词缀");
        }
        if (hadLock) {
          logs.push("神圣石已重置发辫锁定");
        }
        for (const mod of rerollable) {
          const oldValue = mod.value;
          mod.value = rollBetween(mod.min, mod.max, effectiveRng);
          logs.push(`${mod.labelCn.replace("{value}", `${oldValue} → ${mod.value}`)}`);
        }
        riskLevel = "economic_loss";
        break;
      }

      case "fracture": {
        assertRarity(state, ["rare"], actionName);
        const fractureCandidates = state.mods.filter(
          (mod) =>
            mod.source !== "fractured" &&
            mod.source !== "desecrated" &&
            mod.revealed !== false,
        );
        if (fractureCandidates.length < 4) {
          throw new CraftingError(
            `破裂石要求至少 4 条可破裂词缀；当前 ${fractureCandidates.length} 条（深渊词不计入门槛，已破裂词不可重复破裂）`,
          );
        }
        const chosen = pickUniform(fractureCandidates, effectiveRng);
        chosen.originalSource = chosen.source;
        chosen.source = "fractured";
        logs.push(`锁定并破裂：${formatAppliedMod(chosen)}`);
        riskLevel = "irreversible";
        break;
      }

      case "vaal": {
        assertRarity(state, ["normal", "magic", "rare"], actionName);
        state.corrupted = true;
        logs.push("瓦尔宝珠腐化装备：此后拒绝一切后续修改（原型模拟为腐化锁定）");
        riskLevel = "destructive";
        break;
      }

      case "essence_normal":
      case "essence_greater":
      case "essence_perfect": {
        if (!action.essenceId) {
          throw new CraftingError(`${actionName}必须指定 essenceId`);
        }
        const recipe = db.essences[action.essenceId];
        if (!recipe) {
          throw new CraftingError(`未知精髓配方：${action.essenceId}`);
        }
        if (recipe.allowedBaseIds && !recipe.allowedBaseIds.includes(state.baseId)) {
          throw new CraftingError(`${recipe.nameCn}不适用于基底 ${state.baseId}`);
        }
        const targetGroup = db.modGroups.find((group) => group.id === recipe.modGroupId);
        if (!targetGroup) {
          throw new CraftingError(`精髓配方指向不存在的词缀组：${recipe.modGroupId}`);
        }
        if (
          state.mods.some(
            (mod) =>
              mod.modGroup === targetGroup.modGroup || mod.modGroupId === targetGroup.id,
          )
        ) {
          throw new CraftingError(`同类词缀冲突：装备已存在 ${targetGroup.nameCn}`);
        }

        const grade = action.type === "essence_normal"
          ? "normal"
          : action.type === "essence_greater"
            ? "greater"
            : "perfect";
        const minLevel = recipe.gradeMinRequiredLevel[grade];
        const chosenTier = targetGroup.tiers
          .filter((tier) => tier.requiredLevel <= state.ilvl)
          .sort((left, right) => left.requiredLevel - right.requiredLevel)
          .find((tier) => tier.requiredLevel >= minLevel);
        if (!chosenTier) {
          throw new CraftingError(
            `物品等级 ${state.ilvl} 不足以使用该精髓（需要最低词缀等级 ${minLevel}）`,
          );
        }

        if (state.rarity === "normal") {
          state.rarity = "magic";
        }
        const limits = getSideLimits(state, db);
        const mustRemove =
          (grade === "perfect" && state.mods.length > 0) ||
          sideCount(state, recipe.side) >= limits[recipe.side];
        if (mustRemove) {
          let removalCandidates = state.mods.filter(
            (mod) => mod.source !== "fractured" && mod.revealed !== false,
          );
          if (grade === "perfect" && omenPlan.side) {
            removalCandidates = removalCandidates.filter((mod) => mod.side === omenPlan.side);
          } else if (grade !== "perfect") {
            removalCandidates = removalCandidates.filter((mod) => mod.side === recipe.side);
          }
          if (removalCandidates.length === 0) {
            throw new CraftingError("没有可移除非破裂词缀；破裂保护阻止了精髓替换");
          }
          const chosen = pickUniform(removalCandidates, effectiveRng);
          const removed = removeModAt(
            state,
            state.mods.findIndex((mod) => mod.id === chosen.id),
          );
          removedMods.push(removed);
          logs.push(`精髓替换移除：${formatAppliedMod(removed)}`);
          riskLevel = "economic_loss";
        }

        const currentLimits = getSideLimits(state, db);
        if (sideCount(state, recipe.side) >= currentLimits[recipe.side]) {
          throw new CraftingError(
            `${recipe.side === "prefix" ? "前缀" : "后缀"}槽位已满且受破裂保护，无法加入${recipe.nameCn}`,
          );
        }
        const added = makeAppliedMod(
          state,
          targetGroup,
          chosenTier,
          effectiveRng,
          "essence",
        );
        addMod(state, added);
        addedMods.push(added);
        logs.push(`精髓保证新增：${formatAppliedMod(added)}`);
        break;
      }

      case "desecrate": {
        assertRarity(state, ["magic", "rare"], actionName);
        if (action.side && omenPlan.side && action.side !== omenPlan.side) {
          throw new CraftingError("动作指定侧别与死灵预兆侧别冲突");
        }
        const requestedSide = omenPlan.side ?? action.side;
        const limits = getSideLimits(state, db);
        const openSides: AffixSide[] = (["prefix", "suffix"] as AffixSide[]).filter(
          (side) => sideCount(state, side) < limits[side],
        );
        if (openSides.length === 0) {
          throw new CraftingError("装备没有空词缀槽可打上未揭示深渊词缀");
        }
        const side =
          requestedSide ??
          (openSides.length === 1 ? openSides[0]! : pickUniform(openSides, effectiveRng));
        if (sideCount(state, side) >= limits[side]) {
          throw new CraftingError(`${side === "prefix" ? "前缀" : "后缀"}槽位已满`);
        }
        const probePool = buildAvailablePool(state, db, {
          pool: "desecrated",
          sides: [side],
        });
        if (probePool.eligibleGroups < 3) {
          throw new CraftingError("当前深渊词池不足 3 个可选词缀组，无法形成三选一");
        }
        const serial = nextModSerial(state);
        const placeholder: AppliedMod = {
          id: `mod-${serial}`,
          modGroupId: "desecrated_pending",
          modGroup: "desecrated_pending",
          tierId: "pending",
          tier: 0,
          side,
          source: "desecrated",
          requiredLevel: 0,
          weight: 0,
          min: 0,
          max: 0,
          value: 0,
          labelCn: "未揭示的深渊词缀",
          revealed: false,
        };
        addMod(state, placeholder);
        state.pendingDesecration = {
          side,
          revealed: false,
          candidates: [],
          rerollUsed: false,
          placeholderModId: placeholder.id,
        };
        logs.push(
          `打上${side === "prefix" ? "前缀" : "后缀"}侧未揭示深渊词缀；等待灵魂之井三选一`,
        );
        break;
      }

      case "reveal_desecrate": {
        const pending = state.pendingDesecration;
        if (!pending) {
          throw new CraftingError("没有待揭示的深渊词缀，请先执行 desecrate");
        }
        const placeholderIndex = state.mods.findIndex(
          (mod) => mod.id === pending.placeholderModId && mod.revealed === false,
        );
        if (placeholderIndex < 0) {
          throw new CraftingError("未找到未揭示的深渊词缀占位记录");
        }

        if (action.reroll && pending.rerollUsed) {
          throw new CraftingError("本次灵魂之井已使用过深渊回响重骰");
        }

        const probeState = cloneItem(state);
        probeState.mods.splice(placeholderIndex, 1);
        probeState.pendingDesecration = null;

        if (action.reroll) {
          const discarded = sampleAbyssalCandidates(
            probeState,
            db,
            pending.side,
            effectiveRng,
            3,
          );
          logs.push(`深渊回响重骰，弃置候选：${discarded.map(formatAppliedMod).join("；")}`);
        }

        desecrationCandidates = sampleAbyssalCandidates(
          probeState,
          db,
          pending.side,
          effectiveRng,
          3,
        );
        const selectionIndex = action.selectionIndex ?? 0;
        if (
          !Number.isInteger(selectionIndex) ||
          selectionIndex < 0 ||
          selectionIndex >= desecrationCandidates.length
        ) {
          throw new CraftingError(
            `selectionIndex 超出范围：应为 0 到 ${desecrationCandidates.length - 1}`,
          );
        }
        logs.push(
          `灵魂之井候选：${desecrationCandidates
            .map((candidate, index) => `${index + 1}. ${formatAppliedMod(candidate)}`)
            .join("；")}`,
        );
        const selected = { ...desecrationCandidates[selectionIndex]! };
        selected.id = `mod-${nextModSerial(state)}`;
        selected.revealed = true;
        state.mods.splice(placeholderIndex, 1, selected);
        state.pendingDesecration = null;
        addedMods.push(selected);
        logs.push(`选定深渊词缀：${formatAppliedMod(selected)}`);
        break;
      }

      case "hinekora_lock": {
        if (state.hinekoraLock) {
          throw new CraftingError("装备已处于发辫预示锁定状态");
        }
        const seed = Math.floor(nextRandom(effectiveRng) * 0xffff_ffff) >>> 0;
        state.hinekoraLock = { locked: true, seed };
        logs.push(`记录发辫预示：锁定下一手确定性种子 ${seed}`);
        break;
      }

      case "artificer_orb": {
        const base = getBaseDef(state, db);
        const maxSockets =
          state.maxSockets ?? (state.exceptional ? base.exceptionalMaxSockets : base.maxSockets);
        const currentSockets = state.sockets ?? 0;
        if (currentSockets >= maxSockets) {
          throw new CraftingError(`巧匠石不可用：孔数已达上限（${maxSockets}/${maxSockets}）`);
        }
        state.sockets = currentSockets + 1;
        state.maxSockets = maxSockets;
        logs.push(`巧匠石开孔：孔数 ${currentSockets} → ${state.sockets}/${maxSockets}`);
        break;
      }

      case "quality_upgrade": {
        const qualityCap = state.qualityCap > 0 ? state.qualityCap : 20;
        if (state.quality >= qualityCap) {
          throw new CraftingError(`品质提升不可用：当前品质已达上限 ${qualityCap}%`);
        }
        const oldQuality = state.quality;
        state.quality = qualityCap;
        logs.push(
          `品质提升：${oldQuality}% → ${qualityCap}%（按缺失比例计费）`,
        );
        break;
      }

      case "socket_rune": {
        if (!action.runeId) {
          throw new CraftingError("socket_rune 必须指定 runeId");
        }
        const rune = db.runes?.[action.runeId] ?? RUNE_DEFS[action.runeId];
        if (!rune) {
          throw new CraftingError(`未知符文：${action.runeId}`);
        }
        const base = getBaseDef(state, db);
        if (!rune.allowedSlots.includes(base.slot)) {
          throw new CraftingError(
            `${rune.nameCn}不适用于${base.slotNameCn}（允许部位：${rune.allowedSlots.join("、")}）`,
          );
        }
        const currentSockets = state.sockets ?? 0;
        const socketed = state.socketedRunes ?? [];
        if (rune.maxCount !== undefined) {
          const existingCount = socketed.filter((id) => id === rune.id).length;
          if (existingCount >= rune.maxCount) {
            throw new CraftingError(`${rune.nameCn}仅限镶嵌 ${rune.maxCount} 颗，当前已镶嵌`);
          }
        }
        if (socketed.length >= currentSockets) {
          throw new CraftingError(
            `没有可镶嵌的空孔（当前已镶 ${socketed.length}/${currentSockets}）`,
          );
        }
        state.socketedRunes = [...socketed, rune.id];
        logs.push(
          `镶嵌${rune.nameCn}（${state.socketedRunes.length}/${currentSockets} 孔）：${rune.effectCn}`,
        );
        break;
      }

      case "breach_quality_cap": {
        const base = getBaseDef(state, db);
        if (base.slot !== "amulet") {
          throw new CraftingError("裂隙品质突破仅适用于项链");
        }
        if (state.qualityCap >= 40) {
          throw new CraftingError("品质上限已达 40，无需继续使用裂隙精华");
        }
        state.qualityCap = 40;
        logs.push("裂隙精华将项链品质上限提升至 40；可配合催化剂将原生 +3 技能词进位为 +4");
        break;
      }

      case "anoint_emotion": {
        const base = getBaseDef(state, db);
        if (base.slot !== "amulet") {
          throw new CraftingError("液化情感涂油仅适用于项链");
        }
        const notableCn = action.notableCn?.trim();
        if (!notableCn) {
          throw new CraftingError("anoint_emotion 必须指定 notableCn");
        }
        state.anointedNotable = notableCn;
        logs.push(`液化情感涂油完成：获得核心天赋「${notableCn}」`);
        break;
      }

      default: {
        const exhaustive: never = action.type;
        throw new CraftingError(`未实现动作：${String(exhaustive)}`);
      }
    }
  } catch (error) {
    if (error instanceof CraftingError) {
      throw error;
    }
    throw new CraftingError(error instanceof Error ? error.message : String(error));
  }

  if (usesLockedSeed || action.type === "divine") {
    if (action.type !== "hinekora_lock") {
      state.hinekoraLock = null;
      if (usesLockedSeed) {
        logs.push("按发辫预示的确定性种子执行，锁定状态已解除");
      }
    }
  }

  const existingTotal = input.totalCostDivine;
  state.totalCostDivine = roundMoney(existingTotal + stepCostDivine);
  logs.push(`风险标记：${riskLabel(riskLevel)}`);
  logs.push(
    `本次花费 ${formatMoney(stepCostDivine)} 神圣石；累计花费 ${formatMoney(state.totalCostDivine)} 神圣石`,
  );
  state.history = [
    ...state.history,
    `[${actionName}] ${logs.join("；")}`,
  ];

  return {
    state,
    remainingOmens: omenPlan.remainingOmens,
    consumedOmens: omenPlan.consumedOmens,
    removedMods,
    addedMods,
    riskLevel,
    riskTags: riskTagsFor(riskLevel, action.type),
    stepCostDivine,
    logs,
    desecrationCandidates,
  };
}

/**
 * 执行一次制作动作并返回全新状态，不修改传入 item / omens。
 */
export function applyAction(
  item: ItemState,
  action: CraftingAction,
  omens: ActiveOmens = {},
  rng: RngLike = mulberry32(1),
  db: GameDatabase = SAMPLE_DATABASE,
  prices: PriceTable = db.prices,
): ActionOutcome {
  const before = cloneItem(item);
  const result = executeAction(item, action, omens, rng, db, prices);
  return {
    action: { ...action },
    before,
    item: result.state,
    success: true,
    logs: result.logs,
    consumedOmens: result.consumedOmens,
    remainingOmens: result.remainingOmens,
    removedMods: result.removedMods,
    addedMods: result.addedMods,
    riskLevel: result.riskLevel,
    riskTags: result.riskTags,
    stepCostDivine: result.stepCostDivine,
    totalCostDivine: result.state.totalCostDivine,
    desecrationCandidates: result.desecrationCandidates,
  };
}

/**
 * 在存在发辫预示时，使用记录种子精确预览下一手，不修改输入状态。
 */
export function previewLockedAction(
  item: ItemState,
  action: CraftingAction,
  omens: ActiveOmens = {},
  rng: RngLike = mulberry32(1),
  db: GameDatabase = SAMPLE_DATABASE,
  prices: PriceTable = db.prices,
): ActionOutcome {
  if (!item.hinekoraLock) {
    throw new CraftingError("当前没有发辫预示锁定记录，无法预览");
  }
  if (action.type === "divine" || action.type === "hinekora_lock") {
    throw new CraftingError("发辫预示预览不支持 divine 或重复 hinekora_lock");
  }
  const before = cloneItem(item);
  const result = executeAction(item, action, omens, rng, db, prices);
  return {
    action: { ...action },
    before,
    item: result.state,
    success: true,
    logs: ["【发辫预示·仅预览】", ...result.logs],
    consumedOmens: result.consumedOmens,
    remainingOmens: result.remainingOmens,
    removedMods: result.removedMods,
    addedMods: result.addedMods,
    riskLevel: result.riskLevel,
    riskTags: result.riskTags,
    stepCostDivine: result.stepCostDivine,
    totalCostDivine: result.state.totalCostDivine,
    desecrationCandidates: result.desecrationCandidates,
  };
}
