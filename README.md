<div align="center">

<img src="./docs/assets/github-social-1280x640.png" alt="Paraline — AI Read & Write" width="760" />

# Paraline — AI Read & Write

**Open-source, own-API-key AI bilingual translator & 5-style multilingual writer for Chrome & Edge.**  
Zero subscriptions · Zero backend servers · 20+ languages · Native Gemini / Claude / OpenAI / Ollama

**English** · [简体中文](./README.zh-CN.md)

<p align="center">
  <a href="https://chromewebstore.google.com/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/nliahaoealjcajafmbnenchhlpcfmoha"><img src="https://img.shields.io/badge/Chrome_Web_Store-Install-4285F4?style=flat-square&logo=googlechrome&logoColor=white" alt="Install on Chrome Web Store" /></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/miiboaknpbggiapgejeephfimopekmfk"><img src="https://img.shields.io/badge/Edge_Add--ons-Install-0078D7?style=flat-square&logo=microsoftedge&logoColor=white" alt="Install on Microsoft Edge Add-ons" /></a>
  <a href="https://github.com/RyanWeb31110/paraline/releases/latest"><img src="https://img.shields.io/github/v/release/RyanWeb31110/paraline?style=flat-square&color=3B82F6" alt="Latest Release" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-22C55E?style=flat-square" alt="License: MIT" /></a>
  <a href="https://linux.do/"><img src="https://img.shields.io/badge/Community-LINUX%20DO-06B6D4?style=flat-square" alt="LINUX DO Community" /></a>
</p>

