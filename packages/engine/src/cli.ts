import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import {
  ACTION_NAMES_CN,
  applyAction,
  cloneItem,
  CraftingError,
  createItem,
  mulberry32,
  previewLockedAction,
  type RngLike,
} from "./simulator.js";
import {
  evaluateStepOdds,
  itemMeetsTarget,
} from "./probability.js";
import {
  formatAppliedMod,
  previewWhittlingTargets,
} from "./pool.js";
import {
  SAMPLE_DATABASE,
  SAMPLE_PRICE_TABLE,
} from "./data/sample-1.0.1.js";
import type {
  ActionOutcome,
  ActiveOmens,
  AffixSide,
  AppliedMod,
  CraftingAction,
  CraftingActionType,
  GameDatabase,
  ItemRarity,
  ItemState,
  ModSource,
  OmenId,
  TargetSpec,
} from "./types.js";

const db: GameDatabase = SAMPLE_DATABASE;
const prices = SAMPLE_PRICE_TABLE;
const ORANGE = "\u001b[38;2;255;140;0m";
const RESET = "\u001b[0m";

function fixedMod(
  groupId: string,
  tierNumber: number,
  source: ModSource = "natural",
  value?: number,
  serial = 1,
): AppliedMod {
  const group = db.modGroups.find((entry) => entry.id === groupId);
  if (!group) {
    throw new Error(`场景构造失败：未知词组 ${groupId}`);
  }
  const tier = group.tiers.find((entry) => entry.tier === tierNumber);
  if (!tier) {
    throw new Error(`场景构造失败：${groupId} 不存在 T${tierNumber}`);
  }
  return {
    id: `seed-${serial}`,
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
    value: value ?? Math.round((tier.min + tier.max) / 2),
    labelCn: tier.labelCn,
    revealed: true,
  };
}

function rarityCn(rarity: ItemRarity): string {
  return rarity === "normal" ? "普通" : rarity === "magic" ? "魔法" : "稀有";
}

function activeOmenNames(omens: ActiveOmens): string[] {
  return (Object.entries(omens) as Array<[OmenId, boolean | undefined]>)
    .filter(([, enabled]) => Boolean(enabled))
    .map(([id]) => db.omenDefs[id].nameCn);
}

function renderItemPanel(
  item: ItemState,
  omens: ActiveOmens,
  useAnsi: boolean,
): string {
  const base = db.bases[item.baseId];
  const lines: string[] = [];
  lines.push(
    `【装备面板】${base?.nameCn ?? item.baseId} | ${rarityCn(item.rarity)} | ilvl ${item.ilvl} | 品质 ${item.quality} | 腐化：${item.corrupted ? "是" : "否"}`,
  );
  lines.push(
    `累计花费：${Number(item.totalCostDivine.toFixed(4))} 神圣石（价格源：${prices.source}，${prices.timestamp}，${prices.verificationStatus}）`,
  );
  lines.push(`已启用预兆：${activeOmenNames(omens).join("、") || "无"}`);

  if (item.corrupted) {
    lines.push("状态：已腐化锁定，后续一切修改都会被拒绝。");
  }
  if (item.hinekoraLock) {
    lines.push(`发辫预示：已锁定下一手（确定性种子 ${item.hinekoraLock.seed}）`);
  }
  if (item.pendingDesecration) {
    lines.push(
      `深渊待揭示：${item.pendingDesecration.side === "prefix" ? "前缀" : "后缀"}侧（使用 reveal_desecrate 三选一）`,
    );
  }

  lines.push("词缀列表：");
  if (item.mods.length === 0) {
    lines.push("  （无词缀）");
  } else {
    const targets = new Set(previewWhittlingTargets(item, omens).map((mod) => mod.id));
    for (const mod of item.mods) {
      const raw = `- ${formatAppliedMod(mod)}${mod.source === "fractured" ? " [已破裂保护]" : ""}`;
      if (targets.has(mod.id)) {
        const highlighted = `${useAnsi ? ORANGE : "【橙色高亮】"}${raw}${useAnsi ? RESET : ""}`;
        lines.push(highlighted);
      } else {
        lines.push(raw);
      }
    }
  }

  if (omens.whittling) {
    const targets = previewWhittlingTargets(item, omens);
    lines.push(
      `削减预兆橙色高亮预览：${
        targets.length > 0
          ? targets.map((mod) => formatAppliedMod(mod)).join("；")
          : "当前没有可被削减锁定的非破裂词缀"
      }`,
    );
  }

  return lines.join("\n");
}

