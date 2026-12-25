/** 物品稀有度。 */
export type ItemRarity = "normal" | "magic" | "rare";

/** 当前引擎支持查询与适配的装备部位。 */
export type EquipmentSlot =
  | "helmet"
  | "body_armour"
  | "gloves"
  | "boots"
  | "shield"
  | "amulet"
  | "ring"
  | "belt"
  | "bow"
  | "wand"
  | "two_hand_sword";

/** 词缀侧别。 */
export type AffixSide = "prefix" | "suffix";

/** 词缀来源；破裂后 source 转为 fractured，并可用 originalSource 留存原来源。 */
export type ModSource = "natural" | "essence" | "desecrated" | "fractured" | "crafted";

/** 单步操作的风险口径。 */
export type RiskLevel =
  | "safe"
  | "economic_loss"
  | "consumes_quality"
  | "irreversible"
  | "destructive";

export type VerificationStatus = "verified" | "unverified";

export interface DataMeta {
  gameVersion: string;
  verificationStatus: VerificationStatus;
  note: string;
  source: string;
  updatedAt: string;
}

export interface BaseItemDef {
  id: string;
  nameCn: string;
  category: string;
  slot: EquipmentSlot;
  slotNameCn: string;
  implicitTextCn: string;
  maxSockets: number;
  exceptionalMaxSockets: number;
  qualityType: "armour" | "weapon" | "catalyst";
  /** 可洗练基底词缀数值范围（如咒者斗篷 +20~30 精魂）。 */
  implicitMin?: number;
  implicitMax?: number;
  implicitLabelCn?: string;
  /** 用于匹配 ModGroupDef.requiredBaseTags / excludedBaseTags。 */
  tags: string[];
  defaultIlvl: number;
  maxPrefixes: number;
  maxSuffixes: number;
}

export interface RuneDef {
  id: string;
  nameCn: string;
  allowedSlots: EquipmentSlot[];
  effectCn: string;
  priceDivine: number;
  verificationStatus: VerificationStatus;
  /** 插槽绑定符文不可取下替换，且通常限插 1 颗。 */
  bound?: boolean;
  maxCount?: number;
  /** 解锁额外词缀池（如 soul_spirit）。 */
  unlockModPool?: string;
  /** 动态扩容额外后缀槽位（如瑟尔的凯旋 +1 后缀）。 */
  extraSuffixes?: number;
}

export interface ModTierDef {
  id: string;
  /** 1 为最高阶，数值越小越强。 */
  tier: number;
  /** 该阶所需物品等级（mod level）。 */
  requiredLevel: number;
  weight: number;
  min: number;
  max: number;
  /** 可使用 {value} 占位符，例如 "物理伤害提高 {value}%"。 */
  labelCn: string;
}

export interface ModGroupDef {
  id: string;
  nameCn: string;
  side: AffixSide;
  /** 互斥组键；同一 modGroup 在物品上至多存在一条。 */
  modGroup: string;
  source: "natural" | "desecrated";
  /** 全部标签都需存在；为空/省略表示不限基底。 */
  requiredBaseTags?: string[];
  /** 命中任一标签即排除该组。 */
  excludedBaseTags?: string[];
  /** 需要先镶嵌对应符文解锁的词缀池（如 soul_spirit）。 */
  requiredUnlockedPool?: string;
  tiers: ModTierDef[];
}

export interface EssenceRecipeDef {
  id: string;
  nameCn: string;
  side: AffixSide;
  /** 精髓保证的 ModGroupDef.id。 */
  modGroupId: string;
  allowedBaseIds?: string[];
  /** 普通/高级/完美精髓对应的最低词缀等级。 */
  gradeMinRequiredLevel: Record<"normal" | "greater" | "perfect", number>;
}

export interface AppliedMod {
  id: string;
  modGroupId: string;
  modGroup: string;
  tierId: string;
  tier: number;
  side: AffixSide;
  source: ModSource;
  /** 破裂后记录被破裂前的来源。 */
  originalSource?: ModSource;
  requiredLevel: number;
  weight: number;
  min: number;
  max: number;
  value: number;
  labelCn: string;
  /** desecrate 打上的未揭示占位词缀为 false；普通词缀省略。 */
  revealed?: boolean;
}

export interface ActiveOmens {
  sinistral_exaltation?: boolean;
  dextral_exaltation?: boolean;
  greater_exaltation?: boolean;
  sinistral_coronation?: boolean;
  dextral_coronation?: boolean;
  sinistral_erasure?: boolean;
  dextral_erasure?: boolean;
  whittling?: boolean;
  sinistral_annulment?: boolean;
  dextral_annulment?: boolean;
  omen_of_light?: boolean;
  sinistral_crystallisation?: boolean;
  dextral_crystallisation?: boolean;
  sinistral_necromancy?: boolean;
  dextral_necromancy?: boolean;
  abyssal_echoes?: boolean;
  blessed?: boolean;
}

