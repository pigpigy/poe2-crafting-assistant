import type {
  ActiveOmens,
  AppliedMod,
  AvailableActionCard,
  OmenId,
  PendingDesecration,
} from "@poe2/engine";
import {
  ACTION_CATEGORY_TABS,
  CATEGORY_LABELS,
  DEFAULT_PRICES,
  OMEN_CONFLICT_PAIRS,
  OMEN_DEFS,
  OMEN_GROUPS,
  RISK_LABELS,
  formatDivine,
  formatModRange,
  formatModText,
  formatProbability,
  getActionRiskBadges,
  type ActionCategoryFilter,
  type LockedPreview,
} from "../helpers";

interface SoulWellPanelProps {
  pending: PendingDesecration;
  candidates: AppliedMod[];
  previewError: string | null;
  rerolled: boolean;
  abyssalEchoesActive: boolean;
  hasDirection: boolean;
  effectiveModGroupIds: string[];
  onChoose: (index: number) => void;
  onStartReroll: () => void;
  onCancelReroll: () => void;
}

export function SoulWellPanel({
  pending,
  candidates,
  previewError,
  rerolled,
  abyssalEchoesActive,
  hasDirection,
  effectiveModGroupIds,
  onChoose,
  onStartReroll,
  onCancelReroll,
}: SoulWellPanelProps) {
  return (
    <section id="soul-well-panel" className="panel soul-well-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">ABYSSAL WELL</span>
          <h2>灵魂之井 · 三选一</h2>
        </div>
        <span className="count-badge">
          {pending.side === "prefix" ? "前缀" : "后缀"}深渊词
        </span>
      </div>

      <p className="panel-hint">
        装备上存在未揭示的深渊词缀。请选择一个候选；选定后占位词缀会被替换。
      </p>

      {rerolled && (
        <div className="info-box soul-well-reroll-note">
          <strong>深渊回响重骰预览</strong>
          <span>以下为重骰后的 3 个候选；选择其中一个后才会消耗回响并正式生效。</span>
        </div>
      )}

      {candidates.length === 0 ? (
        <div className="warning-box">
          {previewError ?? "当前无法生成三选一候选，请检查深渊词池与预兆状态。"}
        </div>
      ) : (
        <div className="desecration-grid">
          {candidates.map((candidate, index) => {
            const isEffective =
              hasDirection &&
              (effectiveModGroupIds.includes(candidate.modGroupId) ||
                effectiveModGroupIds.includes(candidate.modGroup));
            return (
              <button
                key={`${candidate.id}-${index}`}
                type="button"
                className={`desecration-card ${isEffective ? "effective" : ""}`}
                onClick={() => onChoose(index)}
              >
                <div className="desecration-card-head">
                  <span className="candidate-index">候选 {index + 1}</span>
                  <span
                    className={`effective-badge ${
                      hasDirection ? (isEffective ? "yes" : "no") : "neutral"
                    }`}
                  >
                    {hasDirection
                      ? isEffective
                        ? "有效词条"
                        : "非有效词条"
                      : "未设方向"}
                  </span>
                </div>
                <strong className="desecration-name">
                  {formatModText(candidate)}
                </strong>
                <div className="desecration-meta">
                  <span className="tier-badge">T{candidate.tier}</span>
                  <span>需求 {candidate.requiredLevel}</span>
                  <span>
                    数值 {candidate.value}（{formatModRange(candidate)}）
                  </span>
                </div>
                <span className="desecration-source">深渊词缀 · 点击选定</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="soul-well-actions">
        {pending.rerollUsed ? (
          <span className="muted-small">
            本次灵魂之井已使用过深渊回响重骰。
          </span>
        ) : rerolled ? (
          <>
            <span className="info-pill">
              已重骰 · 选择候选后消耗深渊回响
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={onCancelReroll}
            >
              取消重骰
            </button>
          </>
        ) : abyssalEchoesActive ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onStartReroll}
          >
            <span aria-hidden="true">↻</span>
            使用深渊回响重骰一次
          </button>
        ) : (
          <span className="muted-small">
            开启「深渊回响」预兆后可重骰一次；当前显示原始候选。
          </span>
        )}
      </div>
    </section>
  );
}

interface HinekoraPanelProps {
  selectedCard: AvailableActionCard | null;
  lockedPreview: LockedPreview | null;
  anointRequired: boolean;
  onPreview: () => void;
  onConfirm: () => void;
  onResetWithDivine: () => void;
}

export function HinekoraPanel({
  selectedCard,
  lockedPreview,
  anointRequired,
  onPreview,
  onConfirm,
  onResetWithDivine,
}: HinekoraPanelProps) {
  return (
    <section className="panel hinekora-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">HINEKORA LOCK</span>
          <h2>发辫预示 · 预览确认</h2>
        </div>
        <span className="lock-status-badge">已锁定</span>
      </div>

      <p className="panel-hint">
        发辫已锁定下一手确定性结果。先预览，再决定确认执行或用神圣石重置锁定。
      </p>

      {!selectedCard ? (
        <div className="empty-inline">请先在下方选择一张可用通货卡片。</div>
      ) : selectedCard.action.type === "divine" ? (
        <div className="info-box">
          当前选中的是「神圣石」：它会直接清除发辫锁定并重掷数值，不支持预览。
        </div>
      ) : (
        <div className="hinekora-preview-controls">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onPreview}
            disabled={anointRequired}
            title={
              anointRequired ? "请先填写涂油核心天赋名称" : undefined
            }
          >
            <span aria-hidden="true">✦</span>
            发辫预示·预览下一手结果
          </button>
          {anointRequired && (
            <span className="muted-small">
              请先填写涂油核心天赋名称。
            </span>
          )}
        </div>
      )}

      {lockedPreview && (
        <div className="locked-preview-result">
          <div className="locked-preview-head">
            <div>
              <span className="eyebrow">PREVIEW ONLY</span>
              <h3>下一手预览结果</h3>
            </div>
            <div className="locked-preview-cost">
              <span>本步费用</span>
              <strong>
                {formatDivine(lockedPreview.outcome.stepCostDivine)} 神圣石
              </strong>
            </div>
          </div>

          <p className="locked-preview-subtitle">
            动作：{selectedCard?.titleCn ?? lockedPreview.action.type} · 尚未真正执行 · 风险：
            {RISK_LABELS[lockedPreview.outcome.riskLevel]}
          </p>

          <div className="preview-mod-grid">
            {lockedPreview.outcome.removedMods.length > 0 && (
              <div className="preview-mod-group removed">
                <h4>将被移除</h4>
                <ul>
                  {lockedPreview.outcome.removedMods.map((mod) => (
                    <li key={mod.id}>
                      <span className={`side-pill side-${mod.side}`}>
                        {mod.side === "prefix" ? "前" : "后"}
                      </span>
                      <span>{formatModText(mod)}</span>
                      <span className="tier-badge">T{mod.tier}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {lockedPreview.outcome.addedMods.length > 0 && (
              <div className="preview-mod-group added">
                <h4>将新增</h4>
                <ul>
                  {lockedPreview.outcome.addedMods.map((mod) => (
                    <li key={mod.id}>
                      <span className={`side-pill side-${mod.side}`}>
                        {mod.side === "prefix" ? "前" : "后"}
                      </span>
                      <span>{formatModText(mod)}</span>
                      <span className="tier-badge">T{mod.tier}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {lockedPreview.outcome.removedMods.length === 0 &&
              lockedPreview.outcome.addedMods.length === 0 && (
                <div className="preview-no-mods">
                  该动作不会增删词缀，具体变化见下方引擎日志。
                </div>
              )}
          </div>

          <details className="preview-logs">
            <summary>查看预览日志</summary>
            <ul>
              {lockedPreview.outcome.logs.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </details>

          <div className="locked-preview-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={onConfirm}
            >
              确认执行
            </button>
            <button
              type="button"
              className="btn btn-danger-ghost"
              onClick={onResetWithDivine}
            >
              用神圣石重置锁定
            </button>
          </div>
        </div>
      )}

      {!lockedPreview && (
        <div className="locked-preview-footer">
          <span className="muted-small">
            当前动作风险：
            {selectedCard ? RISK_LABELS[selectedCard.guide.riskLevel] : "—"}
          </span>
          <button
            type="button"
            className="btn btn-danger-ghost"
            onClick={onResetWithDivine}
          >
            用神圣石重置锁定
          </button>
        </div>
      )}
    </section>
  );
}

interface ActionCardViewProps {
  card: AvailableActionCard;
  selected: boolean;
  hasDirection: boolean;
  hasPendingDesecration: boolean;
  anointNotable: string;
  onSelect: (cardId: string) => void;
  onExecute: (card: AvailableActionCard) => void;
  onAnointNotableChange: (value: string) => void;
}

function ActionCardView({
  card,
  selected,
  hasDirection,
  hasPendingDesecration,
  anointNotable,
  onSelect,
  onExecute,
  onAnointNotableChange,
}: ActionCardViewProps) {
  const riskBadges = getActionRiskBadges(card);
  const isAnoint = card.action.type === "anoint_emotion";
  const requiresAnoint = isAnoint && anointNotable.trim().length === 0;
  const showHitProbability =
    hasDirection && card.effectiveHitProbability !== null;
  const isRevealPending =
    card.action.type === "reveal_desecrate" && hasPendingDesecration;

  const hint = isRevealPending
    ? "请在灵魂之井三选一面板中选择候选"
    : card.action.type === "socket_rune"
      ? "已选定符文，可直接镶嵌"
      : card.action.type === "vaal"
        ? "腐化后装备将被锁定"
        : card.action.type === "anoint_emotion"
          ? "填写核心天赋后执行涂油"
          : "点击执行立即推进模拟";

  return (
    <article
      className={`action-card cat-${card.category} ${
        selected ? "selected" : ""
      }`}
    >
      <button
        type="button"
        className="action-card-main"
        onClick={() => onSelect(card.id)}
      >
        <div className="action-card-head">
          <div className="action-card-title-wrap">
            <div className="action-card-badges">
              {card.isRecommended && (
                <span
                  className={`recommend-badge ${
                    hasDirection ? "gold" : "muted"
                  }`}
                >
                  {hasDirection ? "最优先推荐" : "当前阶段推荐"}
                </span>
              )}
              {riskBadges.map((badge) => (
                <span
                  key={badge.label}
                  className={`risk-badge risk-${badge.tone}`}
                >
                  {badge.label}
                </span>
              ))}
            </div>
            <h3>{card.titleCn}</h3>
            <p className="action-subtitle">{card.subtitleCn}</p>
          </div>
          <span className={`category-pill cat-${card.category}`}>
            {CATEGORY_LABELS[card.category]}
          </span>
        </div>

        <div className="action-metrics">
          <div>
            <span>单步费用</span>
            <strong>{formatDivine(card.stepCostDivine)} 神圣石</strong>
          </div>
          {showHitProbability ? (
            <div>
              <span>有效命中率</span>
              <strong
                className={
                  (card.effectiveHitProbability ?? 0) > 0
                    ? "metric-positive"
                    : "metric-zero"
                }
              >
                {formatProbability(card.effectiveHitProbability ?? 0)}
              </strong>
            </div>
          ) : (
            <div>
              <span>{card.distribution === null ? "词缀结果" : "有效命中率"}</span>
              <strong className="metric-muted">
                {card.distribution === null ? "无随机词缀" : "未设方向"}
              </strong>
            </div>
          )}
        </div>

        {(card.isRecommended || selected) && card.recommendReasonCn && (
          <p className="recommend-reason">{card.recommendReasonCn}</p>
        )}
      </button>

      {isAnoint && (
        <div className="action-card-option">
          <label htmlFor={`anoint-${card.id}`}>涂油核心天赋名称</label>
          <input
            id={`anoint-${card.id}`}
            type="text"
            value={anointNotable}
            placeholder="手动输入要涂油的核心天赋"
            onChange={(event) => onAnointNotableChange(event.target.value)}
          />
        </div>
      )}

      <div className="action-card-footer">
        <span className="action-card-hint">{hint}</span>
        <button
          type="button"
          className={`btn btn-execute ${
            card.guide.riskLevel === "destructive" ? "danger" : ""
          }`}
          onClick={() => onExecute(card)}
          disabled={requiresAnoint}
          title={requiresAnoint ? "请先填写涂油核心天赋名称" : undefined}
        >
          执行
        </button>
      </div>
    </article>
  );
}

interface ActionsPanelProps {
  available: AvailableActionCard[];
  unavailable: AvailableActionCard[];
  selectedCardId: string | null;
  activeCategory: ActionCategoryFilter;
  hasDirection: boolean;
  directionName: string | null;
  omens: ActiveOmens;
  anointNotable: string;
  itemCorrupted: boolean;
  hasPendingDesecration: boolean;
  onSelectCategory: (category: ActionCategoryFilter) => void;
  onSelectCard: (cardId: string) => void;
  onExecuteCard: (card: AvailableActionCard) => void;
  onToggleOmen: (id: OmenId) => void;
  onClearOmens: () => void;
  onAnointNotableChange: (value: string) => void;
}

export function ActionsPanel({
  available,
  unavailable,
  selectedCardId,
  activeCategory,
  hasDirection,
  directionName,
  omens,
  anointNotable,
  itemCorrupted,
  hasPendingDesecration,
  onSelectCategory,
  onSelectCard,
  onExecuteCard,
  onToggleOmen,
  onClearOmens,
  onAnointNotableChange,
}: ActionsPanelProps) {
  const activeOmenCount = Object.values(omens).filter(Boolean).length;
  const conflicts = OMEN_CONFLICT_PAIRS.filter(
    (pair) => Boolean(omens[pair.left]) && Boolean(omens[pair.right]),
  );
  const filteredAvailable =
    activeCategory === "all"
      ? available
      : available.filter((card) => card.category === activeCategory);

  const countForCategory = (category: ActionCategoryFilter): number => {
    if (category === "all") {
      return available.length;
    }
    return available.filter((card) => card.category === category).length;
  };

  return (
    <>
      <section className="panel omens-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">PRE-ACTION</span>
            <h2>预兆激活</h2>
          </div>
          <div className="panel-heading-actions">
            <span className="count-badge">{activeOmenCount} 已激活</span>
            {activeOmenCount > 0 && (
              <button
                type="button"
                className="text-btn"
                onClick={onClearOmens}
              >
                清除全部
              </button>
            )}
          </div>
        </div>

        <p className="panel-hint">
          预兆会在下一次对应通货执行时消耗；红框高亮表示已激活。
        </p>

        {conflicts.length > 0 && (
          <div className="warning-box">
            <strong>预兆冲突：</strong>
            不能同时启用
            {conflicts.map((pair) => pair.labelCn).join("、")}
            的左右旋版本，请关闭其中一个。
          </div>
        )}

        <div className="omen-groups">
          {OMEN_GROUPS.map((group) => (
            <div key={group.titleCn} className="omen-group">
              <h3>{group.titleCn}</h3>
              <div className="omen-grid">
                {group.ids.map((id) => {
                  const def = OMEN_DEFS[id];
                  const active = Boolean(omens[id]);
                  const price = DEFAULT_PRICES.prices[id] ?? 0;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`omen-toggle ${active ? "active" : ""}`}
                      aria-pressed={active}
                      onClick={() => onToggleOmen(id)}
                    >
                      <span className="omen-dot" aria-hidden="true" />
                      <span className="omen-copy">
                        <strong>{def.nameCn}</strong>
                        <small>{def.descriptionCn}</small>
                      </span>
                      <span className="omen-price">
                        {formatDivine(price)} 神圣
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel actions-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">CRAFTING ACTIONS</span>
            <h2>当前可用通货与工艺</h2>
          </div>
          <div className="panel-heading-actions">
            {hasDirection && directionName && (
              <span className="target-badge">目标：{directionName}</span>
            )}
            <span className="count-badge">{available.length} 可用</span>
          </div>
        </div>

        <div className="category-tabs" role="tablist" aria-label="通货分类">
          {ACTION_CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === tab.id}
              className={`category-tab ${
                activeCategory === tab.id ? "active" : ""
              }`}
              onClick={() => onSelectCategory(tab.id)}
            >
              {tab.labelCn}
              <span>{countForCategory(tab.id)}</span>
            </button>
          ))}
        </div>

        {available.length === 0 ? (
          <div className="empty-state">
            <strong>当前没有可用操作</strong>
            <p>
              {itemCorrupted
                ? "装备已腐化，无法继续修改。请重置底材或回到历史步骤。"
                : hasPendingDesecration
                  ? "请先在上方灵魂之井完成三选一。"
                  : "请调整底材、物等或预兆后重试。"}
            </p>
          </div>
        ) : filteredAvailable.length === 0 ? (
          <div className="empty-state">
            <strong>该分类暂无可用操作</strong>
            <p>切换到「全部」或其他分类查看当前可用通货。</p>
          </div>
        ) : (
          <div className="action-list">
            {filteredAvailable.map((card) => (
              <ActionCardView
                key={card.id}
                card={card}
                selected={selectedCardId === card.id}
                hasDirection={hasDirection}
                hasPendingDesecration={hasPendingDesecration}
                anointNotable={anointNotable}
                onSelect={onSelectCard}
                onExecute={onExecuteCard}
                onAnointNotableChange={onAnointNotableChange}
              />
            ))}
          </div>
        )}
      </section>

      <details className="panel unavailable-panel">
        <summary>
          <span>不可用操作</span>
          <span className="summary-count">{unavailable.length} 项受限</span>
        </summary>
        <p className="panel-hint">
          折叠展示当前装备状态不满足条件的动作，便于理解游戏限制。
        </p>
        {unavailable.length === 0 ? (
          <div className="empty-inline">当前没有受限操作。</div>
        ) : (
          <div className="unavailable-list">
            {unavailable.map((card) => (
              <article key={card.id} className="unavailable-item">
                <div className="unavailable-head">
                  <strong>{card.titleCn}</strong>
                  <span>{CATEGORY_LABELS[card.category]}</span>
                </div>
                <p>{card.unavailableReasonCn ?? "当前条件不满足。"}</p>
              </article>
            ))}
          </div>
        )}
      </details>
    </>
  );
}
