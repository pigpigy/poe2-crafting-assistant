import { useMemo, useState } from "react";
import {
  CRAFTING_PRESET_GOALS,
  RUNE_DEFS,
  SAMPLE_BASES,
  SAMPLE_DATABASE,
  SPIRIT_CLOAK_PRESET_GOAL,
  buildAvailablePool,
  buildCraftingPlan,
  createInitialItem,
  getSideLimits,
  runMonteCarloBudget,
  simulateGoalRun,
  type AffixSide,
  type AppliedMod,
  type CraftingGoalSpec,
  type EquipmentSlot,
  type GoalModRequirement,
  type ItemRarity,
  type ItemState,
  type ModGroupDef,
  type ModSource,
  type MonteCarloBudgetReport,
  type PriceTable,
  type SimulationRunReport,
} from "@poe2/engine";
import {
  MOD_SOURCE_LABELS,
  SLOT_GROUPS,
  SLOT_OPTIONS,
  formatCurrencyAmount,
  formatModText,
  formatProbability,
  getBasesForSlot,
  type CurrencyDisplayMode,
  type CurrencyRates,
} from "../helpers";
import { ModPickerModal } from "./ModPickerModal";

export type WizardStep = 1 | 2 | 3 | 4;

interface WizardWorkbenchProps {
  activePrices: PriceTable;
  currencyMode: CurrencyDisplayMode;
  rates: CurrencyRates;
  onOpenImport: () => void;
  onOpenPrices: () => void;
  onEnterManualSandbox: (item: ItemState, slot: EquipmentSlot) => void;
  manualSandboxNode: React.ReactNode;
}

function buildRequirementFromGroup(
  group: ModGroupDef,
  minTier: number,
  preferredSource: ModSource,
): GoalModRequirement {
  return {
    modGroupId: group.id,
    modGroupNameCn: group.nameCn,
    side: group.side,
    minTier,
    preferredSource,
  };
}

