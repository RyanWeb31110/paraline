<div align="center">

<img src="./docs/assets/github-social-1280x640.png" alt="Paraline — AI Read & Write" width="760" />

# Paraline — AI Read & Write

**Open-source, own-API-key AI bilingual translator & 5-style multilingual writer for Chrome & Edge.**  
Zero subscriptions · Zero backend servers · 20+ languages · Native Gemini / Claude / OpenAI / Ollama

[![License: MIT](https://img.shields.io/badge/License-MIT-4f46e5.svg)](./LICENSE)
[![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-06b6d4.svg)](#installation)
[![Languages: 20+](https://img.shields.io/badge/Languages-20%2B-10b981.svg)](#features)
[![Privacy: 100% Local](https://img.shields.io/badge/Privacy-100%25%20Local-0f172a.svg)](./PRIVACY.md)

**English** | [简体中文](./README.zh-CN.md)

</div>

---

## Why Paraline?

Most translation extensions only help you **read**, lock modern AI models behind **\$10–20/month subscriptions**, and route your pages through third-party servers.

**Paraline** unifies **bilingual reading** and **5-style native writing** in one lightweight, 100% open-source extension powered directly by your own API keys (or local Ollama):

| Capability | Typical Paid Translators | Paraline (MIT Open Source) |
| :--- | :---: | :---: |
| Monthly subscription | \$8–\$20 / mo | **\$0 (Use your own API key or Ollama)** |
| Backend server / tracking | Often yes | **Zero backend, keys stay in browser** |
| Native Gemini / Claude / OpenAI / Ollama | Limited or proxied | **Native REST/SSE + 0-token auto-detect** |
| Read + 5-Style Multilingual Writing | Read-only | **Read + 5-Style Native Writer (20+ langs)** |
| X (Twitter) Tweets, Bios & Long Articles | Partial / clunky | **1-click cards + sticky scroll-translate + Draft.js composer** |
| Token-saving scroll preload & LRU cache | Basic | **1-screen scroll-settle preload + per-channel/model 64-bit LRU cache** |

---

## Features

### 1. Smart Web Bilingual Reading (`⌥T` / `Alt+T`)
- **4 Display Modes**: Bilingual Stacked, Replace Original, Replace + Hover Original Popover, and Hover-to-Translate.
- **4 Clean Visual Styles**: Minimal Borderless, Left Accent Line, Dim Original, and Dashed Underline — crisp typography with zero bulky boxes.
- **3 Scopes**: Smart Full Page (Article + Top Nav + Sidebar TOC + Footer), Main Content Only, and Force All — preserves button icons (`↗`, links) and filters screen-reader-only noise.
- **Token-Saving Scroll Scheduler**: Asymmetric 1-screen downward preload with 220ms scroll-settle debounce — rapidly scrolled-past sections are dropped before calling the API.
- **Magnetic Floating Orb**: Drag anywhere on screen; snaps & auto-tucks cleanly at the left/right edge, remembers per-site preferences, and includes selection quick-translate.

### 2. Deep X (Twitter) Read & Write Experience
- **One-Click Post & Bio Translation**: Subtle button under foreign-language posts, profile bios, and sidebar user cards. Streams a Light/Dim/Dark-adaptive card with **Hide Original**, Copy, Retry, and Collapse.
- **X Articles (Long-Form) Progressive Translation**: Frosted-glass sticky progress bar (`Scroll translate (8/36)`), scroll-on-demand 1-screen preload, Pause/Resume, Hide Original toggle, and one-click Restore.
- **Instant Auto-Restore**: Revisiting previously translated posts or articles auto-expands from local cache at **0 tokens**.
- **5-Style Native Post Composer**: Deep Draft.js bridge, weighted 280-char counter, custom Shadow-DOM dropdowns, optional send interception, and same-language reply matching.

### 3. Site-Aware 5-Style Multilingual Writer (`⌥E` / `Alt+E`, 20+ Languages)
- Draft in **any language** and stream **5 genuinely distinct native-level versions** in any of 20 global languages (English, Simplified/Traditional Chinese, Japanese, Korean, Spanish, French, German, Portuguese, Russian, Italian, Arabic, Hindi, Thai, Vietnamese, Indonesian, Turkish, Polish, Dutch, Ukrainian).
- **5 Customizable Scene Presets**: X Post, GitHub / OSS (auto-reads Issue/PR context), Reddit / HN / Product Hunt, Gmail / Outlook / LinkedIn, and General Writing.
- **Distraction-Free Whitelist Scope**: Auto-hint pill only appears in multiline prose editors (`<textarea>` / `contenteditable`) on whitelisted sites — never in search boxes — with one-click site mute. Press `⌥E` / `Alt+E` manually on any site anytime.

### 4. YouTube / Bilibili Subtitles & Built-in PDF Bilingual Reader
- **Video Bilingual Subtitles**: `MAIN`-world subtitle interceptor for YouTube (`timedtext`) and Bilibili (`bcc`) with fullscreen-safe bilingual overlay, playback-window prefetching, and local caching.
- **PDF.js Split-Pane Reader**: Drag-and-drop local PDFs or paste online URLs (e.g. arXiv papers) with two-column academic reading order, vertical watermark filtering, fast chunked streaming, auto-restored local cache, and Markdown export.

### 5. Native Protocols, Per-Scene Routing & Per-Channel LRU Cache
- **Native Protocols**: Google Gemini (`generateContent` / `streamGenerateContent` with thought filtering), Anthropic Claude (`messages`), OpenAI, DeepSeek, OpenRouter, custom relays, and keyless localhost Ollama.
- **Zero-Token Endpoint Auto-Detect**: Paste your Base URL + API Key to detect the native protocol and populate a searchable model combobox.
- **Per-Scene Routing**: Route Web/Video/PDF reading to fast, affordable models and 5-style writing to flagship models (plus optional free Google Translate fallback).
- **Strict Per-Channel & Per-Model 64-Bit LRU Cache**: Up to 10,000 entries in IndexedDB with hit & character-savings stats, within-batch duplicate dedup, and JSON export/import backup.
- **5 UI Languages**: English, 简体中文, 繁體中文, 日本語, 한국어.

---

## Installation

### Option 1: Chrome Web Store / Edge Add-ons *(Coming Soon)*
Install directly in one click once approved on Chrome Web Store & Edge Add-ons.

### Option 2: Download Release Zip
1. Download `paraline-v0.1.0.zip` from [GitHub Releases](../../releases) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.

### Option 3: Build from Source

```bash
git clone https://github.com/RyanWeb31110/paraline.git
cd paraline
pnpm install
pnpm run build     # Output unpacked extension to dist/
pnpm run zip       # Package release/paraline-v0.1.0.zip
pnpm run test      # Run unit tests
```

Load `dist/` via `chrome://extensions` → **Load unpacked**.

---

## Privacy & Security

Paraline has **zero backend servers, zero user accounts, and zero telemetry**. API keys stay strictly in `chrome.storage.local` and requests go directly from your browser to the AI endpoint you choose. Read the full [Privacy Policy](./PRIVACY.md).

## License

Released under the [MIT License](./LICENSE). Feel free to fork, audit, contribute, and build upon it.
