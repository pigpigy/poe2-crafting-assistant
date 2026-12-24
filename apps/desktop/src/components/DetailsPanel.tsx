import type { ActionDistribution, AvailableActionCard } from "@poe2/engine";
import {
  CATEGORY_LABELS,
  RISK_LABELS,
  VERIFICATION_LABELS,
  formatDivine,
  formatNumber,
  formatProbability,
  formatTime,
  getActionRiskBadges,
  summarizeOutcome,
  type HistorySnapshot,
} from "../helpers";

type ModGroupDistribution = ActionDistribution["groupedByMod"][number];

interface ModGroupDetailsProps {
  group: ModGroupDistribution;
  effective?: boolean;
}

function ModGroupDetails({ group, effective = false }: ModGroupDetailsProps) {
  const width = Math.max(2, Math.min(100, group.totalProbability * 100));
  return (
    <details className={`mod-group ${effective ? "effective" : ""}`}>
      <summary>
        <div className="mod-group-main">
          <span className={`side-pill side-${group.side}`}>
            {group.side === "prefix" ? "前" : "后"}
          </span>
          <div>
            <strong>{group.modGroupNameCn}</strong>
            <small>
              最佳 T{group.bestTier} · {group.tiers.length} 个阶数
            </small>
          </div>
        </div>
        <div className="mod-group-prob">
          <strong>{formatProbability(group.totalProbability)}</strong>
          <span className="prob-bar" aria-hidden="true">
            <i style={{ width: `${width}%` }} />
          </span>
        </div>
      </summary>
      <div className="mod-tier-table-wrap">
        <p className="tier-template">
          效果模板：{group.tiers[0]?.labelCn ?? "—"}
        </p>
        <table className="mod-tier-table">
          <thead>
            <tr>
              <th>T 阶</th>
              <th>需求等级</th>
              <th>数值区间</th>
              <th>权重</th>
              <th>概率</th>
            </tr>
          </thead>
          <tbody>
            {group.tiers.map((tier) => (
              <tr key={tier.tierId}>
                <td>
                  <span className="tier-badge">T{tier.tier}</span>
                </td>
                <td>{tier.requiredLevel}</td>
                <td>
                  {tier.min === tier.max
                    ? tier.min
                    : `${tier.min}–${tier.max}`}
                </td>
                <td>{formatNumber(tier.weight, 2)}</td>
                <td>{formatProbability(tier.probability)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

interface DetailsPanelProps {
  selectedCard: AvailableActionCard | null;
  hasDirection: boolean;
  directionName: string | null;
  anointNotable: string;
  snapshots: HistorySnapshot[];
  currentIndex: number;
  onJumpTo: (index: number) => void;
}

export function DetailsPanel({
  selectedCard,
  hasDirection,
  directionName,
  anointNotable,
  snapshots,
  currentIndex,
  onJumpTo,
}: DetailsPanelProps) {
  const distribution = selectedCard?.distribution ?? null;
  const effectiveGroups =
    distribution?.groupedByMod.filter((group) => group.isEffective) ?? [];
  const otherGroups =
    distribution?.groupedByMod.filter((group) => !group.isEffective) ?? [];
  const effectiveHitProbability = distribution?.effectiveHitProbability ?? 0;
  const expectedAttempts =
    effectiveHitProbability > 0
      ? formatNumber(1 / effectiveHitProbability, 2)
      : "∞";
  const guide = selectedCard?.guide ?? null;
  const guideEffect =
    selectedCard?.action.type === "anoint_emotion" && anointNotable.trim()
      ? (guide?.effectCn ?? "").replace("待选择核心天赋", anointNotable.trim())
      : (guide?.effectCn ?? "");
  const riskBadges = selectedCard ? getActionRiskBadges(selectedCard) : [];
  const actionCount = snapshots.length - 1;

  return (
    <>
      <section className="panel odds-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">WEIGHTED ODDS</span>
            <h2>加权词缀概率明细</h2>
          </div>
          {selectedCard && (
            <span className="count-badge">
              {CATEGORY_LABELS[selectedCard.category]}
            </span>
          )}
        </div>

        {!selectedCard ? (
          <div className="empty-state">
            <strong>尚未选择通货</strong>
            <p>从中间栏选择一张可用卡片后，这里会展示加权概率分布与实操指引。</p>
          </div>
        ) : (
          <>
            <div className="selected-card-summary">
              <div>
                <span className="eyebrow">SELECTED ACTION</span>
                <h3>{selectedCard.titleCn}</h3>
              </div>
              <div className="selected-card-cost">
                <span>单步费用</span>
                <strong>{formatDivine(selectedCard.stepCostDivine)} 神圣石</strong>
              </div>
            </div>
            {hasDirection && directionName && (
              <div className="target-context">当前有效目标：{directionName}</div>
            )}
            {selectedCard.recommendReasonCn && (
              <p className="selected-reason">{selectedCard.recommendReasonCn}</p>
            )}

            {hasDirection && distribution && (
              <div className="odds-summary">
                <div>
                  <span>有效词合计命中率</span>
                  <strong
                    className={
                      effectiveHitProbability > 0
                        ? "metric-positive"
                        : "metric-zero"
                    }
                  >
                    {formatProbability(effectiveHitProbability)}
                  </strong>
                </div>
                <div>
                  <span>单步费用</span>
                  <strong>{formatDivine(selectedCard.stepCostDivine)}</strong>
                  <small>神圣石</small>
                </div>
                <div>
                  <span>期望次数</span>
                  <strong>{expectedAttempts}</strong>
                  <small>次</small>
                </div>
              </div>
            )}

            {!distribution ? (
              <div className="empty-state compact">
                <strong>该动作不产生加权词缀分布</strong>
                <p>
                  剥离、神圣石、开孔、品质、符文、涂油与腐化等收尾或定向动作不会生成新的随机词缀；请查看下方操作指引。
                </p>
              </div>
            ) : (
              <>
                <div className="distribution-note">
                  <span>{distribution.noteCn}</span>
                  <small>总权重 {formatNumber(distribution.totalWeight, 2)}</small>
                </div>

                {hasDirection && (
                  <div className="odds-section effective-section">
                    <div className="odds-section-head">
                      <h3>有效词条</h3>
                      <span>
                        {effectiveGroups.length} 组 · 合计{" "}
                        {formatProbability(effectiveHitProbability)}
                      </span>
                    </div>
                    {effectiveGroups.length === 0 ? (
                      <div className="empty-inline">
                        当前动作不会产生所选有效词条（命中率 0%）。
                      </div>
                    ) : (
                      <div className="mod-group-list">
                        {effectiveGroups.map((group) => (
                          <ModGroupDetails
                            key={group.modGroupId}
                            group={group}
                            effective
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="odds-section">
                  <div className="odds-section-head">
                    <h3>
                      {hasDirection
                        ? "其余可能出现词缀"
                        : "全部可能出现词缀"}
                    </h3>
                    <span>按概率降序 · 点击展开各阶</span>
                  </div>
                  {otherGroups.length === 0 ? (
                    <div className="empty-inline">
                      没有其他可出现的词缀组。
                    </div>
                  ) : (
                    <div className="mod-group-list">
                      {otherGroups.map((group) => (
                        <ModGroupDetails
                          key={group.modGroupId}
                          group={group}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </section>

      {selectedCard && guide && (
        <section className="panel guide-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">WHERE &amp; HOW</span>
              <h2>去哪找 / 怎么操作</h2>
            </div>
            <span className="station-badge">{guide.stationNameCn}</span>
          </div>

          <div className="guide-grid">
            <div className="guide-item">
              <span className="guide-label">去哪找</span>
              <p>{guide.whereToFindCn}</p>
            </div>
            <div className="guide-item">
              <span className="guide-label">点击效果</span>
              <p>{guideEffect}</p>
            </div>
            <div className="guide-item">
              <span className="guide-label">失败后果与补救</span>
              <p>{guide.failureAndRecoveryCn}</p>
            </div>
            <div className="guide-item">
              <span className="guide-label">工艺台 / 通货类型</span>
              <p>{guide.stationNameCn}</p>
            </div>
          </div>

          {selectedCard.recommendedOmens &&
            selectedCard.recommendedOmens.length > 0 && (
              <div className="recommended-omens">
                <span className="guide-label">引擎建议预兆</span>
                <div className="tag-row">
                  {selectedCard.recommendedOmens.map((omenId) => (
                    <span key={omenId} className="omen-tag">
                      {omenId}
                    </span>
                  ))}
                </div>
              </div>
            )}

          <div className="guide-footer">
            <div className="risk-row">
              <span className="guide-label">风险等级</span>
              <span
                className={`risk-badge ${
                  guide.riskLevel === "destructive" ||
                  guide.riskLevel === "irreversible"
                    ? "risk-danger"
                    : guide.riskLevel === "safe"
                      ? "risk-neutral"
                      : "risk-warning"
                }`}
              >
                {RISK_LABELS[guide.riskLevel]}
              </span>
              {riskBadges.map((badge) => (
                <span
                  key={badge.label}
                  className={`risk-badge risk-${badge.tone}`}
                >
                  {badge.label}
                </span>
              ))}
            </div>
            <div className="verification-row">
              <span className="guide-label">验证状态</span>
              <span
                className={`verification-badge verification-${guide.verificationStatus}`}
              >
                {VERIFICATION_LABELS[guide.verificationStatus]}
              </span>
            </div>
          </div>

          {guide.verificationStatus === "unverified" && (
            <div className="unverified-note">
              原型演示数据：机制、数值与权重仍待 M1 数据清洗与实测核实；请勿作为正式交易或制作决策的唯一依据。
            </div>
          )}
        </section>
      )}

      <section className="panel history-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">CRAFTING LOG</span>
            <h2>做装操作记录</h2>
          </div>
          <span className="count-badge">{actionCount} 步操作</span>
        </div>

        <p className="panel-hint">
          按步骤倒序展示；点击任意历史节点可「回到这一步」。
        </p>

        {currentIndex < snapshots.length - 1 && (
          <div className="branch-warning">
            当前正在查看历史步骤；若执行新动作，后续分支将被替换。
          </div>
        )}

        <div className="history-list">
          {snapshots
            .map((snapshot, index) => ({ snapshot, index }))
            .reverse()
            .map(({ snapshot, index }) => {
              const isCurrent = index === currentIndex;
              const isFuture = index > currentIndex;
              return (
                <article
                  key={snapshot.id}
                  className={`history-item ${isCurrent ? "current" : ""} ${
                    isFuture ? "future" : ""
                  }`}
                >
                  <div className="history-top">
                    <div className="history-title">
                      <span className="step-number">#{index}</span>
                      <strong>{snapshot.label}</strong>
                      {isCurrent && (
                        <span className="current-badge">当前步骤</span>
                      )}
                    </div>
                    <div className="history-cost">
                      <span>
                        {snapshot.stepCostDivine > 0
                          ? `本步 -${formatDivine(snapshot.stepCostDivine)}`
                          : "初始"}
                      </span>
                      <small>
                        累计 {formatDivine(snapshot.item.totalCostDivine)} 神圣石
                      </small>
                    </div>
                  </div>

                  {snapshot.outcome && (
                    <p className="history-detail">
                      {summarizeOutcome(snapshot.outcome)}
                    </p>
                  )}

                  <div className="history-footer">
                    <time>{formatTime(snapshot.createdAt)}</time>
                    {!isCurrent && (
                      <button
                        type="button"
                        className="btn btn-small btn-secondary"
                        onClick={() => onJumpTo(index)}
                      >
                        回到这一步
                      </button>
                    )}
                  </div>

                  {snapshot.outcome && snapshot.outcome.logs.length > 0 && (
                    <details className="history-logs">
                      <summary>查看引擎日志</summary>
                      <ul>
                        {snapshot.outcome.logs.map((line, lineIndex) => (
                          <li key={lineIndex}>{line}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </article>
              );
            })}
        </div>
      </section>
    </>
  );
}
