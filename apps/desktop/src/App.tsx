import { useEffect, useMemo, useState } from "react";
import {
  ACTION_NAMES_CN,
  CRAFTING_DIRECTIONS,
  SAMPLE_BASES,
  SAMPLE_DATABASE,
  SAMPLE_PRICE_TABLE,
  applyAction,
  buildAvailablePool,
  createInitialItem,
  getAvailableActions,
  mulberry32,
  previewLockedAction,
  previewWhittlingTargets,
  resolveEffectiveModGroupIds,
  type ActiveOmens,
  type AppliedMod,
  type AvailableActionCard,
  type CraftingAction,
  type EquipmentSlot,
  type ItemState,
  type ModGroupDef,
  type OmenId,
  type PriceTable,
} from "@poe2/engine";
import type { ParseItemResult } from "@poe2/parser";
import { ActionsPanel, HinekoraPanel, SoulWellPanel } from "./components/ActionsPanel";
import { DetailsPanel } from "./components/DetailsPanel";
import { ImportItemModal } from "./components/ImportItemModal";
import { ItemPanel } from "./components/ItemPanel";
import { PriceSettingsModal } from "./components/PriceSettingsModal";
import { SplashIntro } from "./components/SplashIntro";
import { TopBar } from "./components/TopBar";
import { WizardWorkbench } from "./components/WizardWorkbench";
import {
  formatDivine,
  formatModText,
  getBasesForSlot,
  getErrorMessage,
  hashSeed,
  loadStoredPriceOverrides,
  loadStoredRates,
  randomSeed,
  saveStoredPriceOverrides,
  saveStoredRates,
  summarizeOutcome,
  type ActionCategoryFilter,
  type BaseConfig,
  type CurrencyDisplayMode,
  type CurrencyRates,
  type HistorySnapshot,
  type LockedPreview,
  type StatusMessage,
} from "./helpers";

const SAMPLE_DB = SAMPLE_DATABASE;
const DEFAULT_PRICES = SAMPLE_PRICE_TABLE;

const INITIAL_CONFIG: BaseConfig = {
  slot: "helmet",
  baseId: "vaaled_circlet",
  ilvl: 82,
  sockets: 0,
  exceptional: false,
};

function makeFreshItem(config: BaseConfig): ItemState {
  const base = SAMPLE_BASES[config.baseId];
  if (!base) {
    throw new Error(`未知底材：${config.baseId}`);
  }
  const maxSockets = config.exceptional
    ? base.exceptionalMaxSockets
    : base.maxSockets;
  return createInitialItem(
    config.baseId,
    {
      ilvl: Math.min(86, Math.max(1, config.ilvl)),
      sockets: Math.min(maxSockets, Math.max(0, config.sockets)),
      exceptional: config.exceptional,
    },
    SAMPLE_DB,
  );
}