function printOutcome(title: string, outcome: ActionOutcome, useAnsi = false): void {
  console.log(`\n▶ ${title}`);
  for (const line of outcome.logs) {
    console.log(`  ${line}`);
  }
  console.log(renderItemPanel(outcome.item, outcome.remainingOmens, useAnsi));
}

function parseRarity(value: string | undefined): ItemRarity {
  if (value === "normal" || value === "magic" || value === "rare") {
    return value;
  }
  throw new CraftingError("稀有度只能是 normal / magic / rare");
}

function assertActionType(value: string | undefined): CraftingActionType {
  if (!value || !(value in ACTION_NAMES_CN)) {
    throw new CraftingError(`未知动作：${value ?? "(空)"}`);
  }
  return value as CraftingActionType;
}

function buildAction(actionType: CraftingActionType, args: string[]): CraftingAction {
  const action: CraftingAction = { type: actionType };
  const positional = args.filter((arg) => !arg.startsWith("--"));
  if (actionType.startsWith("essence_")) {
    action.essenceId = positional[0];
  } else if (actionType === "desecrate") {
    if (positional[0] === "prefix" || positional[0] === "suffix") {
      action.side = positional[0];
    }
  } else if (actionType === "reveal_desecrate") {
    if (positional[0] !== undefined) {
      const parsed = Number(positional[0]);
      if (!Number.isInteger(parsed)) {
        throw new CraftingError("reveal_desecrate 的候选下标必须是整数 0/1/2");
      }
      action.selectionIndex = parsed;
    }
    if (args.includes("--reroll")) {
      action.reroll = true;
    }
  }
  return action;
}

function parseTarget(args: string[]): { target: TargetSpec; essenceId?: string } {
  const [kind, modGroupId, numeric, essenceId] = args;
  if (!kind || !modGroupId) {
    throw new CraftingError("用法：odds <动作> <has_mod|min_tier|min_value> <modGroupId> [阶数/数值] [essenceId]");
  }
  if (kind === "has_mod") {
    return { target: { type: "has_mod", modGroupId }, essenceId: numeric };
  }
  if (kind === "min_tier" || kind === "min_value") {
    if (numeric === undefined) {
      throw new CraftingError(`${kind} 目标必须提供数字参数`);
    }
    const value = Number(numeric);
    if (!Number.isFinite(value)) {
      throw new CraftingError("目标数值必须是有限数字");
    }
    if (kind === "min_tier") {
      return {
        target: { type: "min_tier", modGroupId, minTier: Math.trunc(value) },
        essenceId,
      };
    }
    return {
      target: { type: "min_value", modGroupId, minValue: value },
      essenceId,
    };
  }
  throw new CraftingError(`未知目标类型：${kind}`);
}

function printHelp(): void {
  console.log(`
可用命令：
  base <gemini_bow|opal_wand|azure_amulet> [normal|magic|rare]  选择基底并重置当前装备
  panel                                                         查看装备面板与橙色削减预览
  omen <预兆ID>                                                 开关一条预兆
  omens                                                         查看可选预兆 ID 与当前状态
  apply <动作> [参数]                                           执行通货/精髓/渎灵/发辫等动作
  odds <动作> <目标类型> <modGroupId> [阶数/数值] [essenceId]   计算下一步精确命中率与期望花费
  preview <动作> [参数]                                         在发辫预示锁定时预览下一手精确结果
  undo                                                          撤销上一步（恢复到上一步的装备与预兆）
  help                                                          显示本帮助
  quit                                                          退出

示例：
  apply alchemy
  apply exalt
  omen whittling
  omen dextral_erasure
  apply chaos
  odds perfect_exalt min_tier bow_suffix_attack_speed 2
  apply essence_perfect abrasion
  apply desecrate suffix
  apply reveal_desecrate 0
  apply annul
`);
}