export type OmenId = keyof ActiveOmens;

export interface OmenDef {
  id: OmenId;
  nameCn: string;
  descriptionCn: string;
}

export interface PendingDesecration {
  side: AffixSide;
  revealed: boolean;
  candidates: AppliedMod[];
  rerollUsed: boolean;
  placeholderModId: string;
}

export interface HinekoraLock {
  locked: true;
  /** previewLockedAction 与真正执行下一手时共用的确定性种子。 */
  seed: number;
}

export interface ItemState {
  baseId: string;
  ilvl: number;
  rarity: ItemRarity;
  mods: AppliedMod[];
  pendingDesecration: PendingDesecration | null;
  hinekoraLock: HinekoraLock | null;
  quality: number;
  catalystType: string | null;
  /** 当前基底词缀实测数值（若底材带可洗基底范围）。 */
  implicitValue?: number;
  sockets: number;
  maxSockets: number;
  exceptional: boolean;
  socketedRunes: string[];
  qualityCap: number;
  anointedNotable: string | null;
  corrupted: boolean;
  totalCostDivine: number;
  history: string[];
  /** 仅用于稳定生成实例 ID；不参与机制计算。 */
  modSerial?: number;
}

export type CraftingActionType =
  | "transmute"
  | "greater_transmute"
  | "perfect_transmute"
  | "augment"
  | "greater_augment"
  | "perfect_augment"
  | "regal"
  | "greater_regal"
  | "perfect_regal"
  | "alchemy"
  | "exalt"
  | "greater_exalt"
  | "perfect_exalt"
  | "chaos"
  | "greater_chaos"
  | "perfect_chaos"
  | "annul"
  | "divine"
  | "fracture"
  | "vaal"
  | "essence_normal"
  | "essence_greater"
  | "essence_perfect"
  | "desecrate"
  | "reveal_desecrate"
  | "hinekora_lock"
  | "artificer_orb"
  | "quality_upgrade"
  | "socket_rune"
  | "breach_quality_cap"
  | "anoint_emotion";

export interface CraftingAction {
  type: CraftingActionType;
  /** essence_* 必填，对应 EssenceRecipeDef.id。 */
  essenceId?: string;
  /** reveal_desecrate 选择三选一中的下标，默认 0。 */
  selectionIndex?: number;
  /** desecrate 在无死灵预兆时可显式指定侧别。 */
  side?: AffixSide;
  /** reveal_desecrate=true 时使用深渊回响重骰一次。 */
  reroll?: boolean;
  /** socket_rune 必填，对应 RuneDef.id。 */
  runeId?: string;
  /** anoint_emotion 必填，写入 ItemState.anointedNotable。 */
  notableCn?: string;
}

export interface CraftingDirectionDef {
  id: string;
  slot: EquipmentSlot;
  nameCn: string;
  descriptionCn: string;
  targetModGroupIds: string[];
  preferredMinTier?: number;
}

export interface CraftStationGuide {
  stationNameCn: string;
  whereToFindCn: string;
  effectCn: string;
  failureAndRecoveryCn: string;
  riskLevel: RiskLevel;
  verificationStatus: VerificationStatus;
}

export interface WeightedModOutcome {
  modGroupId: string;
  modGroupNameCn: string;
  side: AffixSide;
  tierId: string;
  tier: number;
  requiredLevel: number;
  labelCn: string;
  min: number;
  max: number;
  weight: number;
  probability: number;
  isEffective: boolean;
  source: "natural" | "desecrated" | "essence";
}

export interface ActionDistribution {
  totalWeight: number;
  effectiveHitProbability: number;
  outcomes: WeightedModOutcome[];
  groupedByMod: Array<{
    modGroupId: string;
    modGroupNameCn: string;
    side: AffixSide;
    isEffective: boolean;
    totalProbability: number;
    bestTier: number;
    tiers: WeightedModOutcome[];
  }>;
  noteCn: string;
}

export interface AvailableActionCard {
  id: string;
  category: "basic" | "essence" | "abyss" | "meta" | "finishing";
  titleCn: string;
  subtitleCn: string;
  action: CraftingAction;
  recommendedOmens?: OmenId[];
  available: boolean;
  unavailableReasonCn?: string;
  priorityScore: number;
  isRecommended: boolean;
  recommendReasonCn: string;
  stepCostDivine: number;
  effectiveHitProbability: number | null;
  distribution: ActionDistribution | null;
  guide: CraftStationGuide;
}

/**
 * 目标精度：
 * - has_mod：拥有任意阶该组词缀；
 * - min_tier：拥有不低于 minTier 的阶数（T1 最强，tier <= minTier）；
 * - min_value：重掷/新增后数值 >= minValue。
 */