function makeInitialSnapshot(item: ItemState): HistorySnapshot {
  return {
    id: `initial-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    kind: "initial",
    label: "初始底材",
    item,
    omens: {},
    stepCostDivine: 0,
    createdAt: new Date().toISOString(),
  };
}

function collectAvailableModGroups(config: BaseConfig): ModGroupDef[] {
  const fresh = makeFreshItem({ ...config, sockets: 0 });
  const pool = buildAvailablePool(fresh, SAMPLE_DB, { rarityOverride: "rare" });
  const unique = new Map<string, ModGroupDef>();
  for (const candidate of pool.candidates) {
    unique.set(candidate.group.id, candidate.group);
  }
  return [...unique.values()].sort((left, right) => {
    if (left.side !== right.side) {
      return left.side === "prefix" ? -1 : 1;
    }
    return left.nameCn.localeCompare(right.nameCn, "zh-CN");
  });
}

export default function App() {
  const [config, setConfig] = useState<BaseConfig>(INITIAL_CONFIG);
  const [snapshots, setSnapshots] = useState<HistorySnapshot[]>(() => [
    makeInitialSnapshot(makeFreshItem(INITIAL_CONFIG)),
  ]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [directionId, setDirectionId] = useState<string | null>(null);
  const [customModGroupIds, setCustomModGroupIds] = useState<string[]>([]);
  const [activeCategory, setActiveCategory] =
    useState<ActionCategoryFilter>("all");
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [anointNotable, setAnointNotable] = useState("");
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [lockedPreview, setLockedPreview] = useState<LockedPreview | null>(
    null,
  );
  const [desecrationRerolled, setDesecrationRerolled] = useState(false);
  const [currencyMode, setCurrencyMode] = useState<CurrencyDisplayMode>("divine");
  const [rates, setRates] = useState<CurrencyRates>(() => loadStoredRates());
  const [priceOverrides, setPriceOverrides] = useState<Record<string, number>>(() =>
    loadStoredPriceOverrides(),
  );
  const [importOpen, setImportOpen] = useState(false);
  const [pricesOpen, setPricesOpen] = useState(false);
  const [showIntro, setShowIntro] = useState(true);

  const activePrices: PriceTable = useMemo(
    () => ({
      ...DEFAULT_PRICES,
      prices: {
        ...DEFAULT_PRICES.prices,
        ...priceOverrides,
      },
    }),
    [priceOverrides],
  );

  const currentSnapshot = snapshots[currentIndex] ?? snapshots[0]!;
  const item = currentSnapshot.item;
  const omens = currentSnapshot.omens;
  const base =
    SAMPLE_BASES[item.baseId] ?? SAMPLE_BASES[INITIAL_CONFIG.baseId]!;

  const bases = useMemo(() => getBasesForSlot(config.slot), [config.slot]);
  const directions = useMemo(
    () =>
      CRAFTING_DIRECTIONS.filter(
        (direction) => direction.slot === config.slot,
      ),
    [config.slot],
  );
  const availableModGroups = useMemo(
    () => collectAvailableModGroups(config),
    [config],
  );
  const validCustomModGroupIds = useMemo(() => {
    const validIds = new Set(availableModGroups.map((group) => group.id));
    return customModGroupIds.filter((id) => validIds.has(id));
  }, [availableModGroups, customModGroupIds]);
  const effectiveModGroupIds = useMemo(
    () =>
      resolveEffectiveModGroupIds(
        directionId,
        validCustomModGroupIds,
        SAMPLE_DB,
      ),
    [directionId, validCustomModGroupIds],
  );
  const hasDirection = effectiveModGroupIds.length > 0;
  const activeDirection =
    directions.find((direction) => direction.id === directionId) ?? null;
  const directionName =
    activeDirection?.nameCn ??
    (validCustomModGroupIds.length > 0
      ? `自定义有效词条（${validCustomModGroupIds.length}）`
      : null);

  const whittlingTargets = useMemo(
    () =>
      omens.whittling ? previewWhittlingTargets(item, omens) : [],
    [item, omens],
  );
  const hasErasureConflict = Boolean(
    omens.sinistral_erasure && omens.dextral_erasure,
  );

  const actionResult = useMemo(
    () =>
      getAvailableActions(
        item,
        omens,
        {
          directionId,
          customModGroupIds: validCustomModGroupIds,
        },
        SAMPLE_DB,
        activePrices,
      ),
    [item, omens, directionId, validCustomModGroupIds, activePrices],
  );
  const available = actionResult.available;
  const unavailable = actionResult.unavailable;
  const selectedCard =
    available.find((card) => card.id === selectedCardId) ??
    available[0] ??
    null;

  useEffect(() => {
    if (available.length === 0) {
      if (selectedCardId !== null) {
        setSelectedCardId(null);
      }
      return;
    }
    if (!available.some((card) => card.id === selectedCardId)) {
      setSelectedCardId(available[0]!.id);
    }
  }, [available, selectedCardId]);

  useEffect(() => {
    setLockedPreview(null);
    setDesecrationRerolled(false);
  }, [currentSnapshot.id]);

  useEffect(() => {
    if (!status) {
      return;
    }
    const timer = window.setTimeout(() => setStatus(null), 7000);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!omens.abyssal_echoes && desecrationRerolled) {
      setDesecrationRerolled(false);
    }
  }, [omens.abyssal_echoes, desecrationRerolled]);

  const pendingDesecration = item.pendingDesecration;
  const desecrationBaseSeed = useMemo(() => {
    if (!pendingDesecration) {
      return 0;
    }
    return hashSeed(
      `${item.baseId}:${item.ilvl}:${item.history.length}:${item.mods.length}:${pendingDesecration.placeholderModId}`,
    );
  }, [
    item.baseId,
    item.ilvl,
    item.history.length,
    item.mods.length,
    pendingDesecration,
  ]);
  const desecrationRerollSeed = (desecrationBaseSeed ^ 0x9e3779b9) >>> 0;
  const desecrationPreview = useMemo(() => {
    if (!pendingDesecration) {
      return {
        candidates: [] as AppliedMod[],
        error: null as string | null,
        seed: 0,
        rerolled: false,
      };
    }
    const reroll =
      desecrationRerolled &&
      Boolean(omens.abyssal_echoes) &&
      !pendingDesecration.rerollUsed;
    const seed = reroll ? desecrationRerollSeed : desecrationBaseSeed;
    try {
      const outcome = applyAction(
        item,
        { type: "reveal_desecrate", selectionIndex: 0, reroll },
        omens,
        mulberry32(seed),
        SAMPLE_DB,
        activePrices,
      );
      return {
        candidates: outcome.desecrationCandidates ?? [],
        error: null,
        seed,
        rerolled: reroll,
      };
    } catch (error) {
      return {
        candidates: [] as AppliedMod[],
        error: getErrorMessage(error),
        seed,
        rerolled: reroll,
      };
    }
  }, [
    pendingDesecration,
    item,
    omens,
    desecrationRerolled,
    desecrationBaseSeed,
    desecrationRerollSeed,
  ]);

  function updateCurrentOmens(nextOmens: ActiveOmens) {
    setSnapshots((previous) =>
      previous.map((snapshot, index) =>
        index === currentIndex
          ? { ...snapshot, omens: nextOmens }
          : snapshot,
      ),
    );
    setLockedPreview(null);
  }

  function handleToggleOmen(id: OmenId) {
    updateCurrentOmens({ ...omens, [id]: !omens[id] });
  }

  function handleClearOmens() {
    updateCurrentOmens({});
    setDesecrationRerolled(false);
  }

  function handleConfigChange(patch: Partial<BaseConfig>) {
    const next: BaseConfig = { ...config, ...patch };
    if (patch.slot !== undefined && patch.slot !== config.slot) {
      const nextSlotBases = getBasesForSlot(patch.slot);
      next.baseId = nextSlotBases[0]?.id ?? next.baseId;
      next.sockets = 0;
    } else if (patch.baseId !== undefined && patch.baseId !== config.baseId) {
      next.sockets = 0;
    }
    const nextBase = SAMPLE_BASES[next.baseId];
    if (nextBase) {
      const maxSockets = next.exceptional
        ? nextBase.exceptionalMaxSockets
        : nextBase.maxSockets;
      next.sockets = Math.max(0, Math.min(maxSockets, next.sockets));
      next.ilvl = Math.max(1, Math.min(86, Math.round(next.ilvl)));
    }

    setConfig(next);
    setSnapshots([makeInitialSnapshot(makeFreshItem(next))]);
    setCurrentIndex(0);
    setSelectedCardId(null);
    setLockedPreview(null);
    setDesecrationRerolled(false);
    setStatus(null);

    if (patch.slot !== undefined && patch.slot !== config.slot) {
      setDirectionId(null);
      setCustomModGroupIds([]);
      setActiveCategory("all");
    } else if (
      patch.baseId !== undefined ||
      patch.ilvl !== undefined ||
      patch.exceptional !== undefined
    ) {
      const nextAvailableIds = new Set(
        collectAvailableModGroups(next).map((group) => group.id),
      );
      setCustomModGroupIds((previous) =>
        previous.filter((id) => nextAvailableIds.has(id)),
      );
    }
  }

  function handleResetBase() {
    setSnapshots([makeInitialSnapshot(makeFreshItem(config))]);
    setCurrentIndex(0);
    setSelectedCardId(null);
    setLockedPreview(null);
    setDesecrationRerolled(false);
    setStatus({
      kind: "info",
      text: "底材已重置，累计花费与操作记录已清空。",
    });
  }

  function handleUndo() {
    if (currentIndex <= 0) {
      return;
    }
    const nextIndex = currentIndex - 1;
    setCurrentIndex(nextIndex);
    setLockedPreview(null);
    setDesecrationRerolled(false);
    setStatus({
      kind: "info",
      text: `已撤销上一步，回到步骤 #${nextIndex}。`,
    });
  }

  function handleJumpTo(index: number) {
    if (index < 0 || index >= snapshots.length) {
      return;
    }
    setCurrentIndex(index);
    setLockedPreview(null);
    setDesecrationRerolled(false);
    setStatus({
      kind: "info",
      text: `已回到步骤 #${index}（${snapshots[index]?.label ?? "未知步骤"}）。`,
    });
  }

  function resolveActionForExecution(action: CraftingAction): CraftingAction {
    if (action.type === "anoint_emotion") {
      return { ...action, notableCn: anointNotable.trim() };
    }
    return { ...action };
  }

  function runAction(
    action: CraftingAction,
    label: string,
    seed = randomSeed(),
  ) {
    try {
      const outcome = applyAction(
        item,
        action,
        omens,
        mulberry32(seed),
        SAMPLE_DB,
        activePrices,
      );
      const nextSnapshot: HistorySnapshot = {
        id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        kind: "action",
        label,
        item: outcome.item,
        omens: outcome.remainingOmens,
        stepCostDivine: outcome.stepCostDivine,
        createdAt: new Date().toISOString(),
        outcome: {
          actionType: outcome.action.type,
          removedMods: outcome.removedMods,
          addedMods: outcome.addedMods,
          logs: outcome.logs,
          riskLevel: outcome.riskLevel,
        },
      };
      const nextIndex = currentIndex + 1;
      setSnapshots((previous) => [
        ...previous.slice(0, currentIndex + 1),
        nextSnapshot,
      ]);
      setCurrentIndex(nextIndex);
      setLockedPreview(null);
      setDesecrationRerolled(false);
      setStatus({
        kind: outcome.riskLevel === "destructive" ? "error" : "success",
        text: `${label} 已执行：${summarizeOutcome({
          actionType: outcome.action.type,
          removedMods: outcome.removedMods,
          addedMods: outcome.addedMods,
        })}（本步 ${formatDivine(outcome.stepCostDivine)} 神圣石）。`,
      });
    } catch (error) {
      setStatus({
        kind: "error",
        text: `执行失败：${getErrorMessage(error)}`,
      });
    }
  }

  function handleExecuteCard(card: AvailableActionCard) {
    setSelectedCardId(card.id);
    if (card.action.type === "reveal_desecrate" && item.pendingDesecration) {
      setStatus({
        kind: "info",
        text: "请在灵魂之井三选一面板中点击一个候选词缀完成选定。",
      });
      document
        .getElementById("soul-well-panel")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const action = resolveActionForExecution(card.action);
    if (action.type === "anoint_emotion" && !action.notableCn) {
      setStatus({
        kind: "error",
        text: "请先填写涂油核心天赋名称。",
      });
      return;
    }
    if (item.hinekoraLock && action.type !== "divine") {
      handlePreviewLocked(card);
      return;
    }
    runAction(action, card.titleCn);
  }

  function handlePreviewLocked(cardOverride?: AvailableActionCard) {
    const card = cardOverride ?? selectedCard;
    if (!card) {
      setStatus({
        kind: "error",
        text: "请先选择一张可用通货卡片。",
      });
      return;
    }
    if (!item.hinekoraLock) {
      return;
    }
    if (
      card.action.type === "divine" ||
      card.action.type === "hinekora_lock"
    ) {
      setStatus({
        kind: "info",
        text: "该动作不支持发辫预示预览；神圣石会直接重置锁定。",
      });
      return;
    }
    const action = resolveActionForExecution(card.action);
    if (action.type === "anoint_emotion" && !action.notableCn) {
      setStatus({
        kind: "error",
        text: "请先填写涂油核心天赋名称。",
      });
      return;
    }
    try {
      const outcome = previewLockedAction(
        item,
        action,
        omens,
        mulberry32(1),
        SAMPLE_DB,
        activePrices,
      );
      setLockedPreview({ cardId: card.id, action, outcome });
      setSelectedCardId(card.id);
      setStatus({
        kind: "info",
        text: "已生成发辫预示预览；确认前不会真正消耗通货。",
      });
    } catch (error) {
      setStatus({
        kind: "error",
        text: `预览失败：${getErrorMessage(error)}`,
      });
    }
  }

  function handleConfirmLocked() {
    if (!lockedPreview) {
      return;
    }
    if (!item.hinekoraLock) {
      setLockedPreview(null);
      return;
    }
    const card = available.find(
      (candidate) => candidate.id === lockedPreview.cardId,
    );
    const label =
      card?.titleCn ?? ACTION_NAMES_CN[lockedPreview.action.type];
    runAction(lockedPreview.action, label);
  }

  function handleResetLockWithDivine() {
    if (!item.hinekoraLock) {
      return;
    }
    runAction({ type: "divine" }, "用神圣石重置发辫锁定");
  }

  function handleChooseDesecration(index: number) {
    if (!pendingDesecration) {
      return;
    }
    const candidate = desecrationPreview.candidates[index];
    if (!candidate) {
      return;
    }
    const action: CraftingAction = {
      type: "reveal_desecrate",
      selectionIndex: index,
      reroll: desecrationPreview.rerolled,
    };
    runAction(
      action,
      `灵魂之井：选择「${formatModText(candidate)}」`,
      desecrationPreview.seed,
    );
  }

  function handleStartDesecrationReroll() {
    if (
      !pendingDesecration ||
      pendingDesecration.rerollUsed ||
      !omens.abyssal_echoes
    ) {
      return;
    }
    setDesecrationRerolled(true);
    setStatus({
      kind: "info",
      text: "已预览深渊回响重骰后的候选；选择其中一个后才会消耗回响并生效。",
    });
  }

  function handleCancelDesecrationReroll() {
    setDesecrationRerolled(false);
    setStatus(null);
  }

  function handleSelectCard(cardId: string) {
    setSelectedCardId(cardId);
    if (lockedPreview && lockedPreview.cardId !== cardId) {
      setLockedPreview(null);
    }
  }

  function handleDirectionChange(id: string | null) {
    setDirectionId(id);
    setLockedPreview(null);
    setStatus(null);
  }

  function handleToggleCustomMod(id: string) {
    setCustomModGroupIds((previous) =>
      previous.includes(id)
        ? previous.filter((entry) => entry !== id)
        : [...previous, id],
    );
    setLockedPreview(null);
  }

  function handleClearCustomMods() {
    setCustomModGroupIds([]);
    setLockedPreview(null);
  }

  function handleImportItem(result: ParseItemResult) {
    if (!result.ok || !result.item) return;
    const imported = result.item;
    const importedBase = SAMPLE_BASES[imported.baseId];
    if (importedBase) {
      setConfig({
        slot: importedBase.slot,
        baseId: importedBase.id,
        ilvl: imported.ilvl,
        sockets: imported.sockets,
        exceptional: imported.exceptional,
      });
    }
    const snap: HistorySnapshot = {
      id: `import-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      kind: "initial",
      label: `剪贴板导入：${importedBase?.nameCn ?? imported.baseId}`,
      item: imported,
      omens: {},
      stepCostDivine: 0,
      createdAt: new Date().toISOString(),
    };
    setSnapshots([snap]);
    setCurrentIndex(0);
    setLockedPreview(null);
    setDesecrationRerolled(false);
    setStatus({
      kind: result.confidence === "full" ? "success" : "info",
      text: `已导入「${importedBase?.nameCn ?? imported.baseId}」，识别 ${result.matchedMods.length} 条词缀${
        result.unmatchedLines.length > 0
          ? `（另有 ${result.unmatchedLines.length} 条未匹配）`
          : ""
      }。`,
    });
  }

  function handleSavePrices(
    nextRates: CurrencyRates,
    nextOverrides: Record<string, number>,
  ) {
    setRates(nextRates);
    setPriceOverrides(nextOverrides);
    saveStoredRates(nextRates);
    saveStoredPriceOverrides(nextOverrides);
    setStatus({
      kind: "success",
      text: "已更新国服物价与汇率配置，全部单步与期望花费已重算。",
    });
  }

  function handleEnterManualSandbox(startItem: ItemState, slot: EquipmentSlot) {
    const startBase = SAMPLE_BASES[startItem.baseId];
    setConfig({
      slot,
      baseId: startItem.baseId,
      ilvl: startItem.ilvl,
      sockets: startItem.sockets,
      exceptional: startItem.exceptional,
    });
    const snap: HistorySnapshot = {
      id: `wizard-${Date.now()}`,
      kind: "initial",
      label: `从向导进入：${startBase?.nameCn ?? startItem.baseId}`,
      item: startItem,
      omens: {},
      stepCostDivine: 0,
      createdAt: new Date().toISOString(),
    };
    setSnapshots([snap]);
    setCurrentIndex(0);
    setLockedPreview(null);
    setDesecrationRerolled(false);
  }

  function handleAnointNotableChange(value: string) {
    setAnointNotable(value);
    if (lockedPreview) {
      setLockedPreview(null);
    }
  }

  const manualSandboxNode = (
    <div className="workspace-grid">
      <aside
        className="workspace-column left-column"
        aria-label="底材配置与实时装备"
      >
        <ItemPanel
          config={config}
          bases={bases}
          directions={directions}
          directionId={directionId}
          customModGroupIds={validCustomModGroupIds}
          availableModGroups={availableModGroups}
          item={item}
          base={base}
          omens={omens}
          whittlingTargets={whittlingTargets}
          hasErasureConflict={hasErasureConflict}
          onConfigChange={handleConfigChange}
          onDirectionChange={handleDirectionChange}
          onToggleCustomMod={handleToggleCustomMod}
          onClearCustomMods={handleClearCustomMods}
          onOpenImport={() => setImportOpen(true)}
        />
      </aside>

      <section
        className="workspace-column middle-column"
        aria-label="预兆激活与当前可用通货"
      >
        {pendingDesecration && (
          <SoulWellPanel
            pending={pendingDesecration}
            candidates={desecrationPreview.candidates}
            previewError={desecrationPreview.error}
            rerolled={desecrationRerolled}
            abyssalEchoesActive={Boolean(omens.abyssal_echoes)}
            hasDirection={hasDirection}
            effectiveModGroupIds={effectiveModGroupIds}
            onChoose={handleChooseDesecration}
            onStartReroll={handleStartDesecrationReroll}
            onCancelReroll={handleCancelDesecrationReroll}
          />
        )}

        {item.hinekoraLock && (
          <HinekoraPanel
            selectedCard={selectedCard}
            lockedPreview={lockedPreview}
            anointRequired={
              selectedCard?.action.type === "anoint_emotion" &&
              anointNotable.trim().length === 0
            }
            onPreview={() => handlePreviewLocked()}
            onConfirm={handleConfirmLocked}
            onResetWithDivine={handleResetLockWithDivine}
          />
        )}

        <ActionsPanel
          available={available}
          unavailable={unavailable}
          selectedCardId={selectedCard?.id ?? null}
          activeCategory={activeCategory}
          hasDirection={hasDirection}
          directionName={directionName}
          omens={omens}
          anointNotable={anointNotable}
          itemCorrupted={item.corrupted}
          hasPendingDesecration={Boolean(pendingDesecration)}
          onSelectCategory={setActiveCategory}
          onSelectCard={handleSelectCard}
          onExecuteCard={handleExecuteCard}
          onToggleOmen={handleToggleOmen}
          onClearOmens={handleClearOmens}
          onAnointNotableChange={handleAnointNotableChange}
        />
      </section>

      <aside
        className="workspace-column right-column"
        aria-label="加权概率明细与操作记录"
      >
        <DetailsPanel
          selectedCard={selectedCard}
          hasDirection={hasDirection}
          directionName={directionName}
          anointNotable={anointNotable}
          snapshots={snapshots}
          currentIndex={currentIndex}
          onJumpTo={handleJumpTo}
        />
      </aside>
    </div>
  );

  return (
    <div className="app-shell">
      {showIntro && <SplashIntro onEnter={() => setShowIntro(false)} />}

      <TopBar
        totalCostDivine={item.totalCostDivine}
        currentStep={currentIndex}
        totalSteps={snapshots.length - 1}
        canUndo={currentIndex > 0}
        currencyMode={currencyMode}
        rates={rates}
        overrideCount={Object.keys(priceOverrides).length}
        onCurrencyModeChange={setCurrencyMode}
        onOpenImport={() => setImportOpen(true)}
        onOpenPrices={() => setPricesOpen(true)}
        onReplayIntro={() => setShowIntro(true)}
        onUndo={handleUndo}
        onReset={handleResetBase}
      />

      <main className="workspace">
        {status && (
          <div
            className={`status-banner status-${status.kind}`}
            role={status.kind === "error" ? "alert" : "status"}
          >
            <span>{status.text}</span>
            <button
              type="button"
              className="status-close"
              aria-label="关闭提示"
              onClick={() => setStatus(null)}
            >
              ×
            </button>
          </div>
        )}

        <WizardWorkbench
          activePrices={activePrices}
          currencyMode={currencyMode}
          rates={rates}
          onOpenImport={() => setImportOpen(true)}
          onOpenPrices={() => setPricesOpen(true)}
          onEnterManualSandbox={handleEnterManualSandbox}
          manualSandboxNode={manualSandboxNode}
        />
      </main>

      <footer className="app-footer">
        <span>离线模拟原型 · 数据版本 1.0.1 · unverified</span>
        <span>
          不读取游戏内存，不模拟按键；所有制作操作请在游戏内手动完成。
        </span>
      </footer>

      <ImportItemModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={handleImportItem}
      />
      <PriceSettingsModal
        open={pricesOpen}
        rates={rates}
        overrides={priceOverrides}
        onClose={() => setPricesOpen(false)}
        onSave={handleSavePrices}
      />
    </div>
  );
}
