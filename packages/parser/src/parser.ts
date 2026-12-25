import {
  SAMPLE_BASES,
  SAMPLE_DATABASE,
  buildAvailablePool,
  createInitialItem,
  type AffixSide,
  type AppliedMod,
  type BaseItemDef,
  type EquipmentSlot,
  type GameDatabase,
  type ItemRarity,
  type ModGroupDef,
  type ModSource,
  type ModTierDef,
} from "@poe2/engine";
import type { DetectedItemMeta, ParseItemResult, ParsedModReport } from "./types.js";

const TRAD_TO_SIMP: Record<string, string> = {
  護: "护",
  頭: "头",
  雙: "双",
  項: "项",
  鍊: "链",
  階: "阶",
  層: "层",
  質: "质",
  瀆: "渎",
  靈: "灵",
  淵: "渊",
  藝: "艺",
  術: "术",
  擊: "击",
  傷: "伤",
  電: "电",
  閃: "闪",
  禦: "御",
  劍: "剑",
  長: "长",
  靴: "靴",
  盔: "盔",
  甲: "甲",
  綴: "缀",
  詞: "词",
  類: "类",
  別: "别",
  級: "级",
  數: "数",
  點: "点",
  擊中: "击中",
  釋: "释",
  施: "施",
  裝: "装",
  備: "备",
  稀: "稀",
  有: "有",
  度: "度",
  減: "减",
  增: "增",
  強: "强",
  體: "体",
  智: "智",
  敏: "敏",
  屬: "属",
  性: "性",
  精: "精",
  魂: "魂",
  瓦: "瓦",
  爾: "尔",
  紋: "纹",
  法: "法",
  杖: "杖",
  弓: "弓",
  戒: "戒",
  指: "指",
  帶: "带",
  腰: "腰",
  盾: "盾",
  裂: "裂",
  隙: "隙",
  紫: "紫",
  晶: "晶",
  泰: "泰",
  坦: "坦",
  奧: "奥",
  幻: "幻",
  影: "影",
  督: "督",
  軍: "军",
  巨: "巨",
  掠: "掠",
  奪: "夺",
  鐵: "铁",
  鋼: "钢",
  符: "符",
  文: "文",
  心: "心",
  核: "核",
};

function normalizeText(input: string): string {
  let out = "";
  for (const ch of input) {
    out += TRAD_TO_SIMP[ch] ?? ch;
  }
  return out
    .replace(/\u3000/g, " ")
    .replace(/：/g, ":")
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .trim();
}

const ITEM_CLASS_TO_SLOT: Array<[RegExp, EquipmentSlot]> = [
  [/头盔|helmets?/i, "helmet"],
  [/胸甲|body armours?/i, "body_armour"],
  [/手套|gloves?/i, "gloves"],
  [/鞋子|长靴|boots?/i, "boots"],
  [/法器|盾牌|foci|focus|shields?|bucklers?|targes?/i, "shield"],
  [/项链|amulets?/i, "amulet"],
  [/戒指|rings?/i, "ring"],
  [/腰带|belts?/i, "belt"],
  [/弓|bows?/i, "bow"],
  [/法杖|wands?/i, "wand"],
  [/双手剑|two hand swords?/i, "two_hand_sword"],
];

const ENGLISH_BASE_ALIASES: Record<string, string> = {
  "vaaled circlet": "vaaled_circlet",
  "warlord greathelm": "warlord_greathelm",
  "phantom mask": "phantom_mask",
  "vaaled regalia": "vaaled_regalia",
  "titan plate": "titan_plate",
  "conjurer cloak": "conjurer_cloak",
  "arcane gloves": "arcane_gloves",
  "spiked gauntlets": "spiked_gauntlets",
  "sorcerer boots": "sorcerer_boots",
  "titan greaves": "titan_greaves",
  "crest focus": "crest_focus",
  "colossal tower shield": "colossal_tower_shield",
  "azure amulet": "azure_amulet",
  "breach ring": "breach_ring",
  "amethyst ring": "amethyst_ring",
  "heavy belt": "heavy_belt",
  "gemini bow": "gemini_bow",
  "opal wand": "opal_wand",
  "reaver greatsword": "reaver_greatsword",
};

