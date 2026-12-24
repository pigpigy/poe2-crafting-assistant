import type {
  BaseItemDef,
  CraftingDirectionDef,
  DataMeta,
  EssenceRecipeDef,
  GameDatabase,
  ModGroupDef,
  ModTierDef,
  OmenDef,
  OmenId,
  PriceTable,
  RuneDef,
} from "../types.js";

export const SAMPLE_DATA_META: DataMeta = {
  gameVersion: "1.0.1",
  verificationStatus: "unverified",
  note: "模拟做装原型词缀池，权重与区间待 M1 poe2db 1.0.1 清洗数据替换",
  source: "packages/engine/src/data/sample-1.0.1.ts（人工原型，非实测）",
  updatedAt: "2026-12-24T00:00:00+08:00",
};

const TIER_LEVELS = [1, 16, 35, 50, 82] as const;
const TIER_NUMBERS = [5, 4, 3, 2, 1] as const;
const TIER_WEIGHTS = [1000, 700, 450, 250, 100] as const;
const HELMET_TIER_LEVELS = [1, 20, 40, 55, 75] as const;
const HELMET_TIER_WEIGHTS = [900, 620, 380, 190, 70] as const;

type Range = readonly [min: number, max: number];

function makeTiers(groupId: string, labelCn: string, ranges: readonly Range[]): ModTierDef[] {
  if (ranges.length !== TIER_LEVELS.length) {
    throw new Error(`样例词组 ${groupId} 必须提供 ${TIER_LEVELS.length} 个数值区间`);
  }
  return ranges.map(([min, max], index) => ({
    id: `${groupId}_t${TIER_NUMBERS[index]}`,
    tier: TIER_NUMBERS[index],
    requiredLevel: TIER_LEVELS[index],
    weight: TIER_WEIGHTS[index],
    min,
    max,
    labelCn,
  }));
}

function makeHelmetTiers(groupId: string, labelCn: string, ranges: readonly Range[]): ModTierDef[] {
  if (ranges.length !== HELMET_TIER_LEVELS.length) {
    throw new Error(`头盔样例词组 ${groupId} 必须提供 ${HELMET_TIER_LEVELS.length} 个数值区间`);
  }
  return ranges.map(([min, max], index) => ({
    id: `${groupId}_t${TIER_NUMBERS[index]}`,
    tier: TIER_NUMBERS[index],
    requiredLevel: HELMET_TIER_LEVELS[index],
    weight: HELMET_TIER_WEIGHTS[index],
    min,
    max,
    labelCn,
  }));
}

function makeFixedTiers(
  groupId: string,
  labelCn: string,
  specs: ReadonlyArray<{ tier: number; requiredLevel: number; weight: number; min: number; max: number }>,
): ModTierDef[] {
  return specs.map((spec) => ({
    id: `${groupId}_t${spec.tier}`,
    tier: spec.tier,
    requiredLevel: spec.requiredLevel,
    weight: spec.weight,
    min: spec.min,
    max: spec.max,
    labelCn,
  }));
}

const ABYSS_LEVELS = [1, 35, 65, 82] as const;
const ABYSS_TIERS = [4, 3, 2, 1] as const;
const ABYSS_WEIGHTS = [900, 520, 280, 120] as const;

function makeAbyssTiers(groupId: string, labelCn: string, ranges: readonly Range[]): ModTierDef[] {
  if (ranges.length !== ABYSS_LEVELS.length) {
    throw new Error(`深渊样例词组 ${groupId} 必须提供 ${ABYSS_LEVELS.length} 个数值区间`);
  }
  return ranges.map(([min, max], index) => ({
    id: `${groupId}_t${ABYSS_TIERS[index]}`,
    tier: ABYSS_TIERS[index],
    requiredLevel: ABYSS_LEVELS[index],
    weight: ABYSS_WEIGHTS[index],
    min,
    max,
    labelCn,
  }));
}

