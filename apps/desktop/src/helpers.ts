import {
  SAMPLE_BASES,
  SAMPLE_DATABASE,
  SAMPLE_OMEN_DEFS,
  SAMPLE_PRICE_TABLE,
  CraftingError,
  type ActionOutcome,
  type ActiveOmens,
  type AffixSide,
  type AppliedMod,
  type AvailableActionCard,
  type BaseItemDef,
  type CraftingAction,
  type CraftingActionType,
  type EquipmentSlot,
  type ItemState,
  type ModSource,
  type OmenId,
  type RiskLevel,
  type VerificationStatus,
} from "@poe2/engine";

export const SAMPLE_DB = SAMPLE_DATABASE;
export const DEFAULT_PRICES = SAMPLE_PRICE_TABLE;
export const ALL_BASES = SAMPLE_BASES;
export const OMEN_DEFS = SAMPLE_OMEN_DEFS;

export type ActionCategoryFilter = "all" | AvailableActionCard["category"];

export interface BaseConfig {
  slot: EquipmentSlot;
  baseId: string;
  ilvl: number;
  sockets: number;
  exceptional: boolean;
}

export interface HistoryOutcome {
  actionType: CraftingActionType;
  removedMods: AppliedMod[];
  addedMods: AppliedMod[];
  logs: string[];
  riskLevel: RiskLevel;
}

export interface HistorySnapshot {
  id: string;
  kind: "initial" | "action";
  label: string;
  item: ItemState;
  omens: ActiveOmens;
  stepCostDivine: number;
  createdAt: string;
  outcome?: HistoryOutcome;
}

export interface LockedPreview {
  cardId: string;
  action: CraftingAction;
  outcome: ActionOutcome;
}

export interface StatusMessage {
  kind: "info" | "success" | "error";
  text: string;
}

export interface RiskBadge {
  label: string;
  tone: "danger" | "warning" | "neutral";
}

export const SLOT_OPTIONS: ReadonlyArray<{
  slot: EquipmentSlot;
  labelCn: string;
  glyph: string;
  group: "armour" | "jewelry" | "weapon";
}> = [
  { slot: "helmet", labelCn: "头盔", glyph: "◈", group: "armour" },
  { slot: "body_armour", labelCn: "胸甲", glyph: "❖", group: "armour" },
  { slot: "gloves", labelCn: "手套", glyph: "✥", group: "armour" },
  { slot: "boots", labelCn: "鞋子", glyph: "⚑", group: "armour" },
  { slot: "shield", labelCn: "盾/法器", glyph: "⛨", group: "armour" },
  { slot: "amulet", labelCn: "项链", glyph: "◉", group: "jewelry" },
  { slot: "ring", labelCn: "戒指", glyph: "◎", group: "jewelry" },
  { slot: "belt", labelCn: "腰带", glyph: "▬", group: "jewelry" },
  { slot: "bow", labelCn: "弓", glyph: "➶", group: "weapon" },
  { slot: "wand", labelCn: "法杖", glyph: "✦", group: "weapon" },
  { slot: "two_hand_sword", labelCn: "双手剑", glyph: "⚔", group: "weapon" },
];

export const SLOT_GROUPS: ReadonlyArray<{
  id: "armour" | "jewelry" | "weapon";
  labelCn: string;
}> = [
  { id: "armour", labelCn: "防具" },
  { id: "jewelry", labelCn: "饰品" },
  { id: "weapon", labelCn: "武器" },
];

export type CurrencyDisplayMode = "divine" | "exalted" | "both";

export interface CurrencyRates {
  exaltedPerDivine: number;
  chaosPerDivine: number;
}

export const DEFAULT_CURRENCY_RATES: CurrencyRates = {
  exaltedPerDivine: 120,
  chaosPerDivine: 60,
};

const STORAGE_RATES_KEY = "poe2_craft_rates_1.0.1";
const STORAGE_PRICES_KEY = "poe2_craft_prices_1.0.1";

