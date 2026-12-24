import {
  RUNE_DEFS,
  getSideLimits,
  type ActiveOmens,
  type AppliedMod,
  type BaseItemDef,
  type CraftingDirectionDef,
  type ItemState,
  type ModGroupDef,
} from "@poe2/engine";
import {
  MOD_SOURCE_CLASSES,
  MOD_SOURCE_LABELS,
  SAMPLE_DB,
  SLOT_GROUPS,
  SLOT_OPTIONS,
  formatModRange,
  formatModText,
  type BaseConfig,
} from "../helpers";

interface ItemPanelProps {
  config: BaseConfig;
  bases: BaseItemDef[];
  directions: CraftingDirectionDef[];
  directionId: string | null;
  customModGroupIds: string[];
  availableModGroups: ModGroupDef[];
  item: ItemState;
  base: BaseItemDef;
  omens: ActiveOmens;
  whittlingTargets: AppliedMod[];
  hasErasureConflict: boolean;
  onConfigChange: (patch: Partial<BaseConfig>) => void;
  onDirectionChange: (id: string | null) => void;
  onToggleCustomMod: (id: string) => void;
  onClearCustomMods: () => void;
  onOpenImport: () => void;
}

interface ModListProps {
  title: string;
  mods: AppliedMod[];
  limit: number;
  whittlingTargetIds: Set<string>;
}