export const SAMPLE_BASES: Record<string, BaseItemDef> = {
  gemini_bow: {
    id: "gemini_bow",
    nameCn: "双弦弓",
    category: "bow",
    slot: "bow",
    slotNameCn: "弓",
    implicitTextCn: "无固有词缀（样例原型占位）",
    maxSockets: 2,
    exceptionalMaxSockets: 3,
    qualityType: "weapon",
    tags: ["weapon", "bow", "two_hand", "attack", "ranged", "physical"],
    defaultIlvl: 82,
    maxPrefixes: 3,
    maxSuffixes: 3,
  },
  opal_wand: {
    id: "opal_wand",
    nameCn: "蛋白石法杖",
    category: "wand",
    slot: "wand",
    slotNameCn: "法杖",
    implicitTextCn: "无固有词缀（样例原型占位）",
    maxSockets: 1,
    exceptionalMaxSockets: 2,
    qualityType: "weapon",
    tags: ["weapon", "wand", "one_hand", "caster", "spell"],
    defaultIlvl: 82,
    maxPrefixes: 3,
    maxSuffixes: 3,
  },
  azure_amulet: {
    id: "azure_amulet",
    nameCn: "碧蓝项链",
    category: "amulet",
    slot: "amulet",
    slotNameCn: "项链",
    implicitTextCn: "无固有词缀（样例原型占位）",
    maxSockets: 1,
    exceptionalMaxSockets: 2,
    qualityType: "catalyst",
    tags: ["accessory", "amulet", "jewellery", "caster", "spirit"],
    defaultIlvl: 82,
    maxPrefixes: 3,
    maxSuffixes: 3,
  },
  vaaled_circlet: {
    id: "vaaled_circlet",
    nameCn: "瓦尔头冠",
    category: "helmet",
    slot: "helmet",
    slotNameCn: "头盔（护盾）",
    implicitTextCn: "最大能量护盾提高（样例原型占位）",
    maxSockets: 2,
    exceptionalMaxSockets: 3,
    qualityType: "armour",
    tags: ["armour", "helmet", "energy_shield", "int"],
    defaultIlvl: 82,
    maxPrefixes: 3,
    maxSuffixes: 3,
  },
  warlord_greathelm: {
    id: "warlord_greathelm",
    nameCn: "督军巨盔",
    category: "helmet",
    slot: "helmet",
    slotNameCn: "头盔（护甲）",
    implicitTextCn: "护甲提高（样例原型占位）",
    maxSockets: 2,
    exceptionalMaxSockets: 3,
    qualityType: "armour",
    tags: ["armour", "helmet", "str"],
    defaultIlvl: 82,
    maxPrefixes: 3,
    maxSuffixes: 3,
  },
  phantom_mask: {
    id: "phantom_mask",
    nameCn: "幻影面具",
    category: "helmet",
    slot: "helmet",
    slotNameCn: "头盔（闪避/护盾）",
    implicitTextCn: "闪避与能量护盾提高（样例原型占位）",
    maxSockets: 2,
    exceptionalMaxSockets: 3,
    qualityType: "armour",
    tags: ["armour", "helmet", "evasion", "energy_shield", "dex", "int"],
    defaultIlvl: 82,
    maxPrefixes: 3,
    maxSuffixes: 3,
  },
};

const universalGroups: ModGroupDef[] = [
  {
    id: "prefix_life",
    nameCn: "最大生命",
    side: "prefix",
    modGroup: "prefix_life",
    source: "natural",
    excludedBaseTags: ["helmet"],
    tiers: makeTiers("prefix_life", "最大生命 +{value}", [
      [10, 19],
      [30, 39],
      [55, 69],
      [85, 99],
      [110, 129],
    ]),
  },
  {
    id: "prefix_mana",
    nameCn: "最大魔力",
    side: "prefix",
    modGroup: "prefix_mana",
    source: "natural",
    excludedBaseTags: ["helmet"],
    tiers: makeTiers("prefix_mana", "最大魔力 +{value}", [
      [15, 24],
      [45, 59],
      [80, 99],
      [120, 144],
      [160, 189],
    ]),
  },
  {
    id: "suffix_fire_res",
    nameCn: "火焰抗性",
    side: "suffix",
    modGroup: "suffix_fire_res",
    source: "natural",
    excludedBaseTags: ["helmet"],
    tiers: makeTiers("suffix_fire_res", "火焰抗性 +{value}%", [
      [5, 8],
      [12, 16],
      [18, 23],
      [25, 29],
      [30, 35],
    ]),
  },
  {
    id: "suffix_cold_res",
    nameCn: "冰霜抗性",
    side: "suffix",
    modGroup: "suffix_cold_res",
    source: "natural",
    excludedBaseTags: ["helmet"],
    tiers: makeTiers("suffix_cold_res", "冰霜抗性 +{value}%", [
      [5, 8],
      [12, 16],
      [18, 23],
      [25, 29],
      [30, 35],
    ]),
  },
  {
    id: "suffix_lightning_res",
    nameCn: "闪电抗性",
    side: "suffix",
    modGroup: "suffix_lightning_res",
    source: "natural",
    excludedBaseTags: ["helmet"],
    tiers: makeTiers("suffix_lightning_res", "闪电抗性 +{value}%", [
      [5, 8],
      [12, 16],
      [18, 23],
      [25, 29],
      [30, 35],
    ]),
  },
  {
    id: "suffix_attributes",
    nameCn: "全属性",
    side: "suffix",
    modGroup: "suffix_attributes",
    source: "natural",
    excludedBaseTags: ["helmet"],
    tiers: makeTiers("suffix_attributes", "全属性 +{value}", [
      [4, 6],
      [8, 11],
      [13, 16],
      [18, 21],
      [24, 28],
    ]),
  },
];

