import { formatDivineFixed } from "../helpers";

interface TopBarProps {
  totalCostDivine: number;
  currentStep: number;
  totalSteps: number;
  canUndo: boolean;
  onUndo: () => void;
  onReset: () => void;
}

export function TopBar({
  totalCostDivine,
  currentStep,
  totalSteps,
  canUndo,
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
        <span className="meta-badge meta-currency">计价基准：神圣石</span>
      </div>

      <div className="topbar-stats">
        <div className="cost-stat">
          <span className="cost-label">当前累计花费</span>
          <strong className="cost-value">{formatDivineFixed(totalCostDivine)}</strong>
          <span className="cost-unit">神圣石</span>
        </div>
        <div className="step-stat">
          步骤 <strong>{currentStep}</strong> / {totalSteps}
        </div>
      </div>

      <div className="topbar-actions">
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