export function WizardWorkbench({
  activePrices,
  currencyMode,
  rates,
  onOpenImport,
  onOpenPrices,
  onEnterManualSandbox,
  manualSandboxNode,
}: WizardWorkbenchProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [goal, setGoal] = useState<CraftingGoalSpec>(SPIRIT_CLOAK_PRESET_GOAL);
  const [startRarity, setStartRarity] = useState<ItemRarity>("normal");
  const [startMods, setStartMods] = useState<AppliedMod[]>([]);
  const [pickerState, setPickerState] = useState<{
    open: boolean;
    mode: "goal" | "start";
    side: AffixSide;
  }>({ open: false, mode: "goal", side: "prefix" });

  const [step4Mode, setStep4Mode] = useState<"auto" | "manual">("auto");
  const [singleReport, setSingleReport] = useState<SimulationRunReport | null>(null);
  const [mcReport, setMcReport] = useState<MonteCarloBudgetReport | null>(null);

  const base = SAMPLE_BASES[goal.baseId] ?? SAMPLE_BASES.conjurer_cloak!;
  const currentSlotBases = useMemo(() => getBasesForSlot(base.slot), [base.slot]);

  // 构造用于估算槽位上限和词缀池的虚拟成品状态
  const goalShellItem = useMemo(() => {
    const shell = createInitialItem(
      goal.baseId,
      {
        ilvl: goal.ilvl,
        rarity: "rare",
        sockets: goal.targetSockets,
        exceptional: goal.exceptional,
      },
      SAMPLE_DATABASE,
    );
    shell.socketedRunes = [...goal.targetRunes];
    return shell;
  }, [goal.baseId, goal.ilvl, goal.targetSockets, goal.exceptional, goal.targetRunes]);

  const sideLimits = useMemo(
    () => getSideLimits(goalShellItem, SAMPLE_DATABASE, "rare"),
    [goalShellItem],
  );

  // 可搜索的词缀池（包含天然与深渊，且尊重当前是否勾选了梅德维德的照料）
  const searchableModGroups = useMemo(() => {
    const natPool = buildAvailablePool(goalShellItem, SAMPLE_DATABASE, {
      rarityOverride: "rare",
      pool: "natural",
    });
    const abyssPool = buildAvailablePool(goalShellItem, SAMPLE_DATABASE, {
      rarityOverride: "rare",
      pool: "desecrated",
    });
    const map = new Map<string, ModGroupDef>();
    for (const c of [...natPool.candidates, ...abyssPool.candidates]) {
      map.set(c.group.id, c.group);
    }
    return [...map.values()];
  }, [goalShellItem]);

  // 构造起点装备状态
  const startItem = useMemo(() => {
    const it = createInitialItem(
      goal.baseId,
      {
        ilvl: goal.ilvl,
        rarity: startRarity,
        sockets: goal.targetSockets,
        exceptional: goal.exceptional,
      },
      SAMPLE_DATABASE,
    );
    it.mods = startRarity === "normal" ? [] : startMods;
    return it;
  }, [goal.baseId, goal.ilvl, goal.targetSockets, goal.exceptional, startRarity, startMods]);

  const plan = useMemo(
    () => buildCraftingPlan(goal, startItem, SAMPLE_DATABASE, activePrices),
    [goal, startItem, activePrices],
  );

  const prefixReqs = goal.requirements.filter((r) => r.side === "prefix");
  const suffixReqs = goal.requirements.filter((r) => r.side === "suffix");

  const availableRunesForSlot = useMemo(
    () =>
      Object.values(RUNE_DEFS).filter((r) => r.allowedSlots.includes(base.slot)),
    [base.slot],
  );

  function handleSelectSlot(nextSlot: EquipmentSlot) {
    const slotBases = getBasesForSlot(nextSlot);
    const nextBase = slotBases[0];
    if (!nextBase) return;
    setGoal({
      id: `custom_${nextBase.id}`,
      nameCn: `自定义 ${nextBase.nameCn}`,
      descriptionCn: `按 ${nextBase.slotNameCn} 定制目标词缀`,
      baseId: nextBase.id,
      ilvl: nextBase.defaultIlvl,
      targetSockets: nextBase.maxSockets,
      exceptional: false,
      targetRunes: [],
      requirements: [],
      verificationStatus: "unverified",
    });
    setStartMods([]);
    setSingleReport(null);
    setMcReport(null);
  }

  function handleSelectBase(nextBaseId: string) {
    const nextBase = SAMPLE_BASES[nextBaseId];
    if (!nextBase) return;
    setGoal((prev) => ({
      ...prev,
      id: `custom_${nextBase.id}`,
      nameCn: `自定义 ${nextBase.nameCn}`,
      baseId: nextBase.id,
      ilvl: nextBase.defaultIlvl,
      targetSockets: Math.min(prev.targetSockets, nextBase.maxSockets),
      exceptional: false,
      targetRunes: prev.targetRunes.filter((rId) =>
        RUNE_DEFS[rId]?.allowedSlots.includes(nextBase.slot),
      ),
      requirements: [],
    }));
    setStartMods([]);
    setSingleReport(null);
    setMcReport(null);
  }

  function toggleTargetRune(runeId: string) {
    setGoal((prev) => {
      const exists = prev.targetRunes.includes(runeId);
      let nextRunes: string[];
      if (exists) {
        nextRunes = prev.targetRunes.filter((id) => id !== runeId);
      } else {
        if (prev.targetRunes.length >= prev.targetSockets) {
          return prev;
        }
        nextRunes = [...prev.targetRunes, runeId];
      }
      // 同步修正后缀数量上限与灵魂词缀
      const nextShell = createInitialItem(
        prev.baseId,
        { ilvl: prev.ilvl, rarity: "rare", sockets: prev.targetSockets, exceptional: prev.exceptional },
        SAMPLE_DATABASE,
      );
      nextShell.socketedRunes = nextRunes;
      const limits = getSideLimits(nextShell, SAMPLE_DATABASE, "rare");
      const unlockedPools = new Set(
        nextRunes.map((id) => RUNE_DEFS[id]?.unlockModPool).filter(Boolean),
      );

      let nextReqs = prev.requirements.filter((r) => {
        const grp = SAMPLE_DATABASE.modGroups.find((g) => g.id === r.modGroupId);
        if (grp?.requiredUnlockedPool && !unlockedPools.has(grp.requiredUnlockedPool)) {
          return false;
        }
        return true;
      });
      const pList = nextReqs.filter((r) => r.side === "prefix").slice(0, limits.prefix);
      const sList = nextReqs.filter((r) => r.side === "suffix").slice(0, limits.suffix);
      nextReqs = [...pList, ...sList];

      return {
        ...prev,
        targetRunes: nextRunes,
        requirements: nextReqs,
      };
    });
  }

  function handleRunSingleSimulation() {
    const seed = Math.floor(Math.random() * 1_000_000) + 1;
    const rep = simulateGoalRun(goal, startItem, seed, SAMPLE_DATABASE, activePrices);
    setSingleReport(rep);
  }

  function handleRunMonteCarlo() {
    const rep = runMonteCarloBudget(goal, startItem, 100, SAMPLE_DATABASE, activePrices);
    setMcReport(rep);
    setSingleReport(rep.sampleRun);
  }

  const excludedIdsForPicker = useMemo(() => {
    if (pickerState.mode === "goal") {
      return new Set(goal.requirements.map((r) => r.modGroupId));
    }
    return new Set(startMods.map((m) => m.modGroupId));
  }, [pickerState.mode, goal.requirements, startMods]);

  return (
    <div className="wizard-shell">
      {/* 顶部 4 步进度导航 */}
      <nav className="wizard-stepper" aria-label="做装向导步骤">
        {[
          { num: 1 as WizardStep, title: "1. 定制成品", desc: "选底材 · 孔与符文 · 3前+3/4后" },
          { num: 2 as WizardStep, title: "2. 选择起点", desc: "白底 / 魔法蓝底 / 稀有黄底" },
          { num: 3 as WizardStep, title: "3. 制作路线", desc: "通货顺序 · 概率 · 补救与花费" },
          { num: 4 as WizardStep, title: "4. 模拟复刻", desc: "一键复刻成品 · 100次算成本D" },
        ].map((item) => (
          <button
            key={item.num}
            type="button"
            className={`wizard-step-tab ${step === item.num ? "active" : ""} ${
              step > item.num ? "done" : ""
            }`}
            onClick={() => {
              if (item.num === 4 && step4Mode === "manual") {
                onEnterManualSandbox(startItem, base.slot);
              }
              setStep(item.num);
            }}
          >
            <strong>{item.title}</strong>
            <span>{item.desc}</span>
          </button>
        ))}
      </nav>

      {/* Step 1: 定制成品 */}
      {step === 1 && (
        <section className="wizard-card">
          <div className="wizard-card-head">
            <div>
              <span className="eyebrow">STEP 1 · TARGET BLUEPRINT</span>
              <h2>先定成品长什么样</h2>
            </div>
            <div className="wizard-head-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenImport}>
                📋 复制装备文本导入
              </button>
            </div>
          </div>

          <div className="preset-section">
            <div className="preset-section-head">
              <strong>✨ 1.0 实战一键模板（点击载入即可开始推演）</strong>
              <span>已过滤旧赛季 0.1–0.5 配方，全部基于 1.0.1 国服机制</span>
            </div>
            <div className="preset-grid">
              {CRAFTING_PRESET_GOALS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-card ${goal.id === preset.id ? "active" : ""}`}
                  onClick={() => {
                    setGoal(preset);
                    setStartRarity("normal");
                    setStartMods([]);
                    setSingleReport(null);
                    setMcReport(null);
                  }}
                >
                  <div className="preset-card-title">{preset.nameCn}</div>
                  <div className="preset-card-desc">{preset.descriptionCn}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="wizard-two-col">
            {/* 左：底材与插槽设置 */}
            <div className="wizard-subpanel">
              <h3>底材、物等与插槽符文</h3>
              <div className="slot-groups">
                {SLOT_GROUPS.map((grp) => (
                  <div key={grp.id} className="slot-group-row">
                    <span className="slot-group-label">{grp.labelCn}</span>
                    <div className="slot-tabs">
                      {SLOT_OPTIONS.filter((o) => o.group === grp.id).map((opt) => (
                        <button
                          key={opt.slot}
                          type="button"
                          className={`slot-tab ${base.slot === opt.slot ? "active" : ""}`}
                          onClick={() => handleSelectSlot(opt.slot)}
                        >
                          {opt.glyph} {opt.labelCn}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="wizard-form-row">
                <label className="field">
                  <span className="field-label">选择底材</span>
                  <select value={goal.baseId} onChange={(e) => handleSelectBase(e.target.value)}>
                    {currentSlotBases.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.nameCn}（{b.slotNameCn}）
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">物品等级 (ilvl)</span>
                  <input
                    type="number"
                    min={1}
                    max={86}
                    value={goal.ilvl}
                    onChange={(e) =>
                      setGoal((p) => ({
                        ...p,
                        ilvl: Math.max(1, Math.min(86, Number(e.target.value) || 82)),
                      }))
                    }
                  />
                </label>
              </div>

              <div className="implicit-box">
                <span className="implicit-label">基底固有属性</span>
                <p>{base.implicitTextCn}</p>
              </div>

              {base.exceptionalMaxSockets > 0 && (
                <div className="wizard-sockets-box">
                  <div className="field-label-row">
                    <span className="field-label">
                      目标孔数：{goal.targetSockets} 孔（{goal.exceptional ? "卓越底材" : "普通底材"}）
                    </span>
                    <label className="checkbox-inline">
                      <input
                        type="checkbox"
                        checked={goal.exceptional}
                        onChange={(e) => {
                          const exc = e.target.checked;
                          const maxS = exc ? base.exceptionalMaxSockets : base.maxSockets;
                          setGoal((p) => ({
                            ...p,
                            exceptional: exc,
                            targetSockets: exc ? maxS : Math.min(p.targetSockets, maxS),
                            targetRunes: p.targetRunes.slice(0, exc ? maxS : Math.min(p.targetSockets, maxS)),
                          }));
                        }}
                      />
                      卓越额外孔（上限 {base.exceptionalMaxSockets} 孔）
                    </label>
                  </div>

                  <div className="socket-count-pills">
                    {Array.from(
                      {
                        length:
                          (goal.exceptional ? base.exceptionalMaxSockets : base.maxSockets) + 1,
                      },
                      (_, idx) => idx,
                    ).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        className={`slot-tab ${goal.targetSockets === cnt ? "active" : ""}`}
                        onClick={() =>
                          setGoal((p) => ({
                            ...p,
                            targetSockets: cnt,
                            targetRunes: p.targetRunes.slice(0, cnt),
                          }))
                        }
                      >
                        {cnt} 孔
                      </button>
                    ))}
                  </div>

                  {goal.targetSockets > 0 && (
                    <div className="rune-toggle-list">
                      <span className="field-label">
                        勾选插槽符文（已占 {goal.targetRunes.length} / {goal.targetSockets} 孔）：
                      </span>
                      <div className="rune-chips">
                        {availableRunesForSlot.map((rune) => {
                          const active = goal.targetRunes.includes(rune.id);
                          const disabled =
                            !active && goal.targetRunes.length >= goal.targetSockets;
                          return (
                            <button
                              key={rune.id}
                              type="button"
                              disabled={disabled}
                              className={`rune-chip ${active ? "active" : ""}`}
                              onClick={() => toggleTargetRune(rune.id)}
                              title={rune.effectCn}
                            >
                              <strong>{rune.nameCn}</strong>
                              <small>
                                {rune.extraSuffixes
                                  ? "后缀+1"
                                  : rune.unlockModPool
                                    ? "解锁灵魂词"
                                    : rune.effectCn.slice(0, 10)}
                              </small>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 右：成品 6/7 词槽位编辑器 */}
            <div className="wizard-subpanel">
              <div className="field-label-row">
                <h3>
                  成品词缀槽位（{sideLimits.prefix} 前 + {sideLimits.suffix} 后）
                </h3>
                {sideLimits.suffix > 3 && (
                  <span className="meta-badge meta-version">已受「瑟尔的凯旋」扩展为 4 后缀</span>
                )}
              </div>

              <div className="slots-editor-grid">
                <div>
                  <h4 className="side-heading">前缀（{prefixReqs.length} / {sideLimits.prefix}）</h4>
                  <div className="affix-slot-stack">
                    {Array.from({ length: sideLimits.prefix }, (_, idx) => {
                      const req = prefixReqs[idx];
                      if (!req) {
                        return (
                          <button
                            key={`p-empty-${idx}`}
                            type="button"
                            className="affix-slot-empty"
                            onClick={() =>
                              setPickerState({ open: true, mode: "goal", side: "prefix" })
                            }
                          >
                            + 点击搜索并添加前缀
                          </button>
                        );
                      }
                      return (
                        <div key={req.modGroupId} className="affix-slot-filled">
                          <div>
                            <strong>{req.modGroupNameCn}</strong>
                            <small>
                              目标 ≥ T{req.minTier === 99 ? "任意" : req.minTier} ·{" "}
                              {MOD_SOURCE_LABELS[req.preferredSource ?? "natural"]}
                              {req.isAnchor ? " · 核心锁词" : ""}
                            </small>
                          </div>
                          <div className="slot-mini-actions">
                            <button
                              type="button"
                              className={`btn btn-sm ${req.isAnchor ? "btn-primary" : "btn-ghost"}`}
                              title="设为优先破裂锁定的核心锚点"
                              onClick={() =>
                                setGoal((p) => ({
                                  ...p,
                                  requirements: p.requirements.map((r) =>
                                    r.modGroupId === req.modGroupId
                                      ? { ...r, isAnchor: !r.isAnchor, preferredSource: !r.isAnchor ? "fractured" : "natural" }
                                      : r,
                                  ),
                                }))
                              }
                            >
                              {req.isAnchor ? "已设锁词" : "设锁词"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() =>
                                setGoal((p) => ({
                                  ...p,
                                  requirements: p.requirements.filter(
                                    (r) => r.modGroupId !== req.modGroupId,
                                  ),
                                }))
                              }
                            >
                              移除
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h4 className="side-heading">后缀（{suffixReqs.length} / {sideLimits.suffix}）</h4>
                  <div className="affix-slot-stack">
                    {Array.from({ length: sideLimits.suffix }, (_, idx) => {
                      const req = suffixReqs[idx];
                      if (!req) {
                        return (
                          <button
                            key={`s-empty-${idx}`}
                            type="button"
                            className="affix-slot-empty"
                            onClick={() =>
                              setPickerState({ open: true, mode: "goal", side: "suffix" })
                            }
                          >
                            + 点击搜索并添加后缀
                          </button>
                        );
                      }
                      return (
                        <div key={req.modGroupId} className="affix-slot-filled">
                          <div>
                            <strong>{req.modGroupNameCn}</strong>
                            <small>
                              目标 ≥ T{req.minTier === 99 ? "任意" : req.minTier} ·{" "}
                              {MOD_SOURCE_LABELS[req.preferredSource ?? "natural"]}
                            </small>
                          </div>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              setGoal((p) => ({
                                ...p,
                                requirements: p.requirements.filter(
                                  (r) => r.modGroupId !== req.modGroupId,
                                ),
                              }))
                            }
                          >
                            移除
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="wizard-footer-nav">
            <span className="panel-hint">
              已选 {goal.requirements.length} 条目标词缀（点击槽位可随时增删或更换）。
            </span>
            <button type="button" className="btn btn-primary" onClick={() => setStep(2)}>
              下一步：选择起点底材 →
            </button>
          </div>
        </section>
      )}

      {/* Step 2: 选择起点 */}
      {step === 2 && (
        <section className="wizard-card">
          <div className="wizard-card-head">
            <div>
              <span className="eyebrow">STEP 2 · STARTING STATE</span>
              <h2>选择你手里的起点装备</h2>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenImport}>
              📋 粘贴游戏 Ctrl+Alt+C 文本自动填入
            </button>
          </div>

          <div className="rarity-choice-grid">
            {[
              {
                r: "normal" as ItemRarity,
                title: "普通白底",
                desc: "干净空底，从蜕变/增幅/富豪或点金从零开始。",
              },
              {
                r: "magic" as ItemRarity,
                title: "魔法蓝底",
                desc: "手里已经有 1~2 条还不错的蓝装词条，想继续往成品做。",
              },
              {
                r: "rare" as ItemRarity,
                title: "稀有黄底（含半成品/分裂底）",
                desc: "手里已经有几条词缀（或已锁中一条破裂词），计算后续补救与路线。",
              },
            ].map((opt) => (
              <button
                key={opt.r}
                type="button"
                className={`rarity-choice-card ${startRarity === opt.r ? "active" : ""}`}
                onClick={() => {
                  setStartRarity(opt.r);
                  if (opt.r === "normal") setStartMods([]);
                  if (opt.r === "magic") setStartMods((prev) => prev.slice(0, 2));
                }}
              >
                <strong>{opt.title}</strong>
                <span>{opt.desc}</span>
              </button>
            ))}
          </div>

          {startRarity !== "normal" && (
            <div className="wizard-subpanel">
              <div className="field-label-row">
                <h3>当前起点已有词缀（{startMods.length} 条）</h3>
                <div className="wizard-head-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setPickerState({ open: true, mode: "start", side: "prefix" })}
                  >
                    + 添加已有前缀
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setPickerState({ open: true, mode: "start", side: "suffix" })}
                  >
                    + 添加已有后缀
                  </button>
                </div>
              </div>
              {startMods.length === 0 ? (
                <p className="mod-empty">当前未录入已有词缀，可以点击上方按钮添加或直接粘贴游戏文本导入。</p>
              ) : (
                <div className="affix-slot-stack">
                  {startMods.map((m) => (
                    <div key={m.id} className="affix-slot-filled">
                      <div>
                        <strong>{formatModText(m)}</strong>
                        <small>
                          T{m.tier} · {MOD_SOURCE_LABELS[m.source]}
                        </small>
                      </div>
                      <div className="slot-mini-actions">
                        {startRarity === "rare" && (
                          <button
                            type="button"
                            className={`btn btn-sm ${
                              m.source === "fractured" ? "btn-primary" : "btn-ghost"
                            }`}
                            onClick={() =>
                              setStartMods((prev) =>
                                prev.map((entry) =>
                                  entry.id === m.id
                                    ? {
                                        ...entry,
                                        source: entry.source === "fractured" ? "natural" : "fractured",
                                      }
                                    : entry,
                                ),
                              )
                            }
                          >
                            {m.source === "fractured" ? "已破裂锁定" : "标记为破裂"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            setStartMods((prev) => prev.filter((entry) => entry.id !== m.id))
                          }
                        >
                          移除
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="wizard-footer-nav">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(1)}>
              ← 返回定制成品
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setStep(3)}>
              下一步：生成制作路线 →
            </button>
          </div>
        </section>
      )}

      {/* Step 3: 制作路线 */}
      {step === 3 && (
        <section className="wizard-card">
          <div className="wizard-card-head">
            <div>
              <span className="eyebrow">STEP 3 · STEP-BY-STEP PLAN</span>
              <h2>制作路线与期望成本</h2>
            </div>
            <div className="wizard-head-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenPrices}>
                💰 调整国服物价
              </button>
              <a
                className="btn btn-ghost btn-sm"
                href="https://poe2db.tw/cn/Body_Armours"
                target="_blank"
                rel="noreferrer"
              >
                🔗 前往 PoE2DB 核对权重
              </a>
            </div>
          </div>

          <div className="plan-summary-banner">
            <div>
              <strong>{plan.startSummaryCn}</strong>
              <p>{plan.gapSummaryCn}</p>
            </div>
            <div className="plan-total-box">
              <span>预计剩余总成本</span>
              <strong>{formatCurrencyAmount(plan.estimatedTotalDivine, currencyMode, rates)}</strong>
            </div>
          </div>

          <details className="tips-collapse">
            <summary>📘 1.0 通用五步洗词思路与赛季容错提示（熔炉印记 / 鲜血印记）</summary>
            <div className="tips-collapse-body">
              <div>
                <strong>通用五步性价比法：</strong>
                <span>
                  ① 买核心词蓝底（打算用低价赤红铁/皮/金重铸需选 ilvl ≤ 64）→ ② 用精华保底第 2 条核心词 → ③ 对应部位深渊骨头（武器恶骨 / 防具肋骨 / 首饰锁骨，动手前先比市集成品价）→ ④ 崇高石补满并适时停手 → ⑤ 重铸台一次性标记废词统一置换。
                </span>
              </div>
              <div>
                <strong>1.0 赛季容错与避坑要点：</strong>
                <span>
                  护甲用无欲/不朽之皮、武器用铁、首饰用纯黄之金；爱德拉雪瓶（鞋后缀 1/3 免疫冰缓）与科马基血瓶（巨剑后缀 1/3 血转溅射）进重铸台后均为分裂锁定；+4 精魂项链可用「纯黄之金 + 左旋死灵 + 遗存锁骨」替代昂贵的光明预兆无限洗前缀。
                </span>
              </div>
            </div>
          </details>

          <div className="plan-steps-list">
            {plan.steps.map((card) => (
              <article
                key={card.stepNumber}
                className={`plan-step-card ${card.completed ? "completed" : ""}`}
              >
                <div className="plan-step-head">
                  <div className="plan-step-title">
                    <span className="step-num-pill">第 {card.stepNumber} 步 · {card.phaseCn}</span>
                    <h3>{card.titleCn}</h3>
                  </div>
                  <div className="plan-step-metrics">
                    {card.completed ? (
                      <span className="meta-badge meta-version">已完成</span>
                    ) : (
                      <>
                        {card.estimatedProbability !== null && (
                          <span className="metric-chip">
                            单步参考概率 {formatProbability(card.estimatedProbability)}
                          </span>
                        )}
                        <span className="metric-chip">
                          期望花费 {formatCurrencyAmount(card.expectedCostDivine, currencyMode, rates)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <p className="plan-step-desc">{card.actionSummaryCn}</p>
                <div className="plan-step-currencies">
                  <span>需准备：</span>
                  {card.currencyAndOmensCn.map((c) => (
                    <code key={c}>{c}</code>
                  ))}
                </div>
                <div className="plan-step-guides">
                  <div>
                    <strong>成功后续：</strong>
                    <span>{card.successNextCn}</span>
                  </div>
                  <div>
                    <strong>失败/补救：</strong>
                    <span>{card.failureAndRecoveryCn}</span>
                  </div>
                  <div>
                    <strong>去哪操作：</strong>
                    <span>{card.whereToFindCn}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <p className="panel-hint">{plan.verificationNoteCn}</p>

          <div className="wizard-footer-nav">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(2)}>
              ← 返回修改起点
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setStep(4)}>
              下一步：启动模拟器实测复刻 →
            </button>
          </div>
        </section>
      )}

      {/* Step 4: 模拟复刻 & 手动试炼 */}
      {step === 4 && (
        <section className="wizard-card">
          <div className="wizard-card-head">
            <div>
              <span className="eyebrow">STEP 4 · SIMULATOR &amp; COST AUDIT</span>
              <h2>模拟复刻与真实花费测算</h2>
            </div>
            <div className="currency-toggle" role="tablist">
              <button
                type="button"
                className={step4Mode === "auto" ? "active" : ""}
                onClick={() => setStep4Mode("auto")}
              >
                🤖 一键复刻与 100 次测算
              </button>
              <button
                type="button"
                className={step4Mode === "manual" ? "active" : ""}
                onClick={() => {
                  onEnterManualSandbox(startItem, base.slot);
                  setStep4Mode("manual");
                }}
              >
                🛠️ 手动一步步点通货试炼
              </button>
            </div>
          </div>

          {step4Mode === "auto" ? (
            <div className="auto-sim-wrap">
              <div className="auto-sim-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleRunSingleSimulation}
                >
                  ▶ 一键复刻 1 件成品（查看每手日志与 Roll 值）
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleRunMonteCarlo}
                >
                  📊 连续模拟 100 件测算平均花费（D）
                </button>
              </div>

              {mcReport && (
                <div className="mc-summary-grid">
                  <div className="mc-stat-box">
                    <span>平均总花费（100 次）</span>
                    <strong>{formatCurrencyAmount(mcReport.averageCostDivine, currencyMode, rates)}</strong>
                  </div>
                  <div className="mc-stat-box">
                    <span>中位数花费</span>
                    <strong>{formatCurrencyAmount(mcReport.medianCostDivine, currencyMode, rates)}</strong>
                  </div>
                  <div className="mc-stat-box">
                    <span>欧皇 10% 分位</span>
                    <strong>{formatCurrencyAmount(mcReport.p10CostDivine, currencyMode, rates)}</strong>
                  </div>
                  <div className="mc-stat-box">
                    <span>非酋 90% 分位</span>
                    <strong>{formatCurrencyAmount(mcReport.p90CostDivine, currencyMode, rates)}</strong>
                  </div>
                </div>
              )}

              {mcReport && (
                <div className="wizard-subpanel">
                  <h3>各阶段平均成本拆解</h3>
                  <div className="phase-bars">
                    {Object.entries(mcReport.averagePhaseCosts)
                      .sort((a, b) => b[1] - a[1])
                      .map(([phase, cost]) => (
                        <div key={phase} className="phase-bar-row">
                          <span>{phase}</span>
                          <strong>{formatCurrencyAmount(cost, currencyMode, rates)}</strong>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {singleReport && (
                <div className="wizard-two-col">
                  <div className="wizard-subpanel">
                    <div className="field-label-row">
                      <h3>成品复刻面板（种子 #{singleReport.seed}）</h3>
                      <span
                        className={`meta-badge ${
                          singleReport.success ? "meta-version" : "meta-unverified"
                        }`}
                      >
                        {singleReport.success ? "已达标成品" : "预算上限截断"}
                      </span>
                    </div>
                    <p className="panel-hint">
                      本次实测总花费：
                      <strong>
                        {formatCurrencyAmount(singleReport.totalCostDivine, currencyMode, rates)}
                      </strong>{" "}
                      · 共 {singleReport.totalSteps} 手操作
                    </p>
                    {singleReport.finalItem.implicitValue !== undefined && (
                      <div className="implicit-box">
                        <span className="implicit-label">洗练后基底</span>
                        <p>
                          {(base.implicitLabelCn ?? base.implicitTextCn).replace(
                            "{value}",
                            String(singleReport.finalItem.implicitValue),
                          )}
                        </p>
                      </div>
                    )}
                    <div className="affix-slot-stack">
                      {singleReport.finalItem.mods.map((m) => (
                        <div key={m.id} className="affix-slot-filled">
                          <div>
                            <strong>{formatModText(m)}</strong>
                            <small>
                              {m.side === "prefix" ? "前缀" : "后缀"} · T{m.tier} ·{" "}
                              {MOD_SOURCE_LABELS[m.source]} · 区间 {m.min}-{m.max}
                            </small>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="panel-hint">
                      已镶嵌符文：
                      {(singleReport.finalItem.socketedRunes ?? [])
                        .map((id) => RUNE_DEFS[id]?.nameCn ?? id)
                        .join("、") || "无"}
                    </p>
                  </div>

                  <div className="wizard-subpanel">
                    <h3>做装过程日志（关键步骤）</h3>
                    <div className="sim-log-box">
                      {singleReport.logs.map((line, idx) => (
                        <div key={idx} className="sim-log-line">
                          {line}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="manual-sandbox-embed">{manualSandboxNode}</div>
          )}

          <div className="wizard-footer-nav">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(3)}>
              ← 返回查看制作路线
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
              重新定制下一件装备
            </button>
          </div>
        </section>
      )}

      <ModPickerModal
        open={pickerState.open}
        side={pickerState.side}
        candidates={searchableModGroups}
        excludedIds={excludedIdsForPicker}
        onClose={() => setPickerState((p) => ({ ...p, open: false }))}
        onSelect={(group, minTier, preferredSource) => {
          if (pickerState.mode === "goal") {
            setGoal((prev) => ({
              ...prev,
              requirements: [
                ...prev.requirements,
                buildRequirementFromGroup(group, minTier, preferredSource),
              ],
            }));
          } else {
            const pickedTier =
              group.tiers.find((t) => t.tier <= minTier) ?? group.tiers[group.tiers.length - 1]!;
            const val = Math.round((pickedTier.min + pickedTier.max) / 2);
            setStartMods((prev) => [
              ...prev,
              {
                id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                modGroupId: group.id,
                modGroup: group.modGroup,
                tierId: pickedTier.id,
                tier: pickedTier.tier,
                side: group.side,
                source: preferredSource,
                requiredLevel: pickedTier.requiredLevel,
                weight: pickedTier.weight,
                min: pickedTier.min,
                max: pickedTier.max,
                value: val,
                labelCn: pickedTier.labelCn,
              },
            ]);
          }
        }}
      />
    </div>
  );
}