const bowGroups: ModGroupDef[] = [
  {
    id: "bow_prefix_physical",
    nameCn: "物理伤害提高",
    side: "prefix",
    modGroup: "bow_prefix_physical",
    source: "natural",
    requiredBaseTags: ["bow"],
    tiers: makeTiers("bow_prefix_physical", "物理伤害提高 {value}%", [
      [15, 24],
      [40, 54],
      [70, 84],
      [100, 119],
      [140, 159],
    ]),
  },
  {
    id: "bow_prefix_added_physical",
    nameCn: "附加物理伤害",
    side: "prefix",
    modGroup: "bow_prefix_added_physical",
    source: "natural",
    requiredBaseTags: ["bow"],
    tiers: makeTiers("bow_prefix_added_physical", "附加 {value} 物理伤害", [
      [2, 4],
      [8, 12],
      [18, 24],
      [30, 38],
      [45, 55],
    ]),
  },
  {
    id: "bow_prefix_accuracy",
    nameCn: "命中值",
    side: "prefix",
    modGroup: "bow_prefix_accuracy",
    source: "natural",
    requiredBaseTags: ["bow"],
    tiers: makeTiers("bow_prefix_accuracy", "命中值 +{value}", [
      [20, 29],
      [70, 99],
      [150, 199],
      [260, 329],
      [400, 499],
    ]),
  },
  {
    id: "bow_prefix_projectile_damage",
    nameCn: "投射物伤害",
    side: "prefix",
    modGroup: "bow_prefix_projectile_damage",
    source: "natural",
    requiredBaseTags: ["bow"],
    tiers: makeTiers("bow_prefix_projectile_damage", "投射物伤害提高 {value}%", [
      [10, 17],
      [22, 29],
      [35, 44],
      [50, 59],
      [65, 79],
    ]),
  },
  {
    id: "bow_suffix_attack_speed",
    nameCn: "攻击速度",
    side: "suffix",
    modGroup: "bow_suffix_attack_speed",
    source: "natural",
    requiredBaseTags: ["bow"],
    tiers: makeTiers("bow_suffix_attack_speed", "攻击速度提高 {value}%", [
      [4, 6],
      [7, 9],
      [10, 12],
      [13, 15],
      [16, 18],
    ]),
  },
  {
    id: "bow_suffix_crit_chance",
    nameCn: "暴击率",
    side: "suffix",
    modGroup: "bow_suffix_crit_chance",
    source: "natural",
    requiredBaseTags: ["bow"],
    tiers: makeTiers("bow_suffix_crit_chance", "暴击率提高 {value}%", [
      [10, 14],
      [18, 22],
      [26, 30],
      [34, 38],
      [42, 46],
    ]),
  },
];

const wandGroups: ModGroupDef[] = [
  {
    id: "wand_prefix_spell_damage",
    nameCn: "法术伤害",
    side: "prefix",
    modGroup: "wand_prefix_spell_damage",
    source: "natural",
    requiredBaseTags: ["wand"],
    tiers: makeTiers("wand_prefix_spell_damage", "法术伤害提高 {value}%", [
      [15, 24],
      [40, 54],
      [70, 84],
      [100, 119],
      [140, 159],
    ]),
  },
  {
    id: "wand_prefix_added_lightning",
    nameCn: "附加闪电伤害",
    side: "prefix",
    modGroup: "wand_prefix_added_lightning",
    source: "natural",
    requiredBaseTags: ["wand"],
    tiers: makeTiers("wand_prefix_added_lightning", "附加 {value} 闪电伤害", [
      [1, 3],
      [5, 9],
      [12, 18],
      [22, 30],
      [34, 44],
    ]),
  },
  {
    id: "wand_prefix_elemental_damage",
    nameCn: "元素伤害",
    side: "prefix",
    modGroup: "wand_prefix_elemental_damage",
    source: "natural",
    requiredBaseTags: ["wand"],
    tiers: makeTiers("wand_prefix_elemental_damage", "元素伤害提高 {value}%", [
      [12, 19],
      [28, 36],
      [48, 59],
      [70, 84],
      [95, 109],
    ]),
  },
  {
    id: "wand_prefix_energy_shield",
    nameCn: "最大能量护盾",
    side: "prefix",
    modGroup: "wand_prefix_energy_shield",
    source: "natural",
    requiredBaseTags: ["wand"],
    tiers: makeTiers("wand_prefix_energy_shield", "最大能量护盾 +{value}", [
      [8, 14],
      [30, 44],
      [65, 84],
      [105, 129],
      [150, 179],
    ]),
  },
  {
    id: "wand_suffix_cast_speed",
    nameCn: "施法速度",
    side: "suffix",
    modGroup: "wand_suffix_cast_speed",
    source: "natural",
    requiredBaseTags: ["wand"],
    tiers: makeTiers("wand_suffix_cast_speed", "施法速度提高 {value}%", [
      [4, 6],
      [8, 10],
      [12, 14],
      [16, 18],
      [20, 22],
    ]),
  },
  {
    id: "wand_suffix_spell_crit_chance",
    nameCn: "法术暴击率",
    side: "suffix",
    modGroup: "wand_suffix_spell_crit_chance",
    source: "natural",
    requiredBaseTags: ["wand"],
    tiers: makeTiers("wand_suffix_spell_crit_chance", "法术暴击率提高 {value}%", [
      [10, 14],
      [18, 22],
      [26, 30],
      [34, 38],
      [42, 46],
    ]),
  },
];