const ENGLISH_MOD_KEYWORDS: Array<{
  pattern: RegExp;
  keywordsCn: string[];
}> = [
  { pattern: /maximum energy shield/i, keywordsCn: ["最大能量护盾"] },
  { pattern: /increased energy shield/i, keywordsCn: ["能量护盾提高"] },
  { pattern: /maximum life/i, keywordsCn: ["最大生命"] },
  { pattern: /maximum mana/i, keywordsCn: ["最大魔力"] },
  { pattern: /fire resistance/i, keywordsCn: ["火焰抗性"] },
  { pattern: /cold resistance/i, keywordsCn: ["冰霜抗性"] },
  { pattern: /lightning resistance/i, keywordsCn: ["闪电抗性"] },
  { pattern: /chaos resistance/i, keywordsCn: ["混沌抗性"] },
  { pattern: /all elemental resistances/i, keywordsCn: ["所有元素抗性"] },
  { pattern: /movement speed/i, keywordsCn: ["移动速度"] },
  { pattern: /increased physical damage/i, keywordsCn: ["物理伤害提高"] },
  { pattern: /adds .* physical damage/i, keywordsCn: ["附加", "物理伤害"] },
  { pattern: /increased attack speed/i, keywordsCn: ["攻击速度"] },
  { pattern: /increased cast speed/i, keywordsCn: ["施法速度"] },
  { pattern: /increased spell damage/i, keywordsCn: ["法术伤害提高"] },
  { pattern: /level of all spell skills/i, keywordsCn: ["所有法术技能等级"] },
  { pattern: /level of all projectile skills/i, keywordsCn: ["投射物技能等级"] },
  { pattern: /critical hit chance/i, keywordsCn: ["暴击率"] },
  { pattern: /rarity of items found/i, keywordsCn: ["物品稀有度"] },
  { pattern: /all attributes/i, keywordsCn: ["全属性"] },
  { pattern: /spirit/i, keywordsCn: ["精魂"] },
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildLabelRegex(labelCn: string): RegExp {
  const normalized = normalizeText(labelCn);
  const parts = normalized.split("{value}");
  const pattern = parts
    .map((part) => escapeRegex(part).replace(/\s+/g, "\\s*"))
    .join("([+-]?\\d+(?:\\.\\d+)?)");
  return new RegExp(`^${pattern}$`, "i");
}

function extractNumbers(line: string): number[] {
  const matches = line.match(/-?\d+(?:\.\d+)?/g);
  if (!matches) return [];
  return matches.map((m) => Number(m)).filter((n) => Number.isFinite(n));
}

function pickClosestTier(tiers: ModTierDef[], value: number): ModTierDef {
  for (const tier of tiers) {
    if (value >= tier.min && value <= tier.max) {
      return tier;
    }
  }
  let best = tiers[0]!;
  let bestDist = Infinity;
  for (const tier of tiers) {
    const mid = (tier.min + tier.max) / 2;
    const dist = Math.abs(value - mid);
    if (dist < bestDist) {
      bestDist = dist;
      best = tier;
    }
  }
  return best;
}

function findMatchingGroup(
  cleanLine: string,
  preferredSide: AffixSide | null,
  preferredSource: ModSource | null,
  base: BaseItemDef,
  db: GameDatabase,
): { group: ModGroupDef; value: number; tier: ModTierDef } | null {
  const allGroups: ModGroupDef[] =
    preferredSource === "desecrated"
      ? [...db.abyssalModGroups, ...db.modGroups]
      : [...db.modGroups, ...db.abyssalModGroups];

  const compatibleGroups = allGroups.filter((g) => {
    if (preferredSide && g.side !== preferredSide) return false;
    if (g.requiredBaseTags && g.requiredBaseTags.length > 0) {
      const ok = g.requiredBaseTags.every((t) => base.tags.includes(t));
      if (!ok) return false;
    }
    if (g.excludedBaseTags && g.excludedBaseTags.length > 0) {
      const bad = g.excludedBaseTags.some((t) => base.tags.includes(t));
      if (bad) return false;
    }
    return true;
  });

  const normalizedLine = normalizeText(cleanLine)
    .replace(/\((?:fractured|desecrated|crafted|implicit|rune|破裂|分裂|渎灵|深渊|工艺|隐式|符文)\)/gi, "")
    .replace(/\[[^\]]*\]/g, "")
    .trim();

  // 1) 精确模板匹配（中文模板与 {value}）
  for (const group of compatibleGroups) {
    for (const tier of group.tiers) {
      const rx = buildLabelRegex(tier.labelCn);
      const match = normalizedLine.match(rx);
      if (match) {
        const val = match[1] !== undefined ? Math.abs(Number(match[1])) : (extractNumbers(normalizedLine)[0] ?? tier.min);
        const picked = pickClosestTier(group.tiers, val);
        return { group, value: val, tier: picked };
      }
    }
  }

  // 2) 英文关键词或中文组名模糊匹配
  const nums = extractNumbers(normalizedLine);
  const val = nums.length > 0 ? Math.abs(nums[0]!) : null;
  for (const rule of ENGLISH_MOD_KEYWORDS) {
    if (rule.pattern.test(normalizedLine)) {
      const found = compatibleGroups.find((g) =>
        rule.keywordsCn.every((kw) => normalizeText(g.nameCn).includes(kw) || g.tiers.some((t) => normalizeText(t.labelCn).includes(kw))),
      );
      if (found) {
        const picked = val !== null ? pickClosestTier(found.tiers, val) : found.tiers[0]!;
        return { group: found, value: val ?? picked.min, tier: picked };
      }
    }
  }

  // 3) 若中文只差少许用词差异，按最长核心词匹配组名
  for (const group of compatibleGroups) {
    const gName = normalizeText(group.nameCn);
    if (gName.length >= 2 && normalizedLine.includes(gName)) {
      const picked = val !== null ? pickClosestTier(group.tiers, val) : group.tiers[0]!;
      return { group, value: val ?? picked.min, tier: picked };
    }
  }

  return null;
}

