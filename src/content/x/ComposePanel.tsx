import { useState } from 'preact/hooks';
import { SUPPORTED_LANGS } from '@/core/languages';
import { xCharCount } from '@/core/parsers';
import type { ComposeDirection, ComposeVariant, TargetLang } from '@/core/types';

export interface ProfileSummary {
  id: string;
  label: string;
  provider: string;
  model: string;
  ready: boolean;
}

export interface ComposePanelProps {
  theme: 'light' | 'dim' | 'dark';
  origDraft: string;
  targetLang: TargetLang;
  directions: ComposeDirection[];
  variants: ComposeVariant[];
  profiles: ProfileSummary[];
  activeProfileId: string;
  selectedIdx: number;
  loading: boolean;
  error: string;
  showNotes: boolean;
  fromSend: boolean;
  onChangeTargetLang: (lang: TargetLang) => void;
  onChangeProfile: (profileId: string) => void;
  onGenerate: (opts: { refinement: string; regenerate: boolean }) => void;
  onPickVariant: (idx: number, text: string) => void;
  onRestoreOriginal: () => void;
  onSendOriginal: () => void;
  onCopy: (idx: number, text: string) => void;
  onClose: () => void;
}

export function ComposePanel({
  theme,
  origDraft,
  targetLang,
  directions,
  variants,
  profiles,
  activeProfileId,
  selectedIdx,
  loading,
  error,
  showNotes,
  fromSend,
  onChangeTargetLang,
  onChangeProfile,
  onGenerate,
  onPickVariant,
  onRestoreOriginal,
  onSendOriginal,
  onCopy,
  onClose,
}: ComposePanelProps) {
  const [refinement, setRefinement] = useState('');

  return (
    <div class="plx-panel" data-theme={theme}>
      <div class="plx-head">
        <div class="plx-title">
          <span class="plx-badge">Paraline · 5 选写作</span>
          <select
            class="plx-prof"
            value={targetLang}
            title="切换输出目标语言（20 种全语种）"
            onChange={(e) => onChangeTargetLang((e.target as HTMLSelectElement).value as TargetLang)}
          >
            {SUPPORTED_LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                → {l.native}
              </option>
            ))}
          </select>
          {profiles.length > 0 && (
            <select
              class="plx-prof"
              value={activeProfileId}
              title="切换 BYOK 模型配置"
              onChange={(e) => onChangeProfile((e.target as HTMLSelectElement).value)}
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.ready ? p.label : `${p.label}（未填 Key）`}
                </option>
              ))}
            </select>
          )}
        </div>

        <div class="plx-actions">
          {selectedIdx >= 0 && (
            <button type="button" class="plx-btn plx-btn-orig" onClick={onRestoreOriginal}>
              恢复原稿
            </button>
          )}
          <button
            type="button"
            class="plx-btn"
            disabled={loading}
            onClick={() => onGenerate({ refinement: refinement.trim(), regenerate: true })}
          >
            {loading ? '生成中…' : '换一批'}
          </button>
          {fromSend && (
            <button type="button" class="plx-btn plx-btn-sendzh" onClick={onSendOriginal}>
              原样发送
            </button>
          )}
          <button type="button" class="plx-close" title="关闭面板 (Esc)" onClick={onClose}>
            ×
          </button>
        </div>
      </div>

      <div class="plx-draft">
        <b>原稿：</b>
        {origDraft}
      </div>

      <div class="plx-refine">
        <input
          type="text"
          value={refinement}
          placeholder="微调要求（可选）：如「更短」「语气更犀利」「不要用 emoji」… 回车重生成"
          onInput={(e) => setRefinement((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter' && !(e as KeyboardEvent).isComposing) {
              e.preventDefault();
              onGenerate({ refinement: refinement.trim(), regenerate: false });
            }
          }}
        />
        <button
          type="button"
          class="plx-btn"
          disabled={loading}
          onClick={() => onGenerate({ refinement: refinement.trim(), regenerate: false })}
        >
          按要求重译
        </button>
      </div>

      {error && <div class="plx-err">{error}</div>}

      <div class="plx-list">
        {directions.map((d, i) => {
          const v = variants[i] || { note: '', text: '', done: false };
          const hasText = Boolean(v.text && v.text.trim());
          const count = hasText ? xCharCount(v.text) : 0;

          return (
            <div
              key={d.id}
              role="button"
              tabIndex={hasText ? 0 : -1}
              class={`plx-card ${selectedIdx === i ? 'sel' : ''} ${!hasText && loading ? 'loading' : ''}`}
              onClick={() => hasText && onPickVariant(i, v.text)}
              onKeyDown={(e) => {
                if (hasText && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onPickVariant(i, v.text);
                }
              }}
            >
              <div class="plx-card-top">
                <div class="plx-tag">
                  <span class="plx-num">{i + 1}</span>
                  <span>{d.name}</span>
                  <span class="plx-en">{d.enName}</span>
                </div>
                <div class="plx-meta">
                  {selectedIdx === i && <span class="plx-picked">✓ 已填入</span>}
                  {hasText ? (
                    <>
                      <span class={`plx-cnt ${count > 280 ? 'over' : count > 240 ? 'warn' : ''}`}>
                        {count > 280 ? `${count}/280 长推` : `${count}/280`}
                      </span>
                      <button
                        type="button"
                        class="plx-copy"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopy(i, v.text);
                        }}
                      >
                        复制
                      </button>
                    </>
                  ) : loading ? (
                    <span class="plx-cnt">思考中…</span>
                  ) : null}
                </div>
              </div>

              {hasText ? (
                <>
                  <div class="plx-body">{v.text}</div>
                  {showNotes && v.note && <div class="plx-note">语气：{v.note}</div>}
                </>
              ) : loading ? (
                <>
                  <div class="plx-skel" />
                  <div class="plx-skel short" />
                </>
              ) : (
                <div class="plx-note">{error ? '未生成' : '暂无内容，可点「换一批」重试'}</div>
              )}
            </div>
          );
        })}
      </div>

      <div class="plx-foot">
        <span>
          {selectedIdx >= 0
            ? '已填入输入框 · 可自由微调后点击 X 原生发送按钮'
            : '点击任一方向直接填入输入框 · 微调后再发送'}
        </span>
        <span>Esc 关闭 · Alt+E 唤起</span>
      </div>
    </div>
  );
}