function ModList({ title, mods, limit, whittlingTargetIds }: ModListProps) {
  return (
    <div className="mod-side">
      <div className="mod-side-head">
        <h4>{title}</h4>
        <span>
          {mods.length} / {limit}
        </span>
      </div>
      {mods.length === 0 ? (
        <p className="mod-empty">暂无{title}词缀</p>
      ) : (
        <div className="mod-list">
          {mods.map((mod) => {
            const isPending = mod.revealed === false;
            const isWhittlingTarget = whittlingTargetIds.has(mod.id);
            return (
              <article
                key={mod.id}
                className={`mod-row ${isWhittlingTarget ? "whittling-target" : ""} ${
                  isPending ? "pending-mod" : ""
                }`}
              >
                <div className="mod-row-top">
                  <div className="mod-title-line">
                    <strong>{formatModText(mod)}</strong>
                    {isWhittlingTarget && (
                      <span className="whittling-badge">将被削减</span>
                    )}
                    {isPending && <span className="pending-badge">待揭示</span>}
                  </div>
                  <div className="mod-badges">
                    {!isPending && <span className="tier-badge">T{mod.tier}</span>}
                    <span className={`source-tag ${MOD_SOURCE_CLASSES[mod.source]}`}>
                      {MOD_SOURCE_LABELS[mod.source]}
                    </span>
                    {mod.originalSource && mod.originalSource !== mod.source && (
                      <span className="source-tag source-original">
                        原{MOD_SOURCE_LABELS[mod.originalSource]}
                      </span>
                    )}
                  </div>
                </div>
                {!isPending && (
                  <div className="mod-meta">
                    <span>需求等级 {mod.requiredLevel}</span>
                    <span>数值 {mod.value}</span>
                    <span>区间 {formatModRange(mod)}</span>
                    <span>权重 {mod.weight}</span>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ItemPanel({
  config,
  bases,
  directions,
  directionId,
  customModGroupIds,
  availableModGroups,
  item,
  base,
  omens,
  whittlingTargets,
  hasErasureConflict,
  onConfigChange,
  onDirectionChange,
  onToggleCustomMod,
  onClearCustomMods,
  onOpenImport,
}: ItemPanelProps) {
  const maxSockets = config.exceptional
    ? base.exceptionalMaxSockets
    : base.maxSockets;
  const activeDirection =
    directions.find((direction) => direction.id === directionId) ?? null;
  const whittlingTargetIds = new Set(whittlingTargets.map((mod) => mod.id));
  const sideLimits = getSideLimits(item, SAMPLE_DB);
  const prefixes = item.mods.filter((mod) => mod.side === "prefix");
  const suffixes = item.mods.filter((mod) => mod.side === "suffix");
  const socketedRunes = item.socketedRunes ?? [];
  const qualityCap = item.qualityCap > 0 ? item.qualityCap : 20;
  const rarityClass = item.corrupted ? "corrupted" : item.rarity;
  const rarityLabel = item.corrupted
    ? "腐化"
    : item.rarity === "normal"
      ? "普通（白）"
      : item.rarity === "magic"
        ? "魔法（蓝）"
        : "稀有（金）";

  return (
    <>
      <section className="panel config-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">BASE &amp; TARGET</span>
            <h2>底材配置</h2>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onOpenImport}
            title="从游戏内 Ctrl+Alt+C 剪贴板导入"
          >
            📋 粘贴游戏装备
          </button>
        </div>

        <div className="slot-groups" role="tablist" aria-label="装备部位">
          {SLOT_GROUPS.map((group) => (
            <div key={group.id} className="slot-group-row">
              <span className="slot-group-label">{group.labelCn}</span>
              <div className="slot-tabs">
                {SLOT_OPTIONS.filter((opt) => opt.group === group.id).map((option) => (
                  <button
                    key={option.slot}
                    type="button"
                    role="tab"
                    aria-selected={config.slot === option.slot}
                    className={`slot-tab ${config.slot === option.slot ? "active" : ""}`}
                    onClick={() => onConfigChange({ slot: option.slot })}
                  >
                    <span className="slot-glyph" aria-hidden="true">
                      {option.glyph}
                    </span>
                    {option.labelCn}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <label className="field">
          <span className="field-label">底材</span>
          <select
            value={config.baseId}
            onChange={(event) => onConfigChange({ baseId: event.target.value })}
          >
            {bases.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.nameCn} · {candidate.slotNameCn}
              </option>
            ))}
          </select>
        </label>

        <div className="implicit-box">
          <span className="implicit-label">固有属性</span>
          <p>{base.implicitTextCn}</p>
        </div>

        <div className="field">
          <div className="field-label-row">
            <span className="field-label">物品等级 ilvl</span>
            <strong className="field-value">{config.ilvl}</strong>
          </div>
          <div className="range-row">
            <input
              type="range"
              min={1}
              max={86}
              value={config.ilvl}
              aria-label="物品等级滑块"
              onChange={(event) =>
                onConfigChange({ ilvl: Number(event.target.value) })
              }
            />
            <input
              type="number"
              min={1}
              max={86}
              value={config.ilvl}
              aria-label="物品等级数字输入"
              className="number-input"
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isFinite(value)) {
                  onConfigChange({
                    ilvl: Math.max(1, Math.min(86, Math.round(value))),
                  });
                }
              }}
            />
          </div>
          <p className="field-hint">物等决定可出现的词缀阶数；调整后词缀池与概率即时重算。</p>
        </div>

        <div className="two-col-fields">
          <label className="field">
            <span className="field-label">初始孔数</span>
            <select
              value={config.sockets}
              onChange={(event) =>
                onConfigChange({ sockets: Number(event.target.value) })
              }
            >
              {Array.from({ length: maxSockets + 1 }, (_, index) => (
                <option key={index} value={index}>
                  {index} 孔
                </option>
              ))}
            </select>
          </label>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={config.exceptional}
              onChange={(event) =>
                onConfigChange({ exceptional: event.target.checked })
              }
            />
            <span>
              <strong>卓越底材</strong>
              <small>额外孔（上限 {base.exceptionalMaxSockets}）</small>
            </span>
          </label>
        </div>

        <div className="section-rule" />

        <div className="field">
          <div className="field-label-row">
            <span className="field-label">做装方向（可选）</span>
            <span className="muted-small">选中后概率按有效词条汇总</span>
          </div>
          <select
            value={directionId ?? ""}
            onChange={(event) =>
              onDirectionChange(event.target.value || null)
            }
          >
            <option value="">不限方向（列出全部词缀与结果）</option>
            {directions.map((direction) => (
              <option key={direction.id} value={direction.id}>
                {direction.nameCn}
              </option>
            ))}
          </select>
          <div className="direction-buttons">
            <button
              type="button"
              className={`direction-btn ${directionId === null ? "active" : ""}`}
              onClick={() => onDirectionChange(null)}
            >
              不限方向
            </button>
            {directions.map((direction) => (
              <button
                key={direction.id}
                type="button"
                className={`direction-btn ${
                  directionId === direction.id ? "active" : ""
                }`}
                onClick={() => onDirectionChange(direction.id)}
              >
                {direction.nameCn}
              </button>
            ))}
          </div>
          {activeDirection && (
            <p className="direction-desc">{activeDirection.descriptionCn}</p>
          )}
        </div>

        <details className="custom-mods">
          <summary>
            <span>自定义有效词条</span>
            <span className="summary-count">{customModGroupIds.length} 已选</span>
          </summary>
          <div className="custom-mods-toolbar">
            <span className="muted-small">从当前底材与物等可用词缀组中多选</span>
            {customModGroupIds.length > 0 && (
              <button
                type="button"
                className="text-btn"
                onClick={onClearCustomMods}
              >
                清空
              </button>
            )}
          </div>
          <div className="custom-mod-list">
            {availableModGroups.map((group) => {
              const selected = customModGroupIds.includes(group.id);
              return (
                <button
                  key={group.id}
                  type="button"
                  aria-pressed={selected}
                  className={`mod-chip side-${group.side} ${
                    selected ? "selected" : ""
                  }`}
                  onClick={() => onToggleCustomMod(group.id)}
                >
                  <span className="chip-side">
                    {group.side === "prefix" ? "前" : "后"}
                  </span>
                  {group.nameCn}
                </button>
              );
            })}
          </div>
        </details>
      </section>

      <section className="panel item-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">LIVE ITEM</span>
            <h2>实时装备属性</h2>
          </div>
          <span className="panel-note">随每次模拟即时刷新</span>
        </div>

        <article className={`item-card rarity-${rarityClass}`}>
          <div className="item-card-header">
            <div>
              <span className="item-kicker">{base.slotNameCn}</span>
              <h3>{base.nameCn}</h3>
            </div>
            <span className={`rarity-badge rarity-${rarityClass}`}>
              {rarityLabel}
            </span>
          </div>

          <p className="item-implicit">
            <span>固有</span>
            {base.implicitTextCn}
          </p>

          <div className="item-stat-grid">
            <div>
              <span>物品等级</span>
              <strong>ilvl {item.ilvl}</strong>
            </div>
            <div>
              <span>品质</span>
              <strong>
                {item.quality} / {qualityCap}%
              </strong>
            </div>
            <div>
              <span>孔位</span>
              <strong>
                {item.sockets} / {item.maxSockets}
              </strong>
            </div>
            <div>
              <span>底材类型</span>
              <strong>{item.exceptional ? "卓越底材" : "普通底材"}</strong>
            </div>
          </div>

          <div className="socket-row">
            <div
              className="socket-dots"
              aria-label={`${item.sockets} 个插槽，已镶嵌 ${socketedRunes.length} 个符文`}
            >
              {item.sockets === 0 ? (
                <span className="muted-small">未开孔</span>
              ) : (
                Array.from({ length: item.sockets }, (_, index) => (
                  <span
                    key={index}
                    className={`socket-dot ${
                      index < socketedRunes.length ? "filled" : ""
                    }`}
                  >
                    {index < socketedRunes.length ? "✦" : ""}
                  </span>
                ))
              )}
            </div>
            <span className="socket-summary">
              已镶 {socketedRunes.length} / {item.sockets}
            </span>
          </div>

          {socketedRunes.length > 0 && (
            <ul className="rune-list">
              {socketedRunes.map((runeId, index) => {
                const rune = RUNE_DEFS[runeId];
                return (
                  <li key={`${runeId}-${index}`}>
                    <span className="rune-mark" aria-hidden="true">
                      ✦
                    </span>
                    <span>
                      <strong>{rune?.nameCn ?? runeId}</strong>
                      <small>{rune?.effectCn ?? "符文效果待核实"}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {(base.slot === "amulet" || item.anointedNotable) && (
            <div className="anoint-row">
              <span>项链涂油</span>
              <strong>{item.anointedNotable ?? "未涂油"}</strong>
            </div>
          )}

          {omens.whittling && (
            <div
              className={`whittling-banner ${
                whittlingTargets.length > 0 ? "has-targets" : "no-targets"
              }`}
            >
              <span className="whittling-icon" aria-hidden="true">
                ⚠
              </span>
              <div>
                <strong>削减预兆已激活</strong>
                {whittlingTargets.length > 0 ? (
                  <p>
                    下一手混沌石将删除：
                    {whittlingTargets.map((mod) => formatModText(mod)).join("、")}
                  </p>
                ) : hasErasureConflict ? (
                  <p>左旋与右旋擦除同时启用，预兆冲突，无法确定削减目标。</p>
                ) : (
                  <p>当前没有可被削减的非破裂词缀。</p>
                )}
              </div>
            </div>
          )}

          {item.hinekoraLock && (
            <div className="lock-banner">
              <span className="lock-icon" aria-hidden="true">
                ✦
              </span>
              <div>
                <strong>发辫预示已锁定</strong>
                <p>下一手结果已固定；请在中间栏预览后再确认执行。</p>
              </div>
            </div>
          )}

          <div className="affix-groups">
            <ModList
              title="前缀"
              mods={prefixes}
              limit={sideLimits.prefix}
              whittlingTargetIds={whittlingTargetIds}
            />
            <ModList
              title="后缀"
              mods={suffixes}
              limit={sideLimits.suffix}
              whittlingTargetIds={whittlingTargetIds}
            />
          </div>
        </article>
      </section>
    </>
  );
}