[Install on Chrome Web Store](https://chromewebstore.google.com/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/nliahaoealjcajafmbnenchhlpcfmoha) · [Install on Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/miiboaknpbggiapgejeephfimopekmfk) · [Download Release Zip](https://github.com/RyanWeb31110/paraline/releases/latest)

</div>

---

## Visual Showcase

| 5-Style Native Multilingual Writer on X | Smart Bilingual Web Reading (Navbars & Captions Intact) |
| :---: | :---: |
| ![5-Style Native Writer](./docs/assets/screenshots/01-5style-native-writer-1280x800.png) | ![Smart Web Bilingual Reading](./docs/assets/screenshots/02-web-bilingual-1280x800.png) |

| Reddit & Global Community Threads | X Long Articles Sticky Scroll-Translate |
| :---: | :---: |
| ![Reddit Bilingual Translation](./docs/assets/screenshots/03-reddit-bilingual-1280x800.png) | ![X Articles Scroll Translate](./docs/assets/screenshots/04-x-article-scroll-1280x800.png) |

<p align="center">
  <img src="./docs/assets/screenshots/05-pdf-reader-1280x800.png" alt="Built-in PDF Bilingual Paper Reader" width="760" />
</p>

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
| X (Twitter) Tweets, Cards, Bios & Long Articles | Partial / clunky | **1-click linked cards + sticky scroll-translate + Draft.js composer** |
| Token-saving scroll preload & LRU cache | Basic | **1-screen scroll-settle preload + per-channel/model 64-bit LRU cache** |

---

## Features

### 1. Smart Web Bilingual Reading (`⌥T` / `Alt+T`)
- **4 Display Modes**: Bilingual Stacked, Replace Original, Replace + Hover Original Popover, and Hover-to-Translate.
- **4 Clean Visual Styles**: Minimal Borderless, Left Accent Line, Dim Original, and Dashed Underline — crisp typography with zero bulky boxes.
- **3 Scopes**: Smart Full Page (Article + Top Nav + Sidebar TOC + Footer), Main Content Only, and Force All — preserves button icons (`↗`, links), filters screen-reader-only noise, and cleanly unclips CSS `line-clamp` card layouts.
- **Token-Saving Scroll Scheduler**: Asymmetric 1-screen downward preload with 220ms scroll-settle debounce — rapidly scrolled-past sections are dropped before calling the API.
- **Magnetic Floating Orb**: Drag anywhere on screen; snaps & auto-tucks cleanly at the left/right edge, remembers per-site preferences, and includes selection quick-translate.

### 2. Deep X (Twitter) Read & Write Experience
- **One-Click Post, Preview Card & Bio Translation**: Subtle button under foreign-language posts, embedded X Article preview cards (linked single-batch translation with the parent post, or standalone button when there is no foreign lead-in text), profile bios, and sidebar user cards. Streams a Light/Dim/Dark-adaptive card with **Hide Original**, Copy, Retry, and Collapse.
- **X Articles (Long-Form) Progressive Translation**: Frosted-glass sticky progress bar (`Scroll translate (8/36)`), scroll-on-demand 1-screen preload, Pause/Resume, Hide Original toggle, and one-click Restore.
- **Instant Auto-Restore**: Revisiting previously translated posts, cards, or articles auto-expands from local cache at **0 tokens**.
- **5-Style Native Post Composer & Smart `# Tags`**: Generate 5 native-level variants or context-inferred `#` hashtags (broad / niche / entity) that coexist seamlessly without jumping scroll position. Select a variant to insert it, or Restore Original to undo.
- **X Video Bilingual Subtitles (Native CC + On-Demand AI Audio Subtitles)**: Automatically translates native X CC/WebVTT captions, and adds a one-click **`🎙 AI Subs`** button on any X video (including quote tweets and HLS streams) with real-time progress bar, streaming cues, Gemini Native Audio / Whisper API support (Groq / OpenAI / SiliconFlow), and local IndexedDB caching.
- **X Reading & Creator Toolkit**: Drag-to-reorder multi-image composer uploads, impression velocity badges & Golden Reply Window leaderboard, one-click Markdown / Thread / X Article export, lossless photo & video download with live progress, clean `t.co` link expansion, and an enhanced zoom/long-image lightbox.

### 3. Site-Aware 5-Style Multilingual Writer (`⌥E` / `Alt+E`, 20+ Languages)
- Draft in **any language** and stream **5 genuinely distinct native-level versions** in any of 20 global languages (English, Simplified/Traditional Chinese, Japanese, Korean, Spanish, French, German, Portuguese, Russian, Italian, Arabic, Hindi, Thai, Vietnamese, Indonesian, Turkish, Polish, Dutch, Ukrainian).
- **5 Customizable Scene Presets**: X Post, GitHub / OSS (auto-reads Issue/PR context), Reddit / HN / Product Hunt, Gmail / Outlook / LinkedIn, and General Writing.
- **Distraction-Free Whitelist Scope**: Auto-hint pill only appears in multiline prose editors (`<textarea>` / `contenteditable`) on whitelisted sites — never in search boxes — with one-click site mute. Press `⌥E` / `Alt+E` manually on any site anytime.

### 4. YouTube / Bilibili Subtitles & Built-in PDF Bilingual Reader
- **Video Bilingual Subtitles**: `MAIN`-world subtitle interceptor for YouTube (`timedtext`) and Bilibili (`bcc`) with fullscreen-safe bilingual overlay, playback-window prefetching, and local caching.
- **Paraline Paper**: Open PDFs from arXiv, Google Scholar or OpenReview, drop files into the library or paste a URL. Switch between single-page and continuous reading, follow linked passages, translate one page or the whole paper, and export bilingual Markdown. Pause finishes the current batch. With caching enabled, reopen the same paper, language and model to resume explicitly. Clearing a job leaves the paragraph cache intact.
- **Paper assistant**: On demand, summarize, translate selections, explain and ask questions with clickable `[page:paragraph]` citations. The reader indexes selectable text locally and selects excerpts for long papers (about 48,000 characters of paper context). Select a region to ask about an image or extract LaTeX and Markdown tables using a vision-capable PDF model.
- **Local library**: PDFs, progress, highlights, comments, summaries, chat and Markdown notes are saved on this device. Formula previews work offline. Chat remains visible across language changes; follow-ups use history from the same model profile and language. Concurrent note edits retain another copy for merging. Back up before uninstalling.
- **Manual sync**: WebDAV synchronizes PDFs, metadata, progress, highlights and the main note. Missing remote files are re-uploaded. Use an existing HTTPS folder supporting strong ETags and conditional writes. Merge local note conflicts before syncing. Zotero personal library ID and API key allow importing stored PDFs and highlights or uploading a selected paper, exchanging highlights and exporting notes. No remote items are deleted. Sync credentials last while the panel is open or, optionally, for the browser session.
- **RootFlowAI**: Add a profile, select RootFlowAI (`https://us.rootflowai.com/v1`, `deepseek-v4.1-flash`), enter your key, detect models to grant site access and route PDF or X composition to the new profile. Disable Google fallback for strict provider isolation.

### 5. Native Protocols, Per-Scene Routing & Per-Channel LRU Cache
- **Native Protocols**: Google Gemini (`generateContent` / `streamGenerateContent` with thought filtering), Anthropic Claude (`messages`), OpenAI, DeepSeek, OpenRouter, custom relays, and keyless localhost Ollama.
- **Zero-Token Endpoint Auto-Detect**: Paste your Base URL + API Key to detect the native protocol and populate a searchable model combobox.
- **Per-Scene Routing**: Route Web/Video/PDF reading to fast, affordable models and 5-style writing to flagship models (plus free built-in Google Translate when no API key is configured).
- **Strict Per-Channel & Per-Model 64-Bit LRU Cache**: Up to 10,000 entries in IndexedDB with hit & character-savings stats, within-batch duplicate dedup, and JSON export/import backup.
- **5 UI Languages**: English, 简体中文, 繁體中文, 日本語, 한국어.

---

## Installation

### Option 1: One-Click Store Install *(Recommended)*
- **Chrome / Brave / Arc / Chromium**: [Install from Chrome Web Store](https://chromewebstore.google.com/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/nliahaoealjcajafmbnenchhlpcfmoha)
- **Microsoft Edge**: [Install from Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/miiboaknpbggiapgejeephfimopekmfk)

### Option 2: Download Release Zip
1. Download the latest extension ZIP from [GitHub Releases](https://github.com/RyanWeb31110/paraline/releases/latest) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.

### Option 3: Build from Source

```bash
git clone https://github.com/RyanWeb31110/paraline.git
cd paraline
pnpm install
pnpm run build     # Output unpacked extension to dist/
pnpm run zip       # Package release/paraline-v0.6.0.zip
pnpm test:extension # Playwright Chromium or CHROMIUM_PATH pointing to Chrome for Testing
pnpm run test      # Run unit tests
```

Load `dist/` via `chrome://extensions` → **Load unpacked**.

---

## Community

Thanks to the **[LINUX DO](https://linux.do/)** open-source community for inspiration, feedback, and support. Welcome to share ideas, report bugs, or open PRs!

## Privacy & Security

Paraline has **zero backend servers, zero user accounts, and zero telemetry**. API keys stay strictly in `chrome.storage.local` and requests go directly from your browser to the AI endpoint you choose. Read the full [Privacy Policy](./PRIVACY.md).

## License

Released under the [MIT License](./LICENSE). Feel free to fork, audit, contribute, and build upon it.