function printOmens(omens: ActiveOmens): void {
  console.log("预兆列表：");
  for (const [id, def] of Object.entries(db.omenDefs) as Array<[OmenId, (typeof db.omenDefs)[OmenId]]>) {
    const state = omens[id] ? "【开】" : "【关】";
    console.log(`  ${state} ${id} — ${def.nameCn}：${def.descriptionCn}`);
  }
}

async function runInteractive(): Promise<void> {
  const rl = createInterface({ input, output });
  let item = createItem("gemini_bow", { rarity: "rare", ilvl: 82 }, db);
  let omens: ActiveOmens = {};
  const undoStack: Array<{ item: ItemState; omens: ActiveOmens }> = [];
  const rng: RngLike = mulberry32(0xC0DE);
  const useAnsi = Boolean(output.isTTY);

  console.log("POE2 1.0.1 模拟做装台（数据状态：unverified / 待核实）");
  console.log("输入 help 查看命令；初始装备为双弦弓稀有底，可直接开始模拟做装。");
  console.log(renderItemPanel(item, omens, useAnsi));

  while (true) {
    const line = (await rl.question("\n做装台> ")).trim();
    if (!line) {
      continue;
    }
    const [commandRaw, ...args] = line.split(/\s+/);
    const command = commandRaw.toLowerCase();
    try {
      if (command === "quit" || command === "exit") {
        break;
      }
      if (command === "help" || command === "?") {
        printHelp();
        continue;
      }
      if (command === "panel" || command === "show") {
        console.log(renderItemPanel(item, omens, useAnsi));
        continue;
      }
      if (command === "omens") {
        printOmens(omens);
        continue;
      }
      if (command === "base") {
        const baseId = args[0] ?? "gemini_bow";
        if (!db.bases[baseId]) {
          throw new CraftingError(`未知基底：${baseId}。可选：${Object.keys(db.bases).join("、")}`);
        }
        const rarity = args[1] ? parseRarity(args[1]) : "rare";
        undoStack.push({ item: cloneItem(item), omens: { ...omens } });
        item = createItem(baseId, { rarity, ilvl: db.bases[baseId]!.defaultIlvl }, db);
        omens = {};
        console.log(`已切换至 ${db.bases[baseId]!.nameCn}（${rarityCn(rarity)}，ilvl ${item.ilvl}）。`);
        console.log(renderItemPanel(item, omens, useAnsi));
        continue;
      }
      if (command === "omen") {
        const omenId = args[0] as OmenId | undefined;
        if (!omenId || !(omenId in db.omenDefs)) {
          throw new CraftingError(`未知预兆：${omenId ?? "(空)"}`);
        }
        omens = { ...omens, [omenId]: !omens[omenId] };
        console.log(`${db.omenDefs[omenId].nameCn} 已${omens[omenId] ? "启用" : "关闭"}。`);
        console.log(renderItemPanel(item, omens, useAnsi));
        continue;
      }
      if (command === "apply") {
        const actionType = assertActionType(args[0]);
        const action = buildAction(actionType, args.slice(1));
        const previous = { item: cloneItem(item), omens: { ...omens } };
        const outcome = applyAction(item, action, omens, rng, db, prices);
        undoStack.push(previous);
        item = outcome.item;
        omens = outcome.remainingOmens;
        printOutcome(`执行 ${ACTION_NAMES_CN[actionType]}`, outcome, useAnsi);
        continue;
      }
      if (command === "preview") {
        const actionType = assertActionType(args[0]);
        const action = buildAction(actionType, args.slice(1));
        const outcome = previewLockedAction(item, action, omens, rng, db, prices);
        printOutcome(`发辫预示预览 ${ACTION_NAMES_CN[actionType]}`, outcome, useAnsi);
        continue;
      }
      if (command === "odds") {
        const actionType = assertActionType(args[0]);
        const parsed = parseTarget(args.slice(1));
        const action = buildAction(actionType, parsed.essenceId ? [parsed.essenceId] : []);
        const report = evaluateStepOdds(item, action, omens, parsed.target, db, prices);
        console.log(`\n【精确单步概率】${ACTION_NAMES_CN[actionType]}`);
        console.log(`  命中概率：${(report.hitProbability * 100).toFixed(3)}%`);
        console.log(
          `  期望尝试：${
            Number.isFinite(report.expectedAttempts)
              ? report.expectedAttempts.toFixed(2)
              : "∞（当前不可命中）"
          } 次`,
        );
        console.log(`  单步成本：${report.stepCostDivine} 神圣石`);
        console.log(
          `  期望成本：${
            Number.isFinite(report.expectedCostDivine)
              ? `${report.expectedCostDivine.toFixed(2)} 神圣石`
              : "∞"
          }`,
        );
        console.log(`  风险等级：${report.riskLevel}`);
        console.log(
          `  权重摘要：分子 ${report.poolSummary.numeratorWeight.toFixed(3)} / 分母 ${report.poolSummary.denominatorWeight.toFixed(3)}，可选词组 ${report.poolSummary.eligibleGroups}，可选 Tier ${report.poolSummary.eligibleTiers}`,
        );
        if (report.poolSummary.excludedReasons.length > 0) {
          console.log(`  排除原因：${report.poolSummary.excludedReasons.join("；")}`);
        }
        console.log(`  公式：${report.poolSummary.formula}`);
        console.log(`  失败后果：${report.failureConsequence}`);
        console.log(`  补救建议：${report.suggestedRecovery}`);
        continue;
      }
      if (command === "undo") {
        const previous = undoStack.pop();
        if (!previous) {
          console.log("没有可撤销的步骤。");
          continue;
        }
        item = previous.item;
        omens = previous.omens;
        console.log("已撤销上一步。");
        console.log(renderItemPanel(item, omens, useAnsi));
        continue;
      }
      console.log(`未知命令：${commandRaw}。输入 help 查看可用命令。`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(`操作失败：${message}`);
    }
  }
  rl.close();
  console.log("已退出模拟做装台。");
}

function scenarioResultsMatch(
  preview: ActionOutcome,
  actual: ActionOutcome,
): boolean {
  if (preview.addedMods.length !== actual.addedMods.length) {
    return false;
  }
  return preview.addedMods.every((mod, index) => {
    const other = actual.addedMods[index];
    return (
      other !== undefined &&
      mod.modGroupId === other.modGroupId &&
      mod.tier === other.tier &&
      mod.value === other.value
    );
  });
}

function runScenarioBow(): void {
  console.log("\n================ 场景 1：物理弓结晶预兆保前吃后 + 深渊光明预兆补救 ================");
  let item = createItem(
    "gemini_bow",
    {
      rarity: "rare",
      ilvl: 82,
      mods: [
        fixedMod("bow_prefix_accuracy", 5, "natural", 24, 1),
        fixedMod("prefix_life", 4, "natural", 34, 2),
        fixedMod("suffix_fire_res", 3, "natural", 20, 3),
        fixedMod("suffix_attributes", 4, "natural", 9, 4),
      ],
    },
    db,
  );
  let omens: ActiveOmens = {};
  const rng = mulberry32(101);
  console.log(renderItemPanel(item, omens, false));

  const essenceAction: CraftingAction = {
    type: "essence_perfect",
    essenceId: "abrasion",
  };
  const essenceTarget: TargetSpec = {
    type: "min_value",
    modGroupId: "bow_prefix_physical",
    minValue: 110,
    labelCn: "物理伤害提高 ≥110%",
  };
  const essenceOdds = evaluateStepOdds(
    item,
    essenceAction,
    { dextral_crystallisation: true },
    essenceTarget,
    db,
    prices,
  );
  console.log(
    `\n先算一笔：完美磨砺精髓 + 右旋结晶预兆，保前缀删后缀并保证物理伤害。目标数值命中率 ${(essenceOdds.hitProbability * 100).toFixed(1)}%，单步 ${essenceOdds.stepCostDivine} 神圣石。`,
  );
  omens = { dextral_crystallisation: true };
  let outcome = applyAction(item, essenceAction, omens, rng, db, prices);
  item = outcome.item;
  omens = outcome.remainingOmens;
  printOutcome("完美磨砺精髓 + 右旋结晶预兆", outcome);

  omens = { dextral_necromancy: true };
  outcome = applyAction(item, { type: "desecrate" }, omens, rng, db, prices);
  item = outcome.item;
  omens = outcome.remainingOmens;
  printOutcome("深渊渎灵 + 右旋死灵预兆（后缀侧打上未揭示深渊词）", outcome);

  outcome = applyAction(item, { type: "reveal_desecrate", selectionIndex: 0 }, omens, rng, db, prices);
  item = outcome.item;
  omens = outcome.remainingOmens;
  printOutcome("灵魂之井三选一", outcome);

  omens = { omen_of_light: true };
  outcome = applyAction(item, { type: "annul" }, omens, rng, db, prices);
  item = outcome.item;
  omens = outcome.remainingOmens;
  printOutcome("光明预兆 + 剥离石移除深渊词补救", outcome);
  console.log("\n场景 1 结论：前缀由结晶预兆保护，深渊词由光明预兆定向剥离，装备恢复为干净的三前缀半成品。");
}

function runScenarioWand(): void {
  console.log("\n================ 场景 2：法杖破裂 + 削减擦除洗低级杂词 ================");
  const rng = mulberry32(7);
  let item = createItem(
    "opal_wand",
    {
      rarity: "rare",
      ilvl: 82,
      mods: [
        fixedMod("wand_prefix_spell_damage", 2, "natural", 108, 1),
        fixedMod("prefix_mana", 5, "natural", 18, 2),
        fixedMod("wand_suffix_cast_speed", 2, "natural", 17, 3),
        fixedMod("suffix_fire_res", 5, "natural", 7, 4),
      ],
    },
    db,
  );
  const fractureTarget: TargetSpec = {
    type: "has_mod",
    modGroupId: "wand_prefix_spell_damage",
    labelCn: "锁定法术伤害词缀",
  };
  const fractureOdds = evaluateStepOdds(
    item,
    { type: "fracture" },
    {},
    fractureTarget,
    db,
    prices,
  );
  console.log(renderItemPanel(item, {}, false));
  console.log(
    `\n破裂石：4 条可破裂词缀，目标法术伤害的精确锁定概率 ${(fractureOdds.hitProbability * 100).toFixed(1)}%，单步成本 ${fractureOdds.stepCostDivine} 神圣石，风险 ${fractureOdds.riskLevel}。`,
  );
  let outcome = applyAction(item, { type: "fracture" }, {}, rng, db, prices);
  item = outcome.item;
  printOutcome("破裂石（固定种子确保锁定法伤）", outcome);

  const cleaningOmens: ActiveOmens = {
    whittling: true,
    dextral_erasure: true,
  };
  const highlighted = previewWhittlingTargets(item, cleaningOmens);
  console.log(
    `\n削减预兆橙色高亮预览（叠加右旋擦除）：${
      highlighted.map((mod) => formatAppliedMod(mod)).join("；") || "无"
    }`,
  );
  const chaosTarget: TargetSpec = {
    type: "has_mod",
    modGroupId: "wand_suffix_spell_crit_chance",
    labelCn: "补回法术暴击后缀",
  };
  const chaosOdds = evaluateStepOdds(
    item,
    { type: "chaos" },
    cleaningOmens,
    chaosTarget,
    db,
    prices,
  );
  console.log(
    `混沌石 + 削减 + 右旋擦除：精确命中法术暴击后缀概率 ${(chaosOdds.hitProbability * 100).toFixed(2)}%，单步成本 ${chaosOdds.stepCostDivine} 神圣石，风险 ${chaosOdds.riskLevel}。`,
  );
  outcome = applyAction(item, { type: "chaos" }, cleaningOmens, rng, db, prices);
  printOutcome("混沌石 + 削减预兆 + 右旋擦除预兆", outcome);
  console.log("\n场景 2 结论：破裂保护法术伤害前缀；削减 + 右旋擦除只清理最低级后缀，再补回随机词缀。");
}

function findHinekoraSeed(
  item: ItemState,
  action: CraftingAction,
  omens: ActiveOmens,
  target: TargetSpec,
): number {
  for (let candidate = 1; candidate <= 5000; candidate += 1) {
    const lockSeed = Math.floor(mulberry32(candidate).next() * 0xffff_ffff) >>> 0;
    const lockedPreviewItem = cloneItem(item);
    lockedPreviewItem.hinekoraLock = { locked: true, seed: lockSeed };
    const preview = previewLockedAction(
      lockedPreviewItem,
      action,
      omens,
      mulberry32(1),
      db,
      prices,
    );
    if (itemMeetsTarget(preview.item, target)) {
      return candidate;
    }
  }
  return 1;
}

function runScenarioAmulet(): void {
  console.log("\n================ 场景 3：项链发辫预示 + 高阶崇高 ================");
  let item = createItem(
    "azure_amulet",
    {
      rarity: "rare",
      ilvl: 82,
      mods: [
        fixedMod("amulet_prefix_spell_damage", 3, "natural", 52, 1),
        fixedMod("suffix_fire_res", 3, "natural", 20, 2),
        fixedMod("suffix_attributes", 3, "natural", 15, 3),
      ],
    },
    db,
  );
  let omens: ActiveOmens = {
    sinistral_exaltation: true,
    greater_exaltation: true,
  };
  const action: CraftingAction = { type: "greater_exalt" };
  const target: TargetSpec = {
    type: "has_mod",
    modGroupId: "amulet_prefix_spirit",
    labelCn: "精魂前缀",
  };
  const odds = evaluateStepOdds(item, action, omens, target, db, prices);
  console.log(renderItemPanel(item, omens, false));
  console.log(
    `\n高级崇高石（最低词缀等级 35）+ 左旋崇高 + 强效崇高：一次添加 2 条前缀，至少命中 1 条精魂的精确概率 ${(odds.hitProbability * 100).toFixed(2)}%，期望成本 ${odds.expectedCostDivine.toFixed(2)} 神圣石。`,
  );

  const candidateSeed = findHinekoraSeed(item, action, omens, target);
  let outcome = applyAction(
    item,
    { type: "hinekora_lock" },
    omens,
    mulberry32(candidateSeed),
    db,
    prices,
  );
  item = outcome.item;
  omens = outcome.remainingOmens;
  printOutcome("发辫预示：记录下一手确定性种子", outcome);

  const preview = previewLockedAction(item, action, omens, mulberry32(999), db, prices);
  printOutcome("发辫预示预览（不提交）", preview);
  outcome = applyAction(item, action, omens, mulberry32(999), db, prices);
  const matched = scenarioResultsMatch(preview, outcome);
  printOutcome("按发辫预示提交高级崇高石", outcome);
  console.log(`\n发辫预览与实际结果完全一致：${matched ? "是" : "否"}。`);
  console.log("场景 3 结论：先看下一手精确结果再决定是否提交，避免高级通货与预兆打水漂。");
}

function runScenarioAll(): void {
  console.log("POE2 1.0.1 模拟做装回放");
  console.log(
    `数据版本：${db.meta.gameVersion} | 核实状态：${db.meta.verificationStatus} | 说明：${db.meta.note}`,
  );
  console.log(`价格表：${prices.source} | ${prices.timestamp} | 基准：神圣石`);
  runScenarioBow();
  runScenarioWand();
  runScenarioAmulet();
  console.log("\n================ 回放完成：3/3 个实战场景已依次演示 ================");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const scenarioIndex = args.indexOf("--scenario");
  if (scenarioIndex >= 0) {
    const scenario = args[scenarioIndex + 1] ?? "all";
    if (scenario === "all") {
      runScenarioAll();
    } else if (scenario === "1" || scenario === "bow") {
      runScenarioBow();
    } else if (scenario === "2" || scenario === "wand") {
      runScenarioWand();
    } else if (scenario === "3" || scenario === "amulet") {
      runScenarioAmulet();
    } else {
      throw new CraftingError(`未知场景：${scenario}。可选 all / 1 / 2 / 3`);
    }
    return;
  }
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return;
  }
  await runInteractive();
}

main().catch((error) => {
  console.error(`运行失败：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
