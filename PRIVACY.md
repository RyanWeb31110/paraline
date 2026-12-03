# Privacy Policy — Paraline

**Effective Date:** 2026-12-03

Paraline ("the Extension") is an open-source browser extension that connects directly to user-supplied API keys for AI bilingual reading and 5-style multilingual writing across web pages, X (Twitter), video subtitles, and PDF documents.

We take your privacy seriously. **Paraline has no developer backend server, no user accounts, no analytics, and no telemetry.**

---

## 1. Data We Collect

**We do not collect, store, track, or sell any personal data.**

Specifically, the developer of Paraline never receives:
- Your API keys or custom endpoint URLs
- Your browsing history
- The web pages, videos, PDFs, posts, or writing drafts you translate or compose
- Analytics, crash reports, or device identifiers

---

## 2. Local Storage Only

All configuration data and caches remain strictly local inside your browser:
- **Chrome Local Storage (`chrome.storage.local`)**: Stores your AI model profiles (provider, native protocol, base URL, model ID, API key), per-scene routing preferences, target languages, per-site reading preferences, floating dock position, whitelist/blocklist domain rules, custom keyboard shortcuts, and custom 5-style writing prompts.
- **IndexedDB (`paraline_cache_v1`)**: Optionally caches translated text segments locally in your browser (isolated per API channel and model, capped at 10,000 LRU entries) along with aggregate cache-hit counts so revisiting or scrolling pages avoids redundant API calls. You can disable caching, export/import your cache as JSON, or clear it at any time in Options.

---

## 3. Third-Party Services You Choose

Translation, model-discovery, and 5-style writing requests are sent **directly from your browser** to the third-party endpoint you explicitly configure:
- **Your configured AI provider** (such as Anthropic Claude, OpenAI, Google Gemini, DeepSeek, OpenRouter, a custom API relay, or a local Ollama server) — only when you actively trigger translation, model detection, or 5-style writing, or visit a domain you manually added to your auto-translate list.
- **Google Translate Fallback (`translate.googleapis.com`)** — only if you keep the "Fallback to Google Translate" option enabled and have no active API key configured (or when a configured API request fails). You can disable this fallback at any time in Options.

Your use of any third-party AI provider is governed by that provider's own privacy policy.

---

## 4. Permissions Explanation

- `storage`: Save settings, site preferences, and API profiles locally in your browser.
- `activeTab` & `contextMenus`: Trigger on-demand translation or open a PDF link in the built-in PDF reader upon explicit user action.
- `host_permissions` / `optional_host_permissions`: Allow the MV3 service worker to send streaming requests directly to your selected AI endpoints, probe model lists on endpoints you enter, and fetch online PDFs you explicitly open in the built-in PDF viewer.
- Content scripts on `http://*/*` and `https://*/*`: Enable on-demand web page translation, selection quick-translate, and manual/whitelisted 5-style writing. No page text is transmitted unless you explicitly trigger translation/writing or manually add the domain to your auto-translate list.

---

## 5. Contact & Source Code

Paraline is open source. You may inspect every network request and line of code in the repository. For privacy questions, please open an issue in the project repository.

---

# 隐私政策 — Paraline

**生效日期：** 2026-12-03

Paraline 是一款开源、使用自有 API Key 直连的浏览器扩展，提供网页双语阅读、X 推文/长文翻译、视频双语字幕、PDF 双语阅读以及 20+ 语种 5 选母语写作功能。

**Paraline 没有开发者自有服务器，不设账号体系，不接入任何埋点、统计或广告 SDK。**

1. **零数据收集**：开发者不会收集、存储、上传或出售你的 API Key、接口地址、浏览记录、待翻译文本或写作草稿。
2. **纯本地存储**：你的模型配置、站点偏好、白名单与自定义 Prompt 仅保存在当前浏览器的 `chrome.storage.local`；可选的译文缓存（按渠道+模型隔离、上限 10,000 条 LRU）仅保存在本机 IndexedDB 中，可在设置页随时关闭、导出/导入备份或一键清空。
3. **直连你指定的服务商**：只有在你主动触发翻译、检测模型列表、唤起 5 选写作，或访问你手动添加的自动翻译域名时，对应请求才会直接从你的浏览器发送给你自行配置的 AI 接口（Gemini / Claude / OpenAI / DeepSeek / OpenRouter / 自定义中转 / 本机 Ollama）。未填 Key 且开启兜底开关时，可直连免费 Google 翻译接口（可随时关闭）。
4. **免责声明**：本扩展为独立开源项目，与 X Corp.、GitHub、Reddit、Google、Anthropic、OpenAI 等第三方平台无隶属关系。