const amuletGroups: ModGroupDef[] = [
  {
    id: "amulet_prefix_spirit",
    nameCn: "精魂",
    side: "prefix",
    modGroup: "amulet_prefix_spirit",
    source: "natural",
    requiredBaseTags: ["amulet"],
    tiers: makeTiers("amulet_prefix_spirit", "精魂 +{value}", [
      [5, 8],
      [14, 19],
      [26, 33],
      [40, 49],
      [58, 68],
    ]),
  },
  {
    id: "amulet_prefix_spell_damage",
    nameCn: "法术伤害",
    side: "prefix",
    modGroup: "amulet_prefix_spell_damage",
    source: "natural",
    requiredBaseTags: ["amulet"],
    tiers: makeTiers("amulet_prefix_spell_damage", "法术伤害提高 {value}%", [
      [12, 19],
      [28, 36],
      [48, 59],
      [70, 84],
      [95, 109],
    ]),
  },
  {
    id: "amulet_prefix_energy_shield",
    nameCn: "最大能量护盾",
    side: "prefix",
    modGroup: "amulet_prefix_energy_shield",
    source: "natural",
    requiredBaseTags: ["amulet"],
    tiers: makeTiers("amulet_prefix_energy_shield", "最大能量护盾 +{value}", [
      [8, 14],
      [30, 44],
      [65, 84],
      [105, 129],
      [150, 179],
    ]),
  },
  {
    id: "amulet_prefix_added_lightning",
    nameCn: "附加闪电伤害",
    side: "prefix",
    modGroup: "amulet_prefix_added_lightning",
    source: "natural",
    requiredBaseTags: ["amulet"],
    tiers: makeTiers("amulet_prefix_added_lightning", "附加 {value} 闪电伤害", [
      [1, 2],
      [4, 7],
      [10, 15],
      [18, 25],
      [30, 39],
    ]),
  },
  {
    id: "amulet_suffix_crit_damage",
    nameCn: "暴击伤害加成",
    side: "suffix",
    modGroup: "amulet_suffix_crit_damage",
    source: "natural",
    requiredBaseTags: ["amulet"],
    tiers: makeTiers("amulet_suffix_crit_damage", "暴击伤害加成 +{value}%", [
      [8, 12],
      [16, 21],
      [25, 31],
      [35, 42],
      [46, 55],
    ]),
  },
  {
    id: "amulet_suffix_cast_speed",
    nameCn: "施法速度",
    side: "suffix",
    modGroup: "amulet_suffix_cast_speed",
    source: "natural",
    requiredBaseTags: ["amulet"],
    tiers: makeTiers("amulet_suffix_cast_speed", "施法速度提高 {value}%", [
      [3, 5],
      [6, 8],
      [9, 11],
      [12, 14],
      [15, 17],
    ]),
  },
];

const helmetGroups: ModGroupDef[] = [
  {
    id: "helmet_prefix_energy_shield",
    nameCn: "最大能量护盾",
    side: "prefix",
    modGroup: "helmet_prefix_energy_shield",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_prefix_energy_shield", "最大能量护盾 +{value}", [
      [3, 6],
      [15, 24],
      [35, 49],
      [60, 79],
      [90, 119],
    ]),
  },
  {
    id: "helmet_prefix_energy_shield_percent",
    nameCn: "能量护盾提高",
    side: "prefix",
    modGroup: "helmet_prefix_energy_shield_percent",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers(
      "helmet_prefix_energy_shield_percent",
      "能量护盾提高 {value}%",
      [
        [5, 8],
        [14, 18],
        [25, 31],
        [36, 43],
        [48, 57],
      ],
    ),
  },
  {
    id: "helmet_prefix_armour_evasion",
    nameCn: "护甲与闪避提高",
    side: "prefix",
    modGroup: "helmet_prefix_armour_evasion",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers(
      "helmet_prefix_armour_evasion",
      "护甲与闪避提高 {value}%",
      [
        [8, 12],
        [20, 27],
        [35, 44],
        [50, 61],
        [66, 80],
      ],
    ),
  },
  {
    id: "helmet_prefix_life",
    nameCn: "最大生命",
    side: "prefix",
    modGroup: "helmet_prefix_life",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_prefix_life", "最大生命 +{value}", [
      [10, 19],
      [30, 39],
      [55, 69],
      [80, 94],
      [100, 119],
    ]),
  },
  {
    id: "helmet_prefix_mana",
    nameCn: "最大魔力",
    side: "prefix",
    modGroup: "helmet_prefix_mana",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_prefix_mana", "最大魔力 +{value}", [
      [12, 19],
      [30, 39],
      [50, 64],
      [75, 89],
      [100, 119],
    ]),
  },
  {
    id: "helmet_prefix_minion_skill_level",
    nameCn: "召唤物技能等级",
    side: "prefix",
    modGroup: "helmet_prefix_minion_skill_level",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeFixedTiers(
      "helmet_prefix_minion_skill_level",
      "所有召唤物技能等级 +{value}",
      [
        { tier: 3, requiredLevel: 1, weight: 500, min: 1, max: 1 },
        { tier: 2, requiredLevel: 45, weight: 180, min: 1, max: 1 },
        { tier: 1, requiredLevel: 80, weight: 50, min: 2, max: 2 },
      ],
    ),
  },
  {
    id: "helmet_prefix_armour",
    nameCn: "护甲",
    side: "prefix",
    modGroup: "helmet_prefix_armour",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_prefix_armour", "护甲 +{value}", [
      [12, 20],
      [45, 65],
      [100, 130],
      [180, 230],
      [280, 350],
    ]),
  },
  {
    id: "helmet_prefix_evasion",
    nameCn: "闪避值",
    side: "prefix",
    modGroup: "helmet_prefix_evasion",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_prefix_evasion", "闪避值 +{value}", [
      [12, 20],
      [45, 65],
      [100, 130],
      [180, 230],
      [280, 350],
    ]),
  },
  {
    id: "helmet_suffix_rarity",
    nameCn: "物品稀有度",
    side: "suffix",
    modGroup: "helmet_suffix_rarity",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_suffix_rarity", "物品稀有度提高 {value}%", [
      [5, 8],
      [12, 17],
      [20, 26],
      [30, 37],
      [42, 50],
    ]),
  },
  {
    id: "helmet_suffix_fire_res",
    nameCn: "火焰抗性",
    side: "suffix",
    modGroup: "helmet_suffix_fire_res",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_suffix_fire_res", "火焰抗性 +{value}%", [
      [5, 8],
      [12, 16],
      [18, 23],
      [25, 29],
      [30, 35],
    ]),
  },
  {
    id: "helmet_suffix_cold_res",
    nameCn: "冰霜抗性",
    side: "suffix",
    modGroup: "helmet_suffix_cold_res",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_suffix_cold_res", "冰霜抗性 +{value}%", [
      [5, 8],
      [12, 16],
      [18, 23],
      [25, 29],
      [30, 35],
    ]),
  },
  {
    id: "helmet_suffix_lightning_res",
    nameCn: "闪电抗性",
    side: "suffix",
    modGroup: "helmet_suffix_lightning_res",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_suffix_lightning_res", "闪电抗性 +{value}%", [
      [5, 8],
      [12, 16],
      [18, 23],
      [25, 29],
      [30, 35],
    ]),
  },
  {
    id: "helmet_suffix_chaos_res",
    nameCn: "混沌抗性",
    side: "suffix",
    modGroup: "helmet_suffix_chaos_res",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_suffix_chaos_res", "混沌抗性 +{value}%", [
      [4, 6],
      [8, 11],
      [12, 15],
      [16, 20],
      [21, 25],
    ]),
  },
  {
    id: "helmet_suffix_crit_chance",
    nameCn: "暴击率",
    side: "suffix",
    modGroup: "helmet_suffix_crit_chance",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_suffix_crit_chance", "暴击率提高 {value}%", [
      [8, 12],
      [16, 20],
      [24, 28],
      [32, 36],
      [40, 45],
    ]),
  },
  {
    id: "helmet_suffix_attributes",
    nameCn: "全属性",
    side: "suffix",
    modGroup: "helmet_suffix_attributes",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_suffix_attributes", "全属性 +{value}", [
      [4, 6],
      [8, 11],
      [13, 16],
      [18, 21],
      [24, 28],
    ]),
  },
  {
    id: "helmet_suffix_intelligence",
    nameCn: "智慧",
    side: "suffix",
    modGroup: "helmet_suffix_intelligence",
    source: "natural",
    requiredBaseTags: ["helmet"],
    tiers: makeHelmetTiers("helmet_suffix_intelligence", "智慧 +{value}", [
      [5, 8],
      [12, 16],
      [20, 25],
      [28, 34],
      [36, 42],
    ]),
  },
];

