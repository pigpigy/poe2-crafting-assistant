import { useMemo, useState } from "react";
import type { AffixSide, ModGroupDef, ModSource } from "@poe2/engine";

interface ModPickerModalProps {
  open: boolean;
  side: AffixSide;
  candidates: ModGroupDef[];
  excludedIds: Set<string>;
  onClose: () => void;
  onSelect: (group: ModGroupDef, minTier: number, preferredSource: ModSource) => void;
}

export function ModPickerModal({
  open,
  side,
  candidates,
  excludedIds,
  onClose,
  onSelect,
}: ModPickerModalProps) {
  const [keyword, setKeyword] = useState("");
  const [minTier, setMinTier] = useState(2);

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return candidates
      .filter((g) => g.side === side && !excludedIds.has(g.id))
      .filter((g) => {
        if (!q) return true;
        return (
          g.nameCn.toLowerCase().includes(q) ||
          g.tiers.some((t) => t.labelCn.toLowerCase().includes(q)) ||
          (g.requiredUnlockedPool ?? "").toLowerCase().includes(q)
        );
      });
  }, [candidates, side, excludedIds, keyword]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="搜索并添加词缀">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <span className="eyebrow">{side === "prefix" ? "PREFIX PICKER" : "SUFFIX PICKER"}</span>
            <h3>添加{side === "prefix" ? "前缀" : "后缀"}词缀</h3>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
        </div>

        <div className="picker-controls">
          <input
            type="search"
            autoFocus
            className="price-search-input"
            placeholder={`搜索${side === "prefix" ? "前缀" : "后缀"}名称或效果（如 精魂 / 抗性 / 暴击 / 保留）...`}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <label className="picker-tier-select">
            <span>期望至少：</span>
            <select value={minTier} onChange={(e) => setMinTier(Number(e.target.value))}>
              <option value={1}>仅 T1</option>
              <option value={2}>T2 及以上</option>
              <option value={3}>T3 及以上</option>
              <option value={99}>不限阶数</option>
            </select>
          </label>
        </div>

        <div className="picker-list">
          {filtered.length === 0 ? (
            <p className="mod-empty">没有匹配的可选词缀（若需灵魂词缀请先在前一步勾选「梅德维德的照料」）。</p>
          ) : (
            filtered.map((group) => {
              const bestTier = group.tiers[group.tiers.length - 1];
              const isAbyss = group.source === "desecrated";
              const isSoul = Boolean(group.requiredUnlockedPool);
              const isEssence = group.id.includes("phys_to_chaos");
              const preferredSource: ModSource = isAbyss
                ? "desecrated"
                : isEssence
                  ? "essence"
                  : "natural";

              return (
                <button
                  key={group.id}
                  type="button"
                  className="picker-row"
                  onClick={() => {
                    onSelect(group, minTier, preferredSource);
                    setKeyword("");
                    onClose();
                  }}
                >
                  <div className="picker-row-main">
                    <strong>{group.nameCn}</strong>
                    <span>{bestTier?.labelCn.replace("{value}", `${bestTier.min}-${bestTier.max}`)}</span>
                  </div>
                  <div className="picker-row-tags">
                    {isSoul && <span className="source-tag source-essence">照料解锁</span>}
                    {isAbyss && <span className="source-tag source-desecrated">深渊</span>}
                    {isEssence && <span className="source-tag source-essence">摧灭精华</span>}
                    <span className="tier-badge">{group.tiers.length} 阶</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