export type TargetSpec =
  | { type: "has_mod"; modGroupId: string; side?: AffixSide; labelCn?: string }
  | { type: "min_tier"; modGroupId: string; minTier: number; side?: AffixSide; labelCn?: string }
  | { type: "min_value"; modGroupId: string; minValue: number; side?: AffixSide; labelCn?: string };

export interface PriceTable {
  basis: "divine";
  source: string;
  timestamp: string;
  gameVersion: string;
  verificationStatus: VerificationStatus;
  /** 键为通货/预兆/动作 ID，值为单位神圣石价格。 */
  prices: Record<string, number>;
}

export interface GameDatabase {
  meta: DataMeta;
  bases: Record<string, BaseItemDef>;
  modGroups: ModGroupDef[];
  abyssalModGroups: ModGroupDef[];
  essences: Record<string, EssenceRecipeDef>;
  omenDefs: Record<OmenId, OmenDef>;
  prices: PriceTable;
  runes?: Record<string, RuneDef>;
  directions?: CraftingDirectionDef[];
}

export interface PoolExclusion {
  modGroupId: string;
  tierId?: string;
  side: AffixSide;
  reason: string;
}

export interface PoolSummary {
  /** 单次抽取中，可接受结果的权重和（含 min_value 的离散命中比例）。 */
  numeratorWeight: number;
  /** 当前可出现池的总权重。 */
  denominatorWeight: number;
  eligibleGroups: number;
  eligibleTiers: number;
  excludedReasons: string[];
  excluded: PoolExclusion[];
  formula: string;
  notes: string[];
}

export interface StepOddsReport {
  hitProbability: number;
  /** P=0 时为 Infinity。 */
  expectedAttempts: number;
  stepCostDivine: number;
  /** 单步成本的几何分布期望；不包含后续补救路线成本。 */
  expectedCostDivine: number;
  riskLevel: RiskLevel;
  failureConsequence: string;
  suggestedRecovery: string;
  poolSummary: PoolSummary;
  action: CraftingAction;
  target: TargetSpec;
}

export interface ActionOutcome {
  action: CraftingAction;
  before: ItemState;
  item: ItemState;
  success: boolean;
  logs: string[];
  consumedOmens: OmenId[];
  remainingOmens: ActiveOmens;
  removedMods: AppliedMod[];
  addedMods: AppliedMod[];
  riskLevel: RiskLevel;
  riskTags: string[];
  stepCostDivine: number;
  totalCostDivine: number;
  desecrationCandidates?: AppliedMod[];
}

export interface GoalModRequirement {
  modGroupId: string;
  modGroupNameCn: string;
  side: AffixSide;
  /** 期望最低 Tier（1 最强；若不限阶数可设为 99）。 */
  minTier: number;
  /** 来源偏好（natural/essence/desecrated/fractured）。 */
  preferredSource?: ModSource;
  /** 是否需要作为核心锚点（例如优先破裂或洗出）。 */
  isAnchor?: boolean;
}

export interface CraftingGoalSpec {
  id: string;
  nameCn: string;
  descriptionCn: string;
  baseId: string;
  ilvl: number;
  targetSockets: number;
  exceptional: boolean;
  /** 成品计划镶嵌的符文列表。 */
  targetRunes: string[];
  /** 目标基底词缀最低数值（如咒者斗篷 >= 28 精魂）。 */
  minImplicitValue?: number;
  requirements: GoalModRequirement[];
  verificationStatus: VerificationStatus;
}

export interface PlanStepCard {
  stepNumber: number;
  phaseCn: string;
  titleCn: string;
  actionSummaryCn: string;
  currencyAndOmensCn: string[];
  estimatedProbability: number | null;
  estimatedStepCostDivine: number;
  expectedCostDivine: number;
  successNextCn: string;
  failureAndRecoveryCn: string;
  whereToFindCn: string;
  riskLevel: RiskLevel;
  completed: boolean;
}

export interface CraftingPlan {
  goal: CraftingGoalSpec;
  startSummaryCn: string;
  gapSummaryCn: string;
  estimatedTotalDivine: number;
  steps: PlanStepCard[];
  verificationNoteCn: string;
}

export interface SimulationRunReport {
  seed: number;
  success: boolean;
  totalCostDivine: number;
  totalSteps: number;
  finalItem: ItemState;
  phaseCosts: Record<string, number>;
  currencyUsed: Record<string, number>;
  logs: string[];
  notes: string[];
}

export interface MonteCarloBudgetReport {
  runs: number;
  successCount: number;
  averageCostDivine: number;
  medianCostDivine: number;
  p10CostDivine: number;
  p90CostDivine: number;
  minCostDivine: number;
  maxCostDivine: number;
  averagePhaseCosts: Record<string, number>;
  sampleRun: SimulationRunReport;
}
