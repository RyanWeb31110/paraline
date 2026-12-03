# Paraline — AI Read & Write

Open-source, **own-API-key Read & Write AI Extension** for Chrome & Edge — built with **Preact + Tailwind CSS v4 + Vite + TypeScript**. Zero subscriptions, zero backend servers, 100% local privacy.

## Features

1. **Smart Web Bilingual Reading (`⌥T` / `Alt+T`)**
   - **4 Display Modes**: Bilingual Stacked, Replace Original, Replace + Hover Original Popover, and Hover-to-Translate.
   - **4 Visual Styles**: Minimal Borderless, Left Accent Line, Dim Original, and Dashed Underline.
   - **3 Scopes**: Smart Full Page (Article + Nav + TOC + Footer), Main Content Only, and Force All — preserves icons & original button structure.
   - **Smart Scroll-Settle Preload**: Asymmetric 1-screen downward preload that drops rapidly scrolled-past sections to save tokens.
   - **Per-site preference memory**, selection quick-translate bubble, custom Mac/Windows shortcuts, and a freely draggable magnetic edge-tucking floating orb.

2. **Deep X (Twitter) Integration**
   - **One-Click Post & Bio Translation**: Subtle button under foreign-language posts, profile bios, and sidebar user cards; streams a Light/Dim/Dark-adaptive card with **Hide Original**, Copy, Retry, Collapse, and instant cached auto-expand on revisit.
   - **X Articles Progressive Translation**: Frosted-glass sticky progress bar with scroll-on-demand translation, Pause/Resume, Hide Original toggle, and Restore.
   - **5-Style Native Post Composer**: Draft.js bridge, weighted 280-char counter, custom Shadow-DOM dropdowns, optional send interception, and reply-language matching.

3. **Site-Aware 5-Style Multilingual Writer (`⌥E` / `Alt+E`, 20+ Languages)**
   - Draft in **any language** and stream 5 distinct native-level versions in **any of 20 target languages**.
   - **5 Customizable Scene Presets**: X Post, GitHub / OSS (auto-reads Issue/PR context), Reddit / HN / Product Hunt, Gmail / Outlook / LinkedIn, and General Writing.
   - **Distraction-Free Whitelist Scope**: Auto-hint pill appears only in multiline writing boxes on whitelisted sites (ignores search bars), with one-click site mute — while `⌥E` / `Alt+E` remains available on any page.

4. **Video Bilingual Subtitles & Built-in PDF Bilingual Reader**
   - **YouTube & Bilibili**: `MAIN`-world subtitle interceptor with fullscreen-safe bilingual overlay, playback-window prefetching, and local caching.
   - **PDF.js Split-Pane Reader**: Drag-and-drop local PDFs or paste online URLs (e.g., arXiv papers) with two-column reading order, watermark filtering, chunked parallel streaming, auto-restored local cache, and Markdown export.

5. **Native AI Protocols & Zero-Waste Local Cache**
   - **Native Protocols**: Google Gemini (`generateContent` / `streamGenerateContent`), Anthropic Claude (`messages`), OpenAI, DeepSeek, OpenRouter, custom relays, and local Ollama — with zero-token endpoint/model auto-detection and a searchable model combobox.
   - **Per-Scene Model Routing** + optional free Google Translate fallback.
   - **Per-Channel & Per-Model 64-bit IndexedDB LRU Cache** (10,000 entries) with savings stats, within-batch dedup, and JSON export/import backup.
   - **5 UI Languages**: English, 简体中文, 繁體中文, 日本語, 한국어.

## Development & Packaging

```bash
pnpm install
pnpm run icons     # Regenerate extension PNG icons
pnpm run typecheck # TypeScript check
pnpm run build     # Build unpacked extension to dist/
pnpm run zip       # Package release/paraline-v0.1.0.zip for Chrome/Edge Web Store
pnpm run test      # Run unit tests
```

Load `dist/` in Chrome via `chrome://extensions` → **Developer mode** → **Load unpacked**.