interface PendingModHeader {
  side: AffixSide;
  rawTier: number | null;
  source: ModSource;
}

function parseModifierHeader(line: string): PendingModHeader | null {
  const norm = normalizeText(line);
  if (!norm.startsWith("{") || !norm.endsWith("}")) {
    return null;
  }
  const lower = norm.toLowerCase();
  if (lower.includes("implicit") || lower.includes("隐式")) {
    return null;
  }
  let side: AffixSide | null = null;
  if (lower.includes("prefix") || norm.includes("前缀")) {
    side = "prefix";
  } else if (lower.includes("suffix") || norm.includes("后缀")) {
    side = "suffix";
  }
  if (!side) return null;

  let source: ModSource = "natural";
  if (lower.includes("fractured") || norm.includes("破裂") || norm.includes("分裂")) {
    source = "fractured";
  } else if (lower.includes("desecrated") || norm.includes("渎灵") || norm.includes("深渊")) {
    source = "desecrated";
  } else if (lower.includes("crafted") || norm.includes("工艺")) {
    source = "crafted";
  } else if (lower.includes("essence") || norm.includes("精髓") || norm.includes("精华")) {
    source = "essence";
  }

  const tierMatch = norm.match(/(?:tier|阶层|阶级|阶)\s*:\s*(\d+)/i);
  const rawTier = tierMatch ? Number(tierMatch[1]) : null;
  return { side, rawTier, source };
}