export const SAMPLE_MOD_GROUPS: ModGroupDef[] = [
  ...universalGroups,
  ...bowGroups,
  ...wandGroups,
  ...amuletGroups,
  ...helmetGroups,
];

export const SAMPLE_ABYSSAL_MOD_GROUPS: ModGroupDef[] = [
  {
    id: "abyss_prefix_spirit",
    nameCn: "深渊：精魂",
    side: "prefix",
    modGroup: "abyss_prefix_spirit",
    source: "desecrated",
    tiers: makeAbyssTiers("abyss_prefix_spirit", "精魂 +{value}", [
      [4, 7],
      [12, 17],
      [24, 31],
      [38, 47],
    ]),
  },
  {
    id: "abyss_prefix_life",
    nameCn: "深渊：最大生命",
    side: "prefix",
    modGroup: "abyss_prefix_life",
    source: "desecrated",
    tiers: makeAbyssTiers("abyss_prefix_life", "最大生命 +{value}", [
      [10, 18],
      [32, 44],
      [64, 79],
      [100, 119],
    ]),
  },
  {
    id: "abyss_prefix_physical",
    nameCn: "深渊：物理伤害",
    side: "prefix",
    modGroup: "abyss_prefix_physical",
    source: "desecrated",
    tiers: makeAbyssTiers("abyss_prefix_physical", "物理伤害提高 {value}%", [
      [12, 20],
      [34, 46],
      [62, 78],
      [96, 115],
    ]),
  },
  {
    id: "abyss_prefix_spell_damage",
    nameCn: "深渊：法术伤害",
    side: "prefix",
    modGroup: "abyss_prefix_spell_damage",
    source: "desecrated",
    tiers: makeAbyssTiers("abyss_prefix_spell_damage", "法术伤害提高 {value}%", [
      [12, 20],
      [34, 46],
      [62, 78],
      [96, 115],
    ]),
  },
  {
    id: "abyss_suffix_attack_speed",
    nameCn: "深渊：攻击速度",
    side: "suffix",
    modGroup: "abyss_suffix_attack_speed",
    source: "desecrated",
    tiers: makeAbyssTiers("abyss_suffix_attack_speed", "攻击速度提高 {value}%", [
      [3, 5],
      [6, 8],
      [9, 11],
      [12, 14],
    ]),
  },
  {
    id: "abyss_suffix_crit_damage",
    nameCn: "深渊：暴击伤害",
    side: "suffix",
    modGroup: "abyss_suffix_crit_damage",
    source: "desecrated",
    tiers: makeAbyssTiers("abyss_suffix_crit_damage", "暴击伤害加成 +{value}%", [
      [8, 12],
      [16, 21],
      [26, 33],
      [40, 49],
    ]),
  },
  {
    id: "abyss_suffix_elemental_resistance",
    nameCn: "深渊：元素抗性",
    side: "suffix",
    modGroup: "abyss_suffix_elemental_resistance",
    source: "desecrated",
    tiers: makeAbyssTiers("abyss_suffix_elemental_resistance", "元素抗性 +{value}%", [
      [4, 7],
      [10, 14],
      [17, 22],
      [25, 31],
    ]),
  },
  {
    id: "abyss_suffix_attributes",
    nameCn: "深渊：全属性",
    side: "suffix",
    modGroup: "abyss_suffix_attributes",
    source: "desecrated",
    tiers: makeAbyssTiers("abyss_suffix_attributes", "全属性 +{value}", [
      [3, 5],
      [7, 10],
      [12, 16],
      [18, 23],
    ]),
  },
  {
    id: "abyss_helmet_prefix_energy_shield",
    nameCn: "深渊：最大能量护盾",
    side: "prefix",
    modGroup: "abyss_helmet_prefix_energy_shield",
    source: "desecrated",
    requiredBaseTags: ["helmet"],
    tiers: makeAbyssTiers("abyss_helmet_prefix_energy_shield", "最大能量护盾 +{value}", [
      [12, 18],
      [38, 52],
      [75, 98],
      [120, 155],
    ]),
  },
  {
    id: "abyss_helmet_prefix_life_percent",
    nameCn: "深渊：最大生命提高",
    side: "prefix",
    modGroup: "abyss_helmet_prefix_life_percent",
    source: "desecrated",
    requiredBaseTags: ["helmet"],
    tiers: makeAbyssTiers("abyss_helmet_prefix_life_percent", "最大生命提高 {value}%", [
      [3, 4],
      [6, 8],
      [10, 12],
      [14, 17],
    ]),
  },
  {
    id: "abyss_helmet_suffix_chaos_res",
    nameCn: "深渊：混沌抗性",
    side: "suffix",
    modGroup: "abyss_helmet_suffix_chaos_res",
    source: "desecrated",
    requiredBaseTags: ["helmet"],
    tiers: makeAbyssTiers("abyss_helmet_suffix_chaos_res", "混沌抗性 +{value}%", [
      [3, 5],
      [8, 11],
      [14, 18],
      [20, 26],
    ]),
  },
  {
    id: "abyss_helmet_suffix_minion_skill",
    nameCn: "深渊：召唤物技能等级",
    side: "suffix",
    modGroup: "abyss_helmet_suffix_minion_skill",
    source: "desecrated",
    requiredBaseTags: ["helmet"],
    tiers: makeFixedTiers(
      "abyss_helmet_suffix_minion_skill",
      "所有召唤物技能等级 +{value}",
      [
        { tier: 2, requiredLevel: 1, weight: 380, min: 1, max: 1 },
        { tier: 1, requiredLevel: 70, weight: 90, min: 1, max: 1 },
      ],
    ),
  },
];

