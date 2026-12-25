import { useEffect } from "react";

interface SplashIntroProps {
  onEnter: () => void;
}

export function SplashIntro({ onEnter }: SplashIntroProps) {
  useEffect(() => {
    const timer = window.setTimeout(onEnter, 2400);
    return () => window.clearTimeout(timer);
  }, [onEnter]);

  return (
    <div className="splash-overlay" role="dialog" aria-label="欢迎使用 POE2 做装助手">
      <div className="splash-backdrop-glow" aria-hidden="true" />
      <div className="splash-card">
        <div className="splash-ring" aria-hidden="true">
          <div className="splash-ring-inner">✦</div>
        </div>
        <span className="splash-eyebrow">PATH OF EXILE 2 · 1.0.1 CRAFTING ASSISTANT</span>
        <h1 className="splash-title">欢迎使用 POE2 做装助手</h1>
        <p className="splash-subtitle">
          从底材词缀定制、插槽绑定联动、起点差距分析到全流程成本复刻模拟
        </p>
        <div className="splash-progress" aria-hidden="true">
          <div className="splash-progress-bar" />
        </div>
        <button type="button" className="btn btn-primary splash-skip" onClick={onEnter}>
          立即进入工坊 →
        </button>
      </div>
    </div>
  );
}
