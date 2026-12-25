import {
  formatCurrencyAmount,
  type CurrencyDisplayMode,
  type CurrencyRates,
} from "../helpers";

interface TopBarProps {
  totalCostDivine: number;
  currentStep: number;
  totalSteps: number;
  canUndo: boolean;
  currencyMode: CurrencyDisplayMode;
  rates: CurrencyRates;
  overrideCount: number;
  onCurrencyModeChange: (mode: CurrencyDisplayMode) => void;
  onOpenImport: () => void;
  onOpenPrices: () => void;
  onReplayIntro: () => void;
  onUndo: () => void;
  onReset: () => void;
}

export function TopBar({
  totalCostDivine,
  currentStep,
  totalSteps,
  canUndo,
  currencyMode,
  rates,
  overrideCount,
  onCurrencyModeChange,
  onOpenImport,
  onOpenPrices,
  onReplayIntro,
  onUndo,
  onReset,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-sigil" aria-hidden="true">
          <span>✦</span>
        </div>
        <div className="brand-copy">
          <h1>POE2 1.0.1 模拟做装工坊</h1>
          <p>流放之路2 降临 · 国服词缀原型 · 纯本地概率模拟</p>
        </div>
      </div>

      <div className="topbar-meta" aria-label="数据元信息">
        <span className="meta-badge meta-version">1.0.1 正式版</span>
        <span className="meta-badge meta-unverified">unverified（原型演示数据）</span>
        <div className="currency-toggle" role="group" aria-label="计价显示切换">
          <button
            type="button"
            className={currencyMode === "divine" ? "active" : ""}
            onClick={() => onCurrencyModeChange("divine")}
          >
            神圣 (D)
          </button>
          <button
            type="button"
            className={currencyMode === "exalted" ? "active" : ""}
            onClick={() => onCurrencyModeChange("exalted")}
          >
            崇高 (Ex)
          </button>
          <button
            type="button"
            className={currencyMode === "both" ? "active" : ""}
            onClick={() => onCurrencyModeChange("both")}
          >
            双显
          </button>
        </div>
      </div>

      <div className="topbar-stats">
        <div className="cost-stat">
          <span className="cost-label">当前累计花费</span>
          <strong className="cost-value">
            {formatCurrencyAmount(totalCostDivine, currencyMode, rates)}
          </strong>
        </div>
        <div className="step-stat">
          步骤 <strong>{currentStep}</strong> / {totalSteps}
        </div>
      </div>

      <div className="topbar-actions">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onReplayIntro}
          title="重新播放开场欢迎动画"
        >
          ✨ 开场
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onOpenImport}
          title="粘贴游戏内 Ctrl+Alt+C / Ctrl+C 文本导入装备"
        >
          📋 导入装备
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onOpenPrices}
          title="设置国服神圣石/崇高石汇率与手工材料价格"
        >
          💰 物价设置{overrideCount > 0 ? ` (${overrideCount})` : ""}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onUndo}
          disabled={!canUndo}
          title="按状态历史栈回退一步"
        >
          <span aria-hidden="true">↶</span>
          撤销上一步
        </button>
        <button
          type="button"
          className="btn btn-danger-ghost"
          onClick={onReset}
          title="恢复当前底材的初始状态并清空制作记录"
        >
          <span aria-hidden="true">⟲</span>
          重置底材
        </button>
      </div>
    </header>
  );
}
