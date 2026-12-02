# Privacy Policy — Paraline

**Effective Date:** 2026-12-03

Paraline ("the Extension") is an open-source, Bring-Your-Own-Key (BYOK) browser extension designed for bilingual translation across web pages, video subtitles, PDF documents, and X (Twitter) post drafting.

We take your privacy seriously. **Paraline has no backend server, no user accounts, no analytics, and no telemetry.**

---

## 1. Data We Collect

**We do not collect, store, track, or sell any personal data.**

Specifically, the developer of Paraline never receives:
- Your API keys
- Your browsing history
- The web pages, videos, PDFs, or tweets you translate or compose
- Analytics, crash reports, or device identifiers

---

## 2. Local Storage Only

All configuration data is stored locally in your browser:
- **Chrome Local Storage (`chrome.storage.local`)**: Stores your BYOK model profiles (provider, base URL, model name, API key), per-scene routing preferences, target language, domain allow/block lists, and custom X composer prompts.
- **IndexedDB (`paraline_cache_v1`)**: Optionally caches translated text fragments locally in your browser to avoid duplicate API requests when scrolling or revisiting pages. You can disable caching or clear the cache at any time in the Options page.

---

## 3. Third-Party Services You Choose

Translation and tweet-drafting requests are sent **directly from your browser** to the third-party endpoint you explicitly configure:
- **Your configured BYOK AI provider** (such as Anthropic Claude, OpenAI, Google Gemini, DeepSeek, OpenRouter, a custom OpenAI-compatible relay, or a local Ollama server) — only when you actively trigger translation or X 5-direction composing, or visit a domain you manually added to the auto-translate list.
- **Google Translate Fallback (`translate.googleapis.com`)** — only if you leave the "Fallback to Google Translate" option enabled and have no active BYOK key configured (or when a BYOK request fails). You can disable this fallback at any time in Options.

Your use of any third-party AI provider is governed by that provider's own privacy policy.

---

## 4. Permissions Explanation

- `storage`: Save settings and BYOK profiles locally in your browser.
- `activeTab` & `contextMenus`: Trigger on-demand translation or open the built-in PDF reader from the context menu or toolbar.
- `host_permissions` / `optional_host_permissions`: Allow the extension service worker to send translation requests directly to your selected AI endpoints and fetch online PDFs you choose to open in the built-in PDF viewer.
- Content scripts on `http://*/*` and `https://*/*`: Enable on-demand bilingual translation and selection translation on web pages. Content scripts remain idle unless you trigger translation or add the domain to your auto-translate list.

---

## 5. Contact & Source Code

Paraline is open source. You may inspect every network request and line of code in the repository. For privacy questions, please open an issue in the project repository.

---

# 隐私政策 — Paraline

**生效日期：** 2026-12-03

Paraline 是一款开源、自带 API Key（BYOK）的浏览器扩展，用于网页双语对照翻译、视频双语字幕、PDF 双语阅读以及 X 推文多方向英文写作。

**Paraline 没有开发者自有服务器，不设账号体系，不接入任何埋点、统计或广告 SDK。**

1. **零数据收集**：开发者不会收集、存储、上传或出售你的 API Key、浏览记录、待翻译文本或推文草稿。
2. **纯本地存储**：你的 BYOK 配置保存在浏览器的 `chrome.storage.local` 中；可选的译文缓存仅保存在本地 IndexedDB 中，可随时在设置页关闭或一键清空。
3. **直连你指定的服务商**：只有在你主动触发翻译/写作，或访问你手动配置的自动翻译域名时，对应文本片段才会直接从你的浏览器发送给你自行填写的 AI 接口（Claude / OpenAI / Gemini / DeepSeek / OpenRouter / 自定义中转 / 本机 Ollama）。若未配置 API Key 且开启了免费兜底开关，会直连 Google 翻译接口（可在设置页随时关闭）。
4. **免责声明**：本扩展与 X Corp.、Google、Anthropic、OpenAI 等第三方平台无隶属关系。
