# Privacy Policy — Paraline

**Effective Date:** 2026-12-12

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

## 2. Local Storage

Configuration and translation caches are local to the browser. The paper library is local by default:
- **Chrome Local Storage (`chrome.storage.local`)**: Stores your AI model profiles (provider, native protocol, base URL, model ID, API key), per-scene routing preferences, target languages, per-site reading preferences, floating dock position, whitelist/blocklist domain rules, custom keyboard shortcuts, and custom 5-style writing prompts.
- **IndexedDB (`paraline_cache_v1`)**: Optionally caches translated text segments locally in your browser (isolated per API channel and model, capped at 10,000 LRU entries) along with aggregate cache-hit counts so revisiting or scrolling pages avoids redundant API calls. You can disable caching, export/import your cache as JSON, or clear it at any time in Options.

- **IndexedDB (`paraline_paper`)**: PDFs, metadata, page progress, highlights, notes, conflict copies, sync checkpoints, summaries, chat and, when caching is enabled, whole-paper jobs are stored separately from the paragraph cache. Whole-paper jobs, local conflict copies, chat and summaries are not included in sync. Removing a paper deletes these local records, not remote copies. Selected image crops are not saved in chat history.
- **Session storage (`chrome.storage.session`)**: Only when opted in, successful sync credentials can be reused within this browser session. Uncheck the option to forget them. Continuous reading mode is a local preference.

---

## 3. Third-Party Services You Choose

Translation, model-discovery, and 5-style writing requests are sent **directly from your browser** to the third-party endpoint you explicitly configure:
- **Your configured AI provider** receives requests when you actively trigger translation, model detection, writing or paper analysis, or visit a domain on your auto-translate list. Posting or replying on X never triggers a writing request.
- **Paper analysis** sends selected text, questions, recent chat context and extracted paper text (excerpts for long papers) to the configured PDF model. Image questions and extraction may include the region you select. Merely opening a PDF does not trigger a model request.
- **Manual synchronization**: WebDAV receives PDFs, metadata, reading progress, highlights and main notes. Zotero receives the selected PDF, bibliographic data, annotations and exported notes on upload. Zotero file storage may use signed storage URLs. Passwords and keys are not included in library files. Sync is optional. Choose a private server folder and use HTTPS.
- **Google Translate Fallback (`translate.googleapis.com`)** — only if you keep the "Fallback to Google Translate" option enabled and have no active API key configured (or when a configured API request fails). You can disable this fallback at any time in Options.

Your use of any third-party AI provider is governed by that provider's own privacy policy.

---

## 4. Permissions Explanation

- `storage`: Save settings, site preferences, and API profiles locally in your browser.
- `activeTab` & `contextMenus`: Trigger on-demand translation or open a PDF link in the built-in PDF reader upon explicit user action.
- `host_permissions` / `optional_host_permissions`: Access configured AI endpoints, fetch requested PDFs, and optionally access the WebDAV server, Zotero API and file storage for manual sync.
- Content scripts on `http://*/*` and `https://*/*`: Enable on-demand web page translation, selection quick-translate, and manual/whitelisted 5-style writing. No page text is transmitted unless you explicitly trigger translation/writing or manually add the domain to your auto-translate list.

---

## 5. Contact & Source Code

Paraline is open source. You may inspect every network request and line of code in the repository. For privacy questions, please open an issue in the project repository.

---

# 隐私政策 — Paraline

**生效日期：** 2026-12-12

Paraline 是一款开源、使用自有 API Key 直连的浏览器扩展，提供网页双语阅读、X 推文/长文翻译、视频双语字幕、PDF 双语阅读以及 20+ 语种 5 选母语写作功能。

**Paraline 没有开发者自有服务器，不设账号体系，不接入任何埋点、统计或广告 SDK。**

1. **零数据收集**：开发者不会收集、存储、上传或出售你的 API Key、接口地址、浏览记录、待翻译文本或写作草稿。
2. **纯本地存储**：你的模型配置、站点偏好、白名单与自定义 Prompt 仅保存在当前浏览器的 `chrome.storage.local`；可选的译文缓存（按渠道+模型隔离、上限 10,000 条 LRU）仅保存在本机 IndexedDB 中，可在设置页随时关闭、导出/导入备份或一键清空。
3. **直连你指定的服务商**：主动翻译、检测模型、唤起写作、分析论文或访问你加入自动翻译列表的域名时，浏览器直连所选服务。翻译可按设置使用 Google 兜底。X 原生发布和回复不触发写作请求。
4. **论文阅读**：PDF、书目信息、阅读进度、批注、笔记及冲突副本、概览、问答和启用缓存时的全文任务保存在本机 IndexedDB（`paraline_paper`）。仅打开不会调用模型。使用概览、解释或提问时会发送相关论文正文（长文为节选）、选段、问题和近期对话给 PDF 模型。框选提问、公式识别和表格提取会发送所选区域图片，聊天记录不保存截图。移除文献会清除上述本机文献记录，段落翻译缓存单独管理。
5. **自选同步**：手动同步 WebDAV 会传输 PDF、书目信息、进度、主笔记和批注，请使用私有 HTTPS 目录。Zotero 上传涉及所选论文、书目信息、批注和导出笔记，文件可能通过签名存储地址传输。问答、概览、冲突副本和全文任务不参与同步。默认关闭面板即忘记凭据，勾选记忆后成功连接的凭据仅保存在本次浏览器会话的 `chrome.storage.session`，取消勾选可清除。移除本地文献不删除远端副本。
6. **免责声明**：本扩展为独立开源项目，与 X Corp.、GitHub、Reddit、Google、Anthropic、OpenAI 等第三方平台无隶属关系。