export function loadStoredRates(): CurrencyRates {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_RATES_KEY);
    if (!raw) return DEFAULT_CURRENCY_RATES;
    const parsed = JSON.parse(raw) as Partial<CurrencyRates>;
    const ex = Number(parsed.exaltedPerDivine);
    const ch = Number(parsed.chaosPerDivine);
    return {
      exaltedPerDivine: Number.isFinite(ex) && ex > 0 ? ex : DEFAULT_CURRENCY_RATES.exaltedPerDivine,
      chaosPerDivine: Number.isFinite(ch) && ch > 0 ? ch : DEFAULT_CURRENCY_RATES.chaosPerDivine,
    };
  } catch {
    return DEFAULT_CURRENCY_RATES;
  }
}

export function saveStoredRates(rates: CurrencyRates): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_RATES_KEY, JSON.stringify(rates));
  } catch {
    // 忽略受限环境存储异常
  }
}

export function loadStoredPriceOverrides(): Record<string, number> {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_PRICES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed)) {
      const num = Number(val);
      if (Number.isFinite(num) && num >= 0) {
        clean[key] = num;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveStoredPriceOverrides(overrides: Record<string, number>): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_PRICES_KEY, JSON.stringify(overrides));
  } catch {
    // 忽略受限环境存储异常
  }
}

export function formatCurrencyAmount(
  divineAmount: number,
  mode: CurrencyDisplayMode,
  rates: CurrencyRates,
): string {
  if (!Number.isFinite(divineAmount)) return "∞";
  const d = Number(divineAmount.toFixed(2));
  const ex = Number((divineAmount * rates.exaltedPerDivine).toFixed(1));
  if (mode === "divine") return `${d} D`;
  if (mode === "exalted") return `${ex} 崇高`;
  return `${d} D (${ex} 崇高)`;
}

export const ACTION_CATEGORY_TABS: ReadonlyArray<{
  id: ActionCategoryFilter;
  labelCn: string;
}> = [
  { id: "all", labelCn: "全部" },
  { id: "basic", labelCn: "基础通货" },
  { id: "essence", labelCn: "精髓" },
  { id: "abyss", labelCn: "深渊与灵魂之井" },
  { id: "meta", labelCn: "破裂与预示" },
  { id: "finishing", labelCn: "收尾工艺与腐化" },
];

export const CATEGORY_LABELS: Record<AvailableActionCard["category"], string> = {
  basic: "基础通货",
  essence: "精髓",
  abyss: "深渊与灵魂之井",
  meta: "破裂与预示",
  finishing: "收尾工艺与腐化",
};

export const OMEN_GROUPS: ReadonlyArray<{
  titleCn: string;
  ids: OmenId[];
}> = [
  {
    titleCn: "崇高与加冕",
    ids: [
      "sinistral_exaltation",
      "dextral_exaltation",
      "greater_exaltation",
      "sinistral_coronation",
      "dextral_coronation",
    ],
  },
  {
    titleCn: "混沌与剥离",
    ids: [
      "sinistral_erasure",
      "dextral_erasure",
      "whittling",
      "sinistral_annulment",
      "dextral_annulment",
      "omen_of_light",
    ],
  },
  {
    titleCn: "精髓与深渊",
    ids: [
      "sinistral_crystallisation",
      "dextral_crystallisation",
      "sinistral_necromancy",
      "dextral_necromancy",
      "abyssal_echoes",
    ],
  },
];

export const OMEN_CONFLICT_PAIRS: ReadonlyArray<{
  left: OmenId;
  right: OmenId;
  labelCn: string;
}> = [
  { left: "sinistral_exaltation", right: "dextral_exaltation", labelCn: "崇高预兆" },
  { left: "sinistral_coronation", right: "dextral_coronation", labelCn: "加冕预兆" },
  { left: "sinistral_erasure", right: "dextral_erasure", labelCn: "擦除预兆" },
  { left: "sinistral_annulment", right: "dextral_annulment", labelCn: "剥离预兆" },
  {
    left: "sinistral_crystallisation",
    right: "dextral_crystallisation",
    labelCn: "结晶预兆",
  },
  { left: "sinistral_necromancy", right: "dextral_necromancy", labelCn: "死灵预兆" },
];