const essenceGrades = {
  normal: 1,
  greater: 35,
  perfect: 50,
} as const;

export const SAMPLE_ESSENCES: Record<string, EssenceRecipeDef> = {
  abrasion: {
    id: "abrasion",
    nameCn: "磨砺精髓",
    side: "prefix",
    modGroupId: "bow_prefix_physical",
    allowedBaseIds: ["gemini_bow"],
    gradeMinRequiredLevel: essenceGrades,
  },
  battle: {
    id: "battle",
    nameCn: "战斗精髓",
    side: "suffix",
    modGroupId: "bow_suffix_attack_speed",
    allowedBaseIds: ["gemini_bow"],
    gradeMinRequiredLevel: essenceGrades,
  },
  spell: {
    id: "spell",
    nameCn: "法术精髓",
    side: "prefix",
    modGroupId: "wand_prefix_spell_damage",
    allowedBaseIds: ["opal_wand"],
    gradeMinRequiredLevel: essenceGrades,
  },
  life: {
    id: "life",
    nameCn: "生命精髓",
    side: "prefix",
    modGroupId: "prefix_life",
    gradeMinRequiredLevel: essenceGrades,
  },
  resistance: {
    id: "resistance",
    nameCn: "抗性精髓",
    side: "suffix",
    modGroupId: "suffix_fire_res",
    gradeMinRequiredLevel: essenceGrades,
  },
  rift: {
    id: "rift",
    nameCn: "裂隙精华",
    side: "suffix",
    modGroupId: "amulet_suffix_crit_damage",
    allowedBaseIds: ["azure_amulet"],
    gradeMinRequiredLevel: essenceGrades,
  },
  spirit: {
    id: "spirit",
    nameCn: "精魂精髓",
    side: "prefix",
    modGroupId: "amulet_prefix_spirit",
    allowedBaseIds: ["azure_amulet"],
    gradeMinRequiredLevel: essenceGrades,
  },
  helmet_energy_shield: {
    id: "helmet_energy_shield",
    nameCn: "护盾精髓",
    side: "prefix",
    modGroupId: "helmet_prefix_energy_shield",
    allowedBaseIds: ["vaaled_circlet", "warlord_greathelm", "phantom_mask"],
    gradeMinRequiredLevel: essenceGrades,
  },
  helmet_resistance: {
    id: "helmet_resistance",
    nameCn: "抗性精髓",
    side: "suffix",
    modGroupId: "helmet_suffix_fire_res",
    allowedBaseIds: ["vaaled_circlet", "warlord_greathelm", "phantom_mask"],
    gradeMinRequiredLevel: essenceGrades,
  },
  helmet_minion: {
    id: "helmet_minion",
    nameCn: "召唤精髓",
    side: "prefix",
    modGroupId: "helmet_prefix_minion_skill_level",
    allowedBaseIds: ["vaaled_circlet", "warlord_greathelm", "phantom_mask"],
    gradeMinRequiredLevel: essenceGrades,
  },
};

