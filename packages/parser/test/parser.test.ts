import { describe, expect, it } from "vitest";
import { SAMPLE_DATABASE } from "@poe2/engine";
import { SAMPLE_CLIPBOARD_ITEMS, parseItemText } from "../src/index.js";

describe("@poe2/parser 物品文本解析器", () => {
  it("支持国服简体 Ctrl+Alt+C 高级复制（含破裂词、深渊词、孔数与品质）", () => {
    const sample = SAMPLE_CLIPBOARD_ITEMS[0]!;
    const res = parseItemText(sample.text, SAMPLE_DATABASE);
    expect(res.ok).toBe(true);
    expect(res.isAdvancedCopy).toBe(true);
    expect(res.confidence).toBe("full");
    expect(res.item?.baseId).toBe("vaaled_circlet");
    expect(res.item?.ilvl).toBe(82);
    expect(res.item?.quality).toBe(20);
    expect(res.item?.sockets).toBe(2);
    expect(res.matchedMods.length).toBe(4);
    expect(res.matchedMods[0]?.matchedMod.source).toBe("fractured");
    expect(res.matchedMods[3]?.matchedMod.source).toBe("desecrated");
  });

  it("普通 Ctrl+C 文本降级为 partial 并提示建议使用 Ctrl+Alt+C", () => {
    const plain = `物品类别: 弓
稀 有 度: 稀有
测试弓
双弦弓
--------
物品等级: 82
--------
物理伤害提高 115%
火焰抗性 +22%`;
    const res = parseItemText(plain, SAMPLE_DATABASE);
    expect(res.ok).toBe(true);
    expect(res.isAdvancedCopy).toBe(false);
    expect(res.confidence).toBe("partial");
    expect(res.matchedMods.length).toBe(2);
    expect(res.warnings.some((w) => w.includes("Ctrl+Alt+C"))).toBe(true);
  });

  it("支持英文 Ctrl+Alt+C 高级复制文本", () => {
    const eng = `Item Class: Helmets
Rarity: Rare
Doom Crown
Vaaled Circlet
--------
Quality: +20%
Sockets: S S
--------
Item Level: 82
--------
{ Prefix Modifier "Resplendent" (Tier: 2) }
+64 to Maximum Energy Shield
{ Suffix Modifier "of the Phoenix" (Tier: 2) }
+36% to Fire Resistance`;
    const res = parseItemText(eng, SAMPLE_DATABASE);
    expect(res.ok).toBe(true);
    expect(res.isAdvancedCopy).toBe(true);
    expect(res.item?.baseId).toBe("vaaled_circlet");
    expect(res.matchedMods.length).toBe(2);
  });

  it("双阶数差异时保留实测数值并生成 tierMismatchNote", () => {
    const mismatch = `物品类别: 头盔
稀 有 度: 稀有
测试头
瓦尔头冠
--------
物品等级: 82
--------
{ 前缀词缀 "微光之" (阶层: 1) }
最大能量护盾 +24`;
    const res = parseItemText(mismatch, SAMPLE_DATABASE);
    expect(res.ok).toBe(true);
    expect(res.matchedMods.length).toBe(1);
    const mod = res.matchedMods[0]!;
    expect(mod.rawTier).toBe(1);
    expect(mod.modelTier).toBeGreaterThan(1);
    expect(mod.matchedMod.value).toBe(24);
    expect(mod.tierMismatchNote).toContain("保留实测数值");
  });

  it("能识别已腐化状态", () => {
    const corrupted = `物品类别: 项链
稀 有 度: 稀有
宿命之链
碧蓝项链
--------
物品等级: 82
--------
所有法术技能等级 +2
--------
已腐化`;
    const res = parseItemText(corrupted, SAMPLE_DATABASE);
    expect(res.ok).toBe(true);
    expect(res.item?.baseId).toBe("azure_amulet");
    expect(res.item?.corrupted).toBe(true);
  });

  it("未识别词缀归入 unmatchedLines 且降级为 partial", () => {
    const unknown = `物品类别: 头盔
稀 有 度: 稀有
测试头
瓦尔头冠
--------
物品等级: 82
--------
最大能量护盾 +60
未知的测试词缀 +999%`;
    const res = parseItemText(unknown, SAMPLE_DATABASE);
    expect(res.ok).toBe(true);
    expect(res.confidence).toBe("partial");
    expect(res.unmatchedLines).toEqual(["未知的测试词缀 +999%"]);
  });

  it("空文本或无效文本返回 ok=false 与错误提示", () => {
    expect(parseItemText("   ").ok).toBe(false);
    expect(parseItemText("随便一段不是装备的文字").ok).toBe(false);
  });

  it("SAMPLE_CLIPBOARD_ITEMS 全部样本均可无警告完整解析", () => {
    for (const sample of SAMPLE_CLIPBOARD_ITEMS) {
      const res = parseItemText(sample.text, SAMPLE_DATABASE);
      expect(res.ok).toBe(true);
      expect(res.confidence).toBe("full");
      expect(res.unmatchedLines).toEqual([]);
    }
  });
});