export const RISK_LABELS: Record<RiskLevel, string> = {
  safe: "安全",
  economic_loss: "经济 / 词缀损失",
  consumes_quality: "消耗品质",
  irreversible: "不可逆",
  destructive: "毁底 / 腐化",
};

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  verified: "已核实",
  unverified: "待核实（unverified）",
};

export const MOD_SOURCE_LABELS: Record<ModSource, string> = {
  natural: "天然",
  essence: "精髓",
  desecrated: "深渊",
  fractured: "破裂",
  crafted: "工艺",
};

export const MOD_SOURCE_CLASSES: Record<ModSource, string> = {
  natural: "source-natural",
  essence: "source-essence",
  desecrated: "source-desecrated",
  fractured: "source-fractured",
  crafted: "source-crafted",
};

export const SIDE_LABELS: Record<AffixSide, string> = {
  prefix: "前缀",
  suffix: "后缀",
};

export function formatDivine(value: number, digits = 2): string {
  if (!Number.isFinite(value)) {
    return "∞";
  }
  const fixed = value.toFixed(digits);
  return fixed.replace(/\.?0+$/, "") || "0";
}

export function formatDivineFixed(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : "∞";
}

export function formatProbability(value: number): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const percent = value * 100;
  if (percent === 0) {
    return "0%";
  }
  if (percent >= 10) {
    return `${percent.toFixed(1)}%`;
  }
  if (percent >= 1) {
    return `${percent.toFixed(2)}%`;
  }
  return `${percent.toFixed(3)}%`;
}

export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) {
    return "∞";
  }
  return value.toLocaleString("zh-CN", { maximumFractionDigits: digits });
}

export function formatModText(mod: AppliedMod): string {
  if (mod.revealed === false) {
    return "未揭示的深渊词缀";
  }
  return mod.labelCn.replace("{value}", String(mod.value));
}

export function formatModRange(mod: AppliedMod): string {
  if (mod.min === mod.max) {
    return String(mod.min);
  }
  return `${mod.min}–${mod.max}`;
}

export function getBasesForSlot(slot: EquipmentSlot): BaseItemDef[] {
  return Object.values(ALL_BASES).filter((base) => base.slot === slot);
}

export function getActionRiskBadges(card: AvailableActionCard): RiskBadge[] {
  if (card.action.type === "vaal") {
    return [{ label: "毁底 / 腐化锁死", tone: "danger" }];
  }
  if (card.action.type === "fracture") {
    return [{ label: "不可逆 / 锁词", tone: "danger" }];
  }
  switch (card.guide.riskLevel) {
    case "destructive":
      return [{ label: "毁底 / 不可逆", tone: "danger" }];
    case "irreversible":
      return [{ label: "不可逆", tone: "danger" }];
    case "economic_loss":
      return [{ label: "词缀 / 经济损失", tone: "warning" }];
    case "consumes_quality":
      return [{ label: "消耗品质", tone: "warning" }];
    default:
      return [];
  }
}

export function summarizeOutcome(outcome: {
  actionType: CraftingActionType;
  removedMods: AppliedMod[];
  addedMods: AppliedMod[];
}): string {
  const parts: string[] = [];
  for (const mod of outcome.removedMods) {
    parts.push(`移除「${formatModText(mod)}」`);
  }
  for (const mod of outcome.addedMods) {
    parts.push(`新增「${formatModText(mod)}」`);
  }
  if (parts.length > 0) {
    return parts.join("；");
  }
  switch (outcome.actionType) {
    case "divine":
      return "词缀组不变，数值已重掷";
    case "vaal":
      return "装备已腐化，无法继续修改";
    case "artificer_orb":
      return "已新增 1 个符文孔";
    case "quality_upgrade":
      return "品质已提升至上限";
    case "socket_rune":
      return "已镶嵌所选符文";
    case "breach_quality_cap":
      return "项链品质上限提升至 40%";
    case "anoint_emotion":
      return "已完成项链涂油";
    case "hinekora_lock":
      return "已记录下一手确定性种子";
    case "reveal_desecrate":
      return "已完成灵魂之井三选一";
    default:
      return "已完成操作";
  }
}

export function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 0xffff_ffff) >>> 0;
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof CraftingError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export function formatTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