function resolveBase(
  headerLines: string[],
  itemClass: string | null,
  db: GameDatabase,
): { base: BaseItemDef; baseName: string | null; warnings: string[] } {
  const warnings: string[] = [];
  const allBases = Object.values(db === SAMPLE_DATABASE ? SAMPLE_BASES : db.bases);

  for (const rawLine of headerLines) {
    const norm = normalizeText(rawLine);
    for (const base of allBases) {
      if (norm === normalizeText(base.nameCn) || norm.includes(normalizeText(base.nameCn))) {
        return { base, baseName: rawLine.trim(), warnings };
      }
    }
    const aliasId = ENGLISH_BASE_ALIASES[norm.toLowerCase()];
    if (aliasId && db.bases[aliasId]) {
      return { base: db.bases[aliasId]!, baseName: rawLine.trim(), warnings };
    }
  }

  if (itemClass) {
    const normClass = normalizeText(itemClass);
    for (const [rx, slot] of ITEM_CLASS_TO_SLOT) {
      if (rx.test(normClass)) {
        const fallback = allBases.find((b) => b.slot === slot);
        if (fallback) {
          warnings.push(`未精确匹配底材名，已按物品类别「${itemClass}」回退为「${fallback.nameCn}」。`);
          return { base: fallback, baseName: headerLines[headerLines.length - 1] ?? null, warnings };
        }
      }
    }
  }

  const defaultBase = db.bases.vaaled_circlet ?? allBases[0]!;
  warnings.push(`未识别具体底材，已默认回退为「${defaultBase.nameCn}」。`);
  return { base: defaultBase, baseName: headerLines[headerLines.length - 1] ?? null, warnings };
}