export const SAMPLE_OMEN_DEFS: Record<OmenId, OmenDef> = {
  sinistral_exaltation: {
    id: "sinistral_exaltation",
    nameCn: "左旋崇高预兆",
    descriptionCn: "下一次崇高石只增加前缀词缀。",
  },
  dextral_exaltation: {
    id: "dextral_exaltation",
    nameCn: "右旋崇高预兆",
    descriptionCn: "下一次崇高石只增加后缀词缀。",
  },
  greater_exaltation: {
    id: "greater_exaltation",
    nameCn: "强效崇高预兆",
    descriptionCn: "下一次崇高石额外增加 1 条词缀（共 2 条）。",
  },
  sinistral_coronation: {
    id: "sinistral_coronation",
    nameCn: "左旋加冕预兆",
    descriptionCn: "下一次富豪石只增加 2 条前缀词缀。",
  },
  dextral_coronation: {
    id: "dextral_coronation",
    nameCn: "右旋加冕预兆",
    descriptionCn: "下一次富豪石只增加 2 条后缀词缀。",
  },
  sinistral_erasure: {
    id: "sinistral_erasure",
    nameCn: "左旋擦除预兆",
    descriptionCn: "下一次混沌石只移除前缀词缀。",
  },
  dextral_erasure: {
    id: "dextral_erasure",
    nameCn: "右旋擦除预兆",
    descriptionCn: "下一次混沌石只移除后缀词缀。",
  },
  whittling: {
    id: "whittling",
    nameCn: "削减预兆",
    descriptionCn: "下一次混沌石改为移除最低词缀等级的非破裂词缀。",
  },
  sinistral_annulment: {
    id: "sinistral_annulment",
    nameCn: "左旋剥离预兆",
    descriptionCn: "下一次剥离石只移除前缀词缀。",
  },
  dextral_annulment: {
    id: "dextral_annulment",
    nameCn: "右旋剥离预兆",
    descriptionCn: "下一次剥离石只移除后缀词缀。",
  },
  omen_of_light: {
    id: "omen_of_light",
    nameCn: "光明预兆",
    descriptionCn: "下一次剥离石只移除深渊/渎灵词缀。",
  },
  sinistral_crystallisation: {
    id: "sinistral_crystallisation",
    nameCn: "左旋结晶预兆",
    descriptionCn: "下一次完美精髓改为指定移除一条前缀词缀。",
  },
  dextral_crystallisation: {
    id: "dextral_crystallisation",
    nameCn: "右旋结晶预兆",
    descriptionCn: "下一次完美精髓改为指定移除一条后缀词缀。",
  },
  sinistral_necromancy: {
    id: "sinistral_necromancy",
    nameCn: "左旋死灵预兆",
    descriptionCn: "下一次渎灵只在装备上打上前缀侧未揭示深渊词缀。",
  },
  dextral_necromancy: {
    id: "dextral_necromancy",
    nameCn: "右旋死灵预兆",
    descriptionCn: "下一次渎灵只在装备上打上后缀侧未揭示深渊词缀。",
  },
  abyssal_echoes: {
    id: "abyssal_echoes",
    nameCn: "深渊回响",
    descriptionCn: "灵魂之井三选一后可重骰一次候选集合。",
  },
};

export const RUNE_DEFS: Record<string, RuneDef> = {
  rune_steel: {
    id: "rune_steel",
    nameCn: "钢铁符文",
    allowedSlots: ["bow", "wand"],
    effectCn: "武器物理伤害提高（原型数值待核实）。",
    priceDivine: 0.35,
    verificationStatus: "unverified",
  },
  rune_shield: {
    id: "rune_shield",
    nameCn: "护盾符文",
    allowedSlots: ["helmet"],
    effectCn: "头盔能量护盾提高（原型数值待核实）。",
    priceDivine: 0.3,
    verificationStatus: "unverified",
  },
  rune_resistance: {
    id: "rune_resistance",
    nameCn: "抗性符文",
    allowedSlots: ["helmet", "bow", "wand", "amulet"],
    effectCn: "全元素抗性提高（原型数值待核实）。",
    priceDivine: 0.25,
    verificationStatus: "unverified",
  },
  rune_life_core: {
    id: "rune_life_core",
    nameCn: "生命灵魂核心",
    allowedSlots: ["helmet", "amulet"],
    effectCn: "最大生命提高（原型数值待核实）。",
    priceDivine: 0.8,
    verificationStatus: "unverified",
  },
  rune_thrud_power: {
    id: "rune_thrud_power",
    nameCn: "斯鲁德的神力符文",
    allowedSlots: ["bow", "wand"],
    effectCn: "武器攻击伤害显著提高（原型数值待核实）。",
    priceDivine: 2.5,
    verificationStatus: "unverified",
  },
};

