import { useMemo, useState } from "react";
import { SAMPLE_DATABASE } from "@poe2/engine";
import { SAMPLE_CLIPBOARD_ITEMS, parseItemText, type ParseItemResult } from "@poe2/parser";
import { MOD_SOURCE_LABELS, formatModText } from "../helpers";

interface ImportItemModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (result: ParseItemResult) => void;
}

export function ImportItemModal({ open, onClose, onImport }: ImportItemModalProps) {
  const [rawText, setRawText] = useState("");

  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseItemText(rawText, SAMPLE_DATABASE);
  }, [rawText]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="导入游戏装备文本">
      <div className="modal-card modal-wide">
        <div className="modal-header">
          <div>
            <span className="eyebrow">CLIPBOARD PARSER</span>
            <h3>导入游戏装备（Ctrl+Alt+C / Ctrl+C）</h3>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
        </div>

        <p className="panel-hint">
          在游戏中将鼠标悬停在装备上，按 <strong>Ctrl+Alt+C</strong>（高级复制，含 T 阶与来源）或{" "}
          <strong>Ctrl+C</strong> 后粘贴到下方。本工具绝不读取内存或模拟按键。
        </p>

        <div className="sample-btn-row">
          <span>快捷填入示范文本：</span>
          {SAMPLE_CLIPBOARD_ITEMS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setRawText(sample.text)}
              title={sample.descriptionCn}
            >
              {sample.titleCn}
            </button>
          ))}
          {rawText && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setRawText("")}
            >
              清空
            </button>
          )}
        </div>

        <textarea
          className="import-textarea"
          rows={9}
          placeholder="在此粘贴游戏内复制的装备文本（支持国服简体、繁体与英文）..."
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />

        {parsed && !parsed.ok && (
          <div className="warning-box">{parsed.error ?? "解析失败，请检查文本格式。"}</div>
        )}

        {parsed && parsed.ok && parsed.item && (
          <div className="parse-preview">
            <div className="parse-preview-head">
              <span
                className={`meta-badge ${
                  parsed.confidence === "full" ? "meta-version" : "meta-unverified"
                }`}
              >
                {parsed.isAdvancedCopy ? "Ctrl+Alt+C 高级复制" : "普通 Ctrl+C 降级"} ·{" "}
                {parsed.confidence === "full" ? "完整解析" : "部分解析"}
              </span>
              <span>
                底材：<strong>{SAMPLE_DATABASE.bases[parsed.item.baseId]?.nameCn ?? parsed.item.baseId}</strong> · ilvl{" "}
                {parsed.item.ilvl} · 品质 {parsed.item.quality}% · 孔位 {parsed.item.sockets}
                {parsed.item.corrupted ? " · 已腐化" : ""}
              </span>
            </div>

            {parsed.warnings.length > 0 && (
              <div className="warning-box">
                {parsed.warnings.map((w, idx) => (
                  <div key={idx}>• {w}</div>
                ))}
              </div>
            )}

            <div className="parse-mods-list">
              <h4>已识别词缀（{parsed.matchedMods.length} 条）</h4>
              {parsed.matchedMods.length === 0 ? (
                <p className="mod-empty">未识别到显式词缀（可作为空白底导入）</p>
              ) : (
                <ul>
                  {parsed.matchedMods.map((m, idx) => (
                    <li key={idx}>
                      <span className={`side-pill side-${m.side}`}>
                        {m.side === "prefix" ? "前" : "后"}
                      </span>
                      <strong>{formatModText(m.matchedMod)}</strong>
                      <span className="tier-badge">T{m.modelTier}</span>
                      <span className="source-tag">{MOD_SOURCE_LABELS[m.source]}</span>
                      {m.tierMismatchNote && (
                        <small className="mismatch-note">{m.tierMismatchNote}</small>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {parsed.unmatchedLines.length > 0 && (
                <div className="unmatched-box">
                  <h5>未匹配词缀（{parsed.unmatchedLines.length} 条，已跳过）</h5>
                  <ul>
                    {parsed.unmatchedLines.map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!parsed?.ok || !parsed.item}
            onClick={() => {
              if (parsed?.ok && parsed.item) {
                onImport(parsed);
                onClose();
              }
            }}
          >
            导入到做装台
          </button>
        </div>
      </div>
    </div>
  );
}
