# Paraline

Open-source **BYOK (Bring Your Own Key)** bilingual AI translator extension for Chrome — built with **Preact + Tailwind CSS + Vite + TypeScript**.

## 4 Core Pillars

1. **Web Bilingual Translation (`Alt+T`)** — Viewport lazy-loaded bilingual/replace page translation, Shadow DOM floating dock, selection quick-translate, domain auto-translate rules, and IndexedDB local cache.
2. **Video Bilingual Subtitles** — `MAIN`-world subtitle interceptor for YouTube (`timedtext`) and Bilibili (`bcc`) with a fullscreen-safe bilingual subtitle overlay.
3. **PDF Bilingual Reader** — Built-in `PDF.js` split-pane reader supporting local drag-and-drop & online PDF URLs, streaming BYOK paragraph translation, and Markdown export.
4. **X (Twitter) 5-Direction Tweet Composer (`Alt+E`)** — Type Chinese in any X post/reply box, stream 5 distinct native English styles (customizable prompts), refine on the fly, check X weighted char counts, and insert cleanly via Draft.js Fiber bridge.

## BYOK Engine

- Supports **Claude (Anthropic)**, **OpenAI**, **Gemini**, **DeepSeek**, **OpenRouter**, and any **OpenAI-compatible custom relay / local Ollama**.
- **Per-scene model routing**: use a fast/cheap model for Web/Video/PDF reading and a flagship model for X tweet composing.
- Optional free **Google Translate** fallback when no API key is configured.
- 100% local — no backend server; keys stay in `chrome.storage.local`.

## Development

```bash
pnpm install
pnpm run icons
pnpm run build
pnpm run test
```

Load `dist/` in Chrome via `chrome://extensions` → **Developer mode** → **Load unpacked**.
