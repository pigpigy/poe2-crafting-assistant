import type {
  BaseItemDef,
  DataMeta,
  EssenceRecipeDef,
  GameDatabase,
  ModGroupDef,
  ModTierDef,
  OmenDef,
  OmenId,
  PriceTable,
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
    tags: ["weapon", "bow", "two_hand", "attack", "ranged", "physical"],
    defaultIlvl: 82,
    maxPrefixes: 3,
    maxSuffixes: 3,
  },
  opal_wand: {
    id: "opal_wand",
    nameCn: "蛋白石法杖",
    category: "wand",
    tags: ["weapon", "wand", "one_hand", "caster", "spell"],
    defaultIlvl: 82,
    maxPrefixes: 3,
    maxSuffixes: 3,
  },
  azure_amulet: {
    id: "azure_amulet",
    nameCn: "碧蓝项链",
    category: "amulet",
    tags: ["accessory", "amulet", "jewellery", "caster", "spirit"],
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

export const SAMPLE_MOD_GROUPS: ModGroupDef[] = [
  ...universalGroups,
  ...bowGroups,
  ...wandGroups,
  ...amuletGroups,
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
};

export const SAMPLE_PRICE_TABLE: PriceTable = {
  basis: "divine",
  source: "manual/prototype",
  timestamp: "2026-12-24T00:00:00+08:00",
  gameVersion: "1.0.1",
  verificationStatus: "unverified",
  prices: SAMPLE_PRICES,
};

export const SAMPLE_DATABASE: GameDatabase = {
  meta: SAMPLE_DATA_META,
  bases: SAMPLE_BASES,
  modGroups: SAMPLE_MOD_GROUPS,
  abyssalModGroups: SAMPLE_ABYSSAL_MOD_GROUPS,
  essences: SAMPLE_ESSENCES,
  omenDefs: SAMPLE_OMEN_DEFS,
  prices: SAMPLE_PRICE_TABLE,
};

export const sampleDatabase = SAMPLE_DATABASE;
