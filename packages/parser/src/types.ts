import type { AffixSide, AppliedMod, ItemRarity, ItemState, ModSource } from "@poe2/engine";

export interface ParsedModReport {
  rawLine: string;
  side: AffixSide;
  source: ModSource;
  /** 来自 Ctrl+Alt+C 块头的原文显示阶数；普通 Ctrl+C 为 null。 */
  rawTier: number | null;
  /** 按实测数值在当前模型中归入的阶数。 */
  modelTier: number;
  /** 若原文阶数与模型数值阶数不一致，记录保留实测数值的说明。 */
  tierMismatchNote?: string;
  matchedMod: AppliedMod;
}

export interface DetectedItemMeta {
  rarity: ItemRarity | null;
  baseName: string | null;
  itemClass: string | null;
  ilvl: number | null;
  quality: number;
  catalystType: string | null;
  sockets: number;
  corrupted: boolean;
}

export interface ParseItemResult {
  ok: boolean;
  confidence: "full" | "partial";
  isAdvancedCopy: boolean;
  item: ItemState | null;
  matchedMods: ParsedModReport[];
  unmatchedLines: string[];
  warnings: string[];
  detectedMeta: DetectedItemMeta;
  error?: string;
}

export interface SampleClipboardItem {
  id: string;
  titleCn: string;
  descriptionCn: string;
  text: string;
}