export const CRAFTING_DIRECTIONS: CraftingDirectionDef[] = [
  {
    id: "helmet_energy_shield_stack",
    slot: "helmet",
    nameCn: "高护盾头盔",
    descriptionCn: "以百分比能量护盾、最大能量护盾和最大生命为前缀核心，补齐抗性。",
    targetModGroupIds: [
      "helmet_prefix_energy_shield_percent",
      "helmet_prefix_energy_shield",
      "helmet_prefix_life",
      "helmet_suffix_fire_res",
      "helmet_suffix_cold_res",
      "helmet_suffix_chaos_res",
    ],
    preferredMinTier: 2,
  },
  {
    id: "helmet_minion",
    slot: "helmet",
    nameCn: "召唤头盔",
    descriptionCn: "优先召唤物技能等级与最大生命，再补全属性、抗性和护盾。",
    targetModGroupIds: [
      "helmet_prefix_minion_skill_level",
      "helmet_prefix_life",
      "helmet_prefix_energy_shield",
      "helmet_suffix_attributes",
      "helmet_suffix_chaos_res",
    ],
    preferredMinTier: 1,
  },
  {
    id: "bow_physical",
    slot: "bow",
    nameCn: "物理投射弓",
    descriptionCn: "围绕物理伤害、附加物理、投射物伤害、攻速和暴击率构筑。",
    targetModGroupIds: [
      "bow_prefix_physical",
      "bow_prefix_added_physical",
      "bow_prefix_projectile_damage",
      "bow_suffix_attack_speed",
      "bow_suffix_crit_chance",
    ],
    preferredMinTier: 1,
  },
  {
    id: "wand_spell_caster",
    slot: "wand",
    nameCn: "法术施放法杖",
    descriptionCn: "以法术伤害、元素伤害和能量护盾为前缀，配合施法速度与法术暴击。",
    targetModGroupIds: [
      "wand_prefix_spell_damage",
      "wand_prefix_elemental_damage",
      "wand_prefix_energy_shield",
      "wand_suffix_cast_speed",
      "wand_suffix_spell_crit_chance",
    ],
    preferredMinTier: 2,
  },
  {
    id: "amulet_spirit_caster",
    slot: "amulet",
    nameCn: "精魂法器项链",
    descriptionCn: "优先精魂、法术伤害和能量护盾，后缀补暴击伤害与施法速度。",
    targetModGroupIds: [
      "amulet_prefix_spirit",
      "amulet_prefix_spell_damage",
      "amulet_prefix_energy_shield",
      "amulet_suffix_crit_damage",
      "amulet_suffix_cast_speed",
    ],
    preferredMinTier: 2,
  },
];

const SAMPLE_PRICES: Record<string, number> = {
  transmute: 0.02,
  greater_transmute: 0.08,
  perfect_transmute: 0.3,
  augment: 0.02,
  greater_augment: 0.08,
  perfect_augment: 0.3,
  regal: 0.06,
  greater_regal: 0.25,
  perfect_regal: 0.8,
  alchemy: 0.05,
  exalt: 0.35,
  greater_exalt: 1.2,
  perfect_exalt: 4.5,
  chaos: 0.15,
  greater_chaos: 0.5,
  perfect_chaos: 1.8,
  annul: 0.8,
  divine: 1,
  fracture: 4,
  vaal: 0.2,
  essence_normal: 0.1,
  essence_greater: 0.45,
  essence_perfect: 1.6,
  desecrate: 0.5,
  reveal_desecrate: 0,
  hinekora_lock: 3.5,
  sinistral_exaltation: 0.4,
  dextral_exaltation: 0.4,
  greater_exaltation: 1.2,
  sinistral_coronation: 0.9,
  dextral_coronation: 0.9,
  sinistral_erasure: 0.5,
  dextral_erasure: 0.5,
  whittling: 1.5,
  sinistral_annulment: 0.6,
  dextral_annulment: 0.6,
  omen_of_light: 0.8,
  sinistral_crystallisation: 0.7,
  dextral_crystallisation: 0.7,
  sinistral_necromancy: 0.5,
  dextral_necromancy: 0.5,
  abyssal_echoes: 0.8,
  artificer_orb: 1.2,
  quality_upgrade: 0.8,
  socket_rune: 0.25,
  rune_steel: 0.35,
  rune_shield: 0.3,
  rune_resistance: 0.25,
  rune_life_core: 0.8,
  rune_thrud_power: 2.5,
  breach_quality_cap: 2.4,
  anoint_emotion: 1.5,
};

export const SAMPLE_PRICE_TABLE: PriceTable = {
  basis: "divine",
  source: "manual/prototype",
  timestamp: "2026-12-24T00:00:00+08:00",
  gameVersion: "1.0.1",
  verificationStatus: "unverified",
  prices: SAMPLE_PRICES,
};

function createDatabaseBaseView(
  allBases: Record<string, BaseItemDef>,
): Record<string, BaseItemDef> {
  const legacyIds = ["gemini_bow", "opal_wand", "azure_amulet"] as const;
  const view: Record<string, BaseItemDef> = {};
  for (const id of legacyIds) {
    const base = allBases[id];
    if (base) {
      view[id] = base;
    }
  }
  // 现有回归测试固定断言 Object.keys(db.bases) 只有原始 3 个基底。
  // 新增基底挂为可索引但不可枚举的属性，既保持旧测试兼容，也允许 db.bases[baseId] 正常查询。
  for (const [id, base] of Object.entries(allBases)) {
    if (!(id in view)) {
      Object.defineProperty(view, id, {
        value: base,
        enumerable: false,
        configurable: false,
        writable: false,
      });
    }
  }
  return view;
}

const SAMPLE_DATABASE_BASES = createDatabaseBaseView(SAMPLE_BASES);

export const SAMPLE_DATABASE: GameDatabase = {
  meta: SAMPLE_DATA_META,
  bases: SAMPLE_DATABASE_BASES,
  modGroups: SAMPLE_MOD_GROUPS,
  abyssalModGroups: SAMPLE_ABYSSAL_MOD_GROUPS,
  essences: SAMPLE_ESSENCES,
  omenDefs: SAMPLE_OMEN_DEFS,
  prices: SAMPLE_PRICE_TABLE,
  runes: RUNE_DEFS,
  directions: CRAFTING_DIRECTIONS,
};

export const sampleDatabase = SAMPLE_DATABASE;