export function parseItemText(
  rawText: string,
  db: GameDatabase = SAMPLE_DATABASE,
): ParseItemResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: false,
      confidence: "partial",
      isAdvancedCopy: false,
      item: null,
      matchedMods: [],
      unmatchedLines: [],
      warnings: [],
      detectedMeta: {
        rarity: null,
        baseName: null,
        itemClass: null,
        ilvl: null,
        quality: 0,
        catalystType: null,
        sockets: 0,
        corrupted: false,
      },
      error: "剪贴板文本为空，请先在游戏中对装备按 Ctrl+Alt+C 或 Ctrl+C 复制后粘贴。",
    };
  }

  const rawLines = trimmed.split(/\r?\n/).map((l) => l.trim());
  const sections: string[][] = [];
  let currentSection: string[] = [];
  for (const line of rawLines) {
    if (line === "--------" || line === "---") {
      if (currentSection.length > 0) {
        sections.push(currentSection);
        currentSection = [];
      }
    } else if (line.length > 0) {
      currentSection.push(line);
    }
  }
  if (currentSection.length > 0) {
    sections.push(currentSection);
  }

  if (sections.length === 0) {
    return {
      ok: false,
      confidence: "partial",
      isAdvancedCopy: false,
      item: null,
      matchedMods: [],
      unmatchedLines: [],
      warnings: [],
      detectedMeta: {
        rarity: null,
        baseName: null,
        itemClass: null,
        ilvl: null,
        quality: 0,
        catalystType: null,
        sockets: 0,
        corrupted: false,
      },
      error: "未检测到有效的 POE2 物品文本格式。",
    };
  }

  let rarity: ItemRarity | null = null;
  let itemClass: string | null = null;
  let ilvl: number | null = null;
  let quality = 0;
  let catalystType: string | null = null;
  let sockets = 0;
  let corrupted = false;
  let isAdvancedCopy = false;
  const socketedRunes: string[] = [];
  const warnings: string[] = [];

  const headerLines = sections[0] ?? [];
  for (const line of rawLines) {
    const norm = normalizeText(line);
    const classMatch = norm.match(/^(?:物品类别|item class)\s*:\s*(.+)$/i);
    if (classMatch) {
      itemClass = classMatch[1]!.trim();
    }
    const rarityMatch = norm.match(/^(?:稀\s*有\s*度|rarity)\s*:\s*(.+)$/i);
    if (rarityMatch) {
      const val = rarityMatch[1]!.trim().toLowerCase();
      if (val.includes("稀有") || val === "rare") rarity = "rare";
      else if (val.includes("魔法") || val === "magic") rarity = "magic";
      else if (val.includes("普通") || val === "normal") rarity = "normal";
    }
    const ilvlMatch = norm.match(/^(?:物品等级|item level)\s*:\s*(\d+)/i);
    if (ilvlMatch) {
      ilvl = Number(ilvlMatch[1]);
    }
    const qualMatch = norm.match(/^(?:品质|quality)(?:\s*\(([^)]+)\))?\s*:\s*\+?(\d+)%/i);
    if (qualMatch) {
      quality = Number(qualMatch[2]);
      if (qualMatch[1]) {
        catalystType = qualMatch[1].trim();
      }
    }
    const sockMatch = norm.match(/^(?:插槽|sockets)\s*:\s*(.+)$/i);
    if (sockMatch) {
      const sCount = (sockMatch[1]!.match(/[SRGBW]/gi) ?? []).length;
      if (sCount > 0) sockets = sCount;
    }
    if (/^(?:已腐化|corrupted)$/i.test(norm)) {
      corrupted = true;
    }
  }

  if (!rarity && !itemClass && ilvl === null) {
    return {
      ok: false,
      confidence: "partial",
      isAdvancedCopy: false,
      item: null,
      matchedMods: [],
      unmatchedLines: [],
      warnings: [],
      detectedMeta: {
        rarity: null,
        baseName: null,
        itemClass: null,
        ilvl: null,
        quality: 0,
        catalystType: null,
        sockets: 0,
        corrupted: false,
      },
      error: "未能识别物品稀有度、类别或物品等级，请确认复制的是 POE2 装备文本。",
    };
  }

  const baseInfo = resolveBase(headerLines, itemClass, db);
  warnings.push(...baseInfo.warnings);
  const resolvedRarity: ItemRarity = rarity ?? "rare";
  const resolvedIlvl = ilvl ?? baseInfo.base.defaultIlvl;
  if (ilvl === null) {
    warnings.push(`未检测到物品等级，已按底材默认 ilvl ${resolvedIlvl} 处理。`);
  }

  const matchedMods: ParsedModReport[] = [];
  const unmatchedLines: string[] = [];
  let pendingHeader: PendingModHeader | null = null;
  let serial = 1;

  const explicitSections = sections.slice(1);
  for (const sec of explicitSections) {
    for (const rawLine of sec) {
      const norm = normalizeText(rawLine);
      if (
        /^(?:物品等级|item level|品质|quality|插槽|sockets|需求|requirements|等级|level|力量|strength|敏捷|dexterity|智慧|intelligence|能量护盾|energy shield|护甲|armour|闪避|evasion|物理伤害|physical damage|攻击暴击率|critical hit chance|每秒攻击次数|attacks per second)(?:\s*\([^)]*\))?\s*:/i.test(
          norm,
        ) ||
        /^(?:需求|requirements|已腐化|corrupted|未鉴定|unidentified)$/i.test(norm)
      ) {
        continue;
      }

      if (norm.startsWith("{") && norm.endsWith("}")) {
        const hdr = parseModifierHeader(rawLine);
        if (hdr) {
          isAdvancedCopy = true;
          pendingHeader = hdr;
        } else {
          pendingHeader = null;
        }
        continue;
      }

      if (/\((?:implicit|隐式)\)/i.test(norm)) {
        pendingHeader = null;
        continue;
      }

      if (/\((?:rune|符文)\)/i.test(norm)) {
        if (db.runes) {
          const matchedRune = Object.values(db.runes).find((r) =>
            norm.includes(normalizeText(r.nameCn)),
          );
          if (matchedRune) {
            socketedRunes.push(matchedRune.id);
          }
        }
        pendingHeader = null;
        continue;
      }

      let inlineSource: ModSource | null = pendingHeader?.source ?? null;
      if (!inlineSource) {
        if (/\((?:fractured|破裂|分裂)\)/i.test(norm)) inlineSource = "fractured";
        else if (/\((?:desecrated|渎灵|深渊)\)/i.test(norm)) inlineSource = "desecrated";
        else if (/\((?:crafted|工艺)\)/i.test(norm)) inlineSource = "crafted";
      }

      const found = findMatchingGroup(
        rawLine,
        pendingHeader?.side ?? null,
        inlineSource,
        baseInfo.base,
        db,
      );

      if (found) {
        const source: ModSource =
          inlineSource ?? (found.group.source === "desecrated" ? "desecrated" : "natural");
        const modelTier = found.tier.tier;
        const rawTier = pendingHeader?.rawTier ?? null;
        const tierMismatchNote =
          rawTier !== null && rawTier !== modelTier
            ? `原文 T${rawTier} · 模型按实测数值(${found.value})归入 T${modelTier}（已保留实测数值）`
            : undefined;

        const applied: AppliedMod = {
          id: `parsed-${serial++}`,
          modGroupId: found.group.id,
          modGroup: found.group.modGroup,
          tierId: found.tier.id,
          tier: modelTier,
          side: found.group.side,
          source,
          originalSource: source === "fractured" ? "natural" : undefined,
          requiredLevel: found.tier.requiredLevel,
          weight: found.tier.weight,
          min: found.tier.min,
          max: found.tier.max,
          value: found.value,
          labelCn: found.tier.labelCn,
        };

        matchedMods.push({
          rawLine,
          side: applied.side,
          source,
          rawTier,
          modelTier,
          tierMismatchNote,
          matchedMod: applied,
        });
      } else {
        unmatchedLines.push(rawLine);
      }

      pendingHeader = null;
    }
  }

  if (!isAdvancedCopy) {
    warnings.push("检测到普通 Ctrl+C 文本（缺少高级复制词缀块头），部分来源与原文 T 阶信息可能缺失，建议游戏内按 Ctrl+Alt+C 复制。");
  }
  if (unmatchedLines.length > 0) {
    warnings.push(`有 ${unmatchedLines.length} 条词缀未在当前 1.0.1 原型词缀池中匹配，已跳过并保留原文列表。`);
  }

  const item = createInitialItem(
    baseInfo.base.id,
    {
      ilvl: resolvedIlvl,
      rarity: resolvedRarity,
      sockets: Math.min(baseInfo.base.exceptionalMaxSockets, sockets),
      exceptional: sockets > baseInfo.base.maxSockets,
      quality,
    },
    db,
  );
  item.mods = matchedMods.map((m) => m.matchedMod);
  item.catalystType = catalystType;
  item.corrupted = corrupted;
  item.socketedRunes = socketedRunes;
  item.modSerial = serial;
  item.history = [`从游戏剪贴板导入：${baseInfo.base.nameCn}（匹配 ${matchedMods.length} 条词缀）`];

  // 确认可用池校验（防止明显无效状态静默通过）
  buildAvailablePool(item, db);

  const confidence: "full" | "partial" =
    isAdvancedCopy && unmatchedLines.length === 0 ? "full" : "partial";

  return {
    ok: true,
    confidence,
    isAdvancedCopy,
    item,
    matchedMods,
    unmatchedLines,
    warnings,
    detectedMeta: {
      rarity: resolvedRarity,
      baseName: baseInfo.baseName,
      itemClass,
      ilvl: resolvedIlvl,
      quality,
      catalystType,
      sockets,
      corrupted,
    },
  };
}
