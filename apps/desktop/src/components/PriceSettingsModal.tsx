import { useMemo, useState } from "react";
import { ACTION_NAMES_CN, RUNE_DEFS, SAMPLE_ESSENCES, SAMPLE_OMEN_DEFS } from "@poe2/engine";
import {
  DEFAULT_CURRENCY_RATES,
  DEFAULT_PRICES,
  type CurrencyRates,
} from "../helpers";

interface PriceSettingsModalProps {
  open: boolean;
  rates: CurrencyRates;
  overrides: Record<string, number>;
  onClose: () => void;
  onSave: (nextRates: CurrencyRates, nextOverrides: Record<string, number>) => void;
}

function resolvePriceLabelCn(key: string): string {
  if (key in ACTION_NAMES_CN) {
    return ACTION_NAMES_CN[key as keyof typeof ACTION_NAMES_CN];
  }
  if (key in SAMPLE_OMEN_DEFS) {
    return SAMPLE_OMEN_DEFS[key as keyof typeof SAMPLE_OMEN_DEFS].nameCn;
  }
  if (key in SAMPLE_ESSENCES) {
    return SAMPLE_ESSENCES[key]!.nameCn;
  }
  if (key in RUNE_DEFS) {
    return RUNE_DEFS[key]!.nameCn;
  }
  const customMap: Record<string, string> = {
    essence_normal: "普通精髓（基础）",
    essence_greater: "高阶精髓（基础）",
    essence_perfect: "完美精髓（基础）",
    artificer_orb: "巧匠石（开孔）",
    quality_upgrade: "品质提升耗材",
    breach_quality_cap: "裂隙精华（突破品质上限）",
    anoint_emotion: "液化情感（项链涂油）",
  };
  return customMap[key] ?? key;
}

export function PriceSettingsModal({
  open,
  rates,
  overrides,
  onClose,
  onSave,
}: PriceSettingsModalProps) {
  const [draftRates, setDraftRates] = useState<CurrencyRates>(rates);
  const [draftOverrides, setDraftOverrides] = useState<Record<string, number>>(overrides);
  const [keyword, setKeyword] = useState("");

  const entries = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return Object.keys(DEFAULT_PRICES.prices)
      .map((key) => ({
        key,
        labelCn: resolvePriceLabelCn(key),
        defaultPrice: DEFAULT_PRICES.prices[key] ?? 0,
        currentPrice:
          key in draftOverrides ? draftOverrides[key]! : (DEFAULT_PRICES.prices[key] ?? 0),
        isOverridden: key in draftOverrides,
      }))
      .filter(
        (item) =>
          !q ||
          item.labelCn.toLowerCase().includes(q) ||
          item.key.toLowerCase().includes(q),
      );
  }, [draftOverrides, keyword]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="国服手工物价与汇率设置">
      <div className="modal-card modal-wide">
        <div className="modal-header">
          <div>
            <span className="eyebrow">PRICE OVERRIDES · DIVINE BASIS</span>
            <h3>国服手工物价表与汇率折算</h3>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
        </div>

        <p className="panel-hint">
          所有计算均以<strong>神圣石（D）</strong>为基准，当前内置为 <code>manual/prototype</code> 原型价；你可以按国服当前交易行行情随时手工覆盖，修改会缓存在本地浏览器。
        </p>

        <div className="rates-bar">
          <label className="rate-field">
            <span>1 神圣石 =</span>
            <input
              type="number"
              min={1}
              step={1}
              value={draftRates.exaltedPerDivine}
              onChange={(e) =>
                setDraftRates((prev) => ({
                  ...prev,
                  exaltedPerDivine: Math.max(1, Number(e.target.value) || 1),
                }))
              }
            />
            <span>崇高石 (Ex)</span>
          </label>
          <label className="rate-field">
            <span>1 神圣石 =</span>
            <input
              type="number"
              min={1}
              step={1}
              value={draftRates.chaosPerDivine}
              onChange={(e) =>
                setDraftRates((prev) => ({
                  ...prev,
                  chaosPerDivine: Math.max(1, Number(e.target.value) || 1),
                }))
              }
            />
            <span>混沌石 (C)</span>
          </label>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setDraftRates(DEFAULT_CURRENCY_RATES);
              setDraftOverrides({});
            }}
          >
            恢复默认原型价与汇率
          </button>
        </div>

        <div className="price-search-row">
          <input
            type="search"
            className="price-search-input"
            placeholder="搜索通货、预兆、精髓或符文名称..."
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <span className="count-badge">{entries.length} 项</span>
        </div>

        <div className="price-table-scroll">
          <table className="price-edit-table">
            <thead>
              <tr>
                <th>材料名称</th>
                <th>默认价 (D)</th>
                <th>当前单价 (神圣石 D)</th>
                <th>折合崇高石</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((row) => (
                <tr key={row.key} className={row.isOverridden ? "overridden-row" : ""}>
                  <td>
                    <strong>{row.labelCn}</strong>
                    <small className="price-key-sub">{row.key}</small>
                  </td>
                  <td>{row.defaultPrice} D</td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      value={row.currentPrice}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setDraftOverrides((prev) => ({ ...prev, [row.key]: val }));
                      }}
                    />
                  </td>
                  <td>{(row.currentPrice * draftRates.exaltedPerDivine).toFixed(1)} Ex</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onSave(draftRates, draftOverrides);
              onClose();
            }}
          >
            保存物价并重算全站费用
          </button>
        </div>
      </div>
    </div>
  );
}