export const COMPOSE_PANEL_CSS = `
  .plx-panel {
    --bg: #ffffff;
    --bg-sub: #f8fafc;
    --bg-card: #ffffff;
    --bg-hover: #eef2ff;
    --border: #e2e8f0;
    --text: #0f172a;
    --muted: #64748b;
    --accent: #4f46e5;
    margin: 10px 0 8px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.12);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    overflow: hidden;
  }
  .plx-panel[data-theme="dim"] {
    --bg: #15202b;
    --bg-sub: #1e2732;
    --bg-card: #192734;
    --bg-hover: #22303c;
    --border: #38444d;
    --text: #f7f9f9;
    --muted: #8b98a5;
    --accent: #6366f1;
  }
  .plx-panel[data-theme="dark"] {
    --bg: #000000;
    --bg-sub: #16181c;
    --bg-card: #0b0d10;
    --bg-hover: #1d1f23;
    --border: #2f3336;
    --text: #e7e9ea;
    --muted: #71767b;
    --accent: #818cf8;
  }
  .plx-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px;
    background: var(--bg-sub);
    border-bottom: 1px solid var(--border);
    flex-wrap: wrap;
  }
  .plx-title {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .plx-badge {
    font-size: 12px;
    font-weight: 700;
    padding: 3px 9px;
    border-radius: 999px;
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    color: #fff;
  }
  .plx-prof {
    font-size: 12px;
    padding: 3px 8px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--text);
    max-width: 190px;
  }
  .plx-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .plx-btn {
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--text);
    border-radius: 8px;
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .plx-btn:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }
  .plx-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .plx-btn-sendzh {
    border-color: rgba(245, 158, 11, 0.5);
    color: #d97706;
  }
  .plx-close {
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 18px;
    line-height: 1;
    cursor: pointer;
    padding: 2px 6px;
  }
  .plx-draft {
    padding: 8px 12px;
    font-size: 12.5px;
    color: var(--muted);
    border-bottom: 1px solid var(--border);
    white-space: pre-wrap;
    max-height: 76px;
    overflow-y: auto;
  }
  .plx-refine {
    display: flex;
    gap: 6px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--border);
  }
  .plx-refine input {
    flex: 1;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-sub);
    color: var(--text);
    padding: 6px 10px;
    font-size: 12.5px;
    outline: none;
  }
  .plx-refine input:focus {
    border-color: var(--accent);
  }
  .plx-err {
    margin: 8px 12px 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(239, 68, 68, 0.12);
    color: #ef4444;
    font-size: 12.5px;
  }
  .plx-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    max-height: 410px;
    overflow-y: auto;
  }
  .plx-card {
    border: 1px solid var(--border);
    background: var(--bg-card);
    border-radius: 10px;
    padding: 9px 11px;
    cursor: pointer;
    transition: border-color 0.14s ease, background 0.14s ease;
  }
  .plx-card:hover {
    border-color: var(--accent);
    background: var(--bg-hover);
  }
  .plx-card.sel {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .plx-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }
  .plx-tag {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12.5px;
    font-weight: 700;
  }
  .plx-num {
    width: 18px;
    height: 18px;
    border-radius: 999px;
    background: var(--accent);
    color: #fff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
  }
  .plx-en {
    font-size: 11.5px;
    font-weight: 500;
    color: var(--muted);
  }
  .plx-meta {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .plx-picked {
    font-size: 11.5px;
    font-weight: 700;
    color: #10b981;
  }
  .plx-cnt {
    font-size: 11.5px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .plx-cnt.warn { color: #f59e0b; }
  .plx-cnt.over { color: #ef4444; font-weight: 700; }
  .plx-copy {
    border: 1px solid var(--border);
    background: var(--bg-sub);
    color: var(--text);
    border-radius: 6px;
    padding: 2px 7px;
    font-size: 11.5px;
    cursor: pointer;
  }
  .plx-copy:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .plx-body {
    font-size: 14px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .plx-note {
    margin-top: 5px;
    font-size: 11.5px;
    color: var(--muted);
  }
  .plx-skel {
    height: 12px;
    border-radius: 6px;
    background: var(--border);
    opacity: 0.6;
    margin-top: 6px;
    animation: plx-pulse 1.2s ease-in-out infinite;
  }
  .plx-skel.short { width: 58%; }
  @keyframes plx-pulse {
    0%, 100% { opacity: 0.35; }
    50% { opacity: 0.75; }
  }
  .plx-foot {
    display: flex;
    justify-content: space-between;
    padding: 7px 12px;
    font-size: 11.5px;
    color: var(--muted);
    background: var(--bg-sub);
    border-top: 1px solid var(--border);
  }
`;
