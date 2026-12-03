# Paraline

Open-source **BYOK (Bring Your Own Key) Read & Write Bilingual Extension** for Chrome — built with **Preact + Tailwind CSS + Vite + TypeScript**.

## Why Paraline?

Most translation extensions only focus on **reading**. Paraline pairs **20+ language** BYOK bilingual reading with a **Site-Aware Multilingual 5-Direction Native Composer** built for global builders, researchers, and creators:

1. **Universal Multilingual 5-Direction Composer (`Alt+E`, 20+ Languages)**
   - Draft in **any language** and stream 5 native-level variations in **any of 20 target languages** (English, Simplified/Traditional Chinese, Japanese, Korean, Spanish, French, German, Portuguese, Russian, Italian, Arabic, Hindi, Thai, Vietnamese, Indonesian, Turkish, Polish, Dutch, Ukrainian) — switch output language on the fly right inside the panel!
   - **X / Twitter**: Deep Draft.js Fiber bridge, 5 customizable styles, weighted 280-char counter, optional send interception, and reply-language follow.
   - **GitHub**: Auto-extracts Issue/PR context — Concise Dev, Polite Maintainer, Structured Issue/RFC, Constructive Code Review, Friendly OSS.
   - **Reddit / Hacker News / Product Hunt**: Authentic Native, Sharp & Direct, Show HN Builder (zero marketing fluff), Helpful Breakdown, Discussion Starter.
   - **Gmail / Outlook / LinkedIn**: Warm & Crisp, Executive Brief, Formal & Polished, Friendly Outreach, Polite Pushback.
   - **Any Website Input**: Press `Alt+E` (or click the floating hint pill) in any `<textarea>`, `<input>`, or `[contenteditable]` — works seamlessly with React/Vue controlled inputs and rich-text editors.
2. **Web Bilingual Translation (`Alt+T`)** — Viewport lazy-loaded bilingual/replace page translation, Shadow DOM floating dock, selection quick-translate, domain rules, and IndexedDB local cache.
3. **Video Bilingual Subtitles** — `MAIN`-world subtitle interceptor for YouTube (`timedtext`) and Bilibili (`bcc`) with a fullscreen-safe bilingual overlay.
4. **PDF Bilingual Reader** — Built-in `PDF.js` split-pane reader supporting local drag-and-drop & online PDF URLs, streaming BYOK paragraph translation, and Markdown export.

## BYOK Engine & Per-Scene Model Routing

- Supports **Claude (Anthropic)**, **OpenAI**, **Gemini**, **DeepSeek**, **OpenRouter**, and any **OpenAI-compatible custom relay / local Ollama**.
- Route **Web / Video / PDF reading** to fast, low-cost models (e.g. Gemini Flash / DeepSeek) and route **5-direction English writing** to flagship models (e.g. Claude Sonnet / GPT-4o).
- Optional free **Google Translate** fallback when no API key is configured.
- 100% local — no backend server; API keys stay strictly in `chrome.storage.local`.

## Development & Packaging

```bash
pnpm install
pnpm run icons
pnpm run build     # Build unpacked extension to dist/
pnpm run zip       # Package release/paraline-v0.1.0.zip for Chrome/Edge Web Store
pnpm run test      # Run unit tests
```

Load `dist/` in Chrome via `chrome://extensions` → **Developer mode** → **Load unpacked**.
