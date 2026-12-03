# Paraline — Chrome Web Store / Edge Add-ons 上架素材包

将下面内容直接复制到 Chrome Web Store / Edge Add-ons 开发者后台对应栏位即可。所有文案已同步至最新版本，不含「BYOK」等生僻缩写，名称与简介长度均针对商店卡片优化（不截断）。

---

## 1. 商店基础信息（Store Listing）

### 中文版（zh_CN）
- **名称（<=45 字符）**：`Paraline — AI 双语读写`
- **短名称**：`Paraline`
- **一句话简介（<=132 字符）**：
  > 自有 API Key 的 AI 双语阅读与 5 选写作助手：支持网页、X、视频字幕与 PDF，零订阅费。
- **详细描述**：
```text
市面上的翻译插件大多只管「读」、不管「写」，还要按月买会员。Paraline 是一款开源、自有 API Key 直连的全球 AI 双语读写扩展——零订阅费、零开发者服务器，支持 20+ 种主流语言的高品质阅读与母语级写作。

一、网页智能双语阅读（⌥T / Alt+T）
- 4 种显示模式：双层对照 / 纯译文覆盖 / 覆盖+悬停看原文 / 悬停即译（极省 Token）
- 4 种克制排版样式：极简无框 / 左竖线引导 / 弱化原文 / 极细虚线，拒绝厚重色块
- 3 档翻译范围：智能全页（正文 + 导航 + 目录 + 页脚）/ 仅正文 / 强制全页，保留按钮图标与原文结构
- 按站点记忆偏好：自动记住每个网站的模式、样式与范围
- 自由拖动磁吸悬浮球：可拖到任意位置，贴近左右边缘自动半隐藏收起，不遮挡内容
- 智能滚屏省 Token：非对称预加载下一屏，快速滑过中间段落不发请求、不白烧 Token
- 支持划词快译与自定义 Mac / Windows 快捷键

二、X (Twitter) 深度读写一体
- 单条推文 & 简介一键翻译：仅在外语推文、个人简介与右侧相关人士下方显示轻量按钮；展开流式译文卡，自带「只看译文 / 显示原文」、复制、重译、收起，自动适配浅色 / 暗蓝 / 纯黑 3 套主题
- X 长文（Articles）逐段渐进翻译：顶部毛玻璃吸顶进度栏（显示已译段数），支持随滚按需续翻、随时暂停/继续、只看译文与还原原文
- 已缓存内容重访自动秒展开：刷新或重访看过的推文/长文，0 Token 瞬间展开
- 推文 5 选母语写作：工具栏一键唤起 + Draft.js 无损回填 + 加权 280 字统计 + 同语种回复自动跟随

三、全网全语种「5 选母语写作」（⌥E / Alt+E）
- 支持任意源语言 → 20 种全球主流语言（英、简中、繁中、日、韩、西、法、德、葡、俄、意、阿、印地、泰、越、印尼、土耳其、波兰、荷兰、乌克兰），面板内一键切换输出语种
- 并行流式生成 5 种母语表达风格供对比挑选，支持一句话微调重译、一键填入输入框
- 5 大场景预设全部可自定义 Prompt：X 推文 / GitHub 工程协作 / Reddit & HN & Product Hunt 社区 / Gmail & Outlook & LinkedIn 商务 / 全网通用写作
- 白名单精准防打扰：自动气泡默认仅在白名单网站的多行正文编辑框出现，彻底屏蔽搜索框，并支持悬停点 × 一键静默当前网站（白名单外仍可随时按 ⌥E / Alt+E 手动唤起）

四、视频双语字幕 & 内置 PDF 双语阅读器
- 视频双语字幕：支持 YouTube 与 Bilibili 字幕轨实时双语叠层，按进度预取不一次全翻，兼容全屏
- 内置 PDF.js 双语阅读器：拖入本地 PDF 或加载在线链接（如 arXiv 论文），支持双栏论文分栏顺序、过滤旋转水印、小批次极速流式翻译、翻页自动秒恢复缓存、一键导出 Markdown

五、自有 API Key 原生协议 & 零浪费本地缓存
- 原生支持 Gemini（原生 REST/SSE）、Anthropic Claude、OpenAI、DeepSeek、OpenRouter、自定义中转与本机 Ollama
- 自动检测接口协议与可用模型列表（0 Token 探测）+ 可搜索下拉/手输模型 ID
- 分场景模型路由：网页/字幕用高速低价模型，5 选写作单独指定旗舰模型；未填 Key 时可选免费 Google 翻译兜底
- 严格按「渠道 + 模型」隔离的 64 位本地 IndexedDB LRU 缓存（上限 10,000 条），带省字统计与 JSON 导出/导入备份
- 界面支持简体中文、繁體中文、English、日本語、한국어 5 种语言，100% 本地隐私（API Key 仅存在当前浏览器）

免责声明：本插件为独立开源项目，与 X Corp.、GitHub、Reddit、Google、Anthropic、OpenAI 等第三方平台无隶属关系。
```

---

### English Version (en)
- **Name (<=45 chars)**: `Paraline — AI Read & Write`
- **Short Name**: `Paraline`
- **Summary (<=132 chars)**:
  > Own-key AI bilingual translator & 5-style writer for Web, X, YouTube & PDF. Zero subscription.
- **Description**:
```text
Most translation extensions only help you read—and lock AI models behind monthly subscriptions. Paraline is an open-source, own-API-key Read & Write AI assistant supporting 20+ global languages with zero subscriptions and zero backend servers.

1. Smart Web Bilingual Reading (⌥T / Alt+T)
- 4 Display Modes: Bilingual Stacked, Replace Original, Replace + Hover Original Popover, and Hover-to-Translate
- 4 Refined Visual Styles: Minimal Borderless, Left Accent Line, Dim Original, and Dashed Underline — crisp typography with zero bulky boxes
- 3 Scopes: Smart Full Page (Article + Nav + TOC + Footer), Main Content Only, and Force All — preserves button icons and clean layouts
- Per-site preference memory & freely draggable magnetic floating orb that auto-tucks at left/right screen edges
- Smart scroll-settle 1-screen preload: skips rapidly scrolled-past sections so you never waste tokens
- Selection quick-translate bubble & customizable Mac/Windows keyboard shortcuts

2. Deep X (Twitter) Read & Write Experience
- One-Click Post & Bio Translation: Subtle button under foreign-language posts, profile bios, and sidebar user cards; streams a clean Light/Dim/Dark-adaptive card with Hide Original toggle, Copy, Retry, and Collapse
- X Articles Progressive Translation: Frosted-glass sticky progress bar with scroll-on-demand translation, Pause/Resume, Hide Original toggle, and one-click Restore
- Instant Auto-Restore: Previously translated posts & articles auto-expand from local cache at 0 tokens when revisited
- 5-Style Native Post Composer: Draft.js bridge, weighted 280-char counter, optional send interception & same-language reply matching

3. Site-Aware 5-Style Multilingual Writer (⌥E / Alt+E)
- Draft in ANY language and stream 5 genuinely distinct native-level versions in ANY of 20 global languages (English, Simplified/Traditional Chinese, Japanese, Korean, Spanish, French, German, Portuguese, Russian, Italian, Arabic, Hindi, Thai, Vietnamese, Indonesian, Turkish, Polish, Dutch, Ukrainian)
- 5 customizable scene presets: X Post, GitHub / OSS (auto-reads Issue/PR context), Reddit / HN / Product Hunt, Gmail / Outlook / LinkedIn, and General Writing
- Distraction-free whitelist scope: auto-hint pill appears only in multiline writing editors on whitelisted sites (never on search bars), with one-click site mute — while ⌥E / Alt+E works manually on any page

4. Video Bilingual Subtitles & Built-in PDF Bilingual Reader
- Video Subtitles: Fullscreen-safe bilingual overlay for YouTube and Bilibili with playback-window prefetching and local caching
- Built-in PDF.js Bilingual Reader: Drag-and-drop local PDFs or paste online URLs (e.g., arXiv papers) with two-column layout reading order, watermark filtering, fast chunked streaming, instant cached page restore, and Markdown export

5. Own API Key, Native Protocols & Zero-Waste Local Cache
- Native protocols for Google Gemini, Anthropic Claude, OpenAI, DeepSeek, OpenRouter, custom relays, and local Ollama — with zero-token protocol & model auto-detection and a searchable model selector
- Per-scene model routing (fast models for reading/subtitles, flagship models for 5-style writing) + optional free Google Translate fallback
- Strict per-channel & per-model 64-bit IndexedDB LRU cache (10,000 entries) with savings statistics and JSON export/import backup
- 5 UI languages (English, Simplified Chinese, Traditional Chinese, Japanese, Korean). 100% local privacy — keys never leave your browser.

Note: Paraline is an independent open-source project and is not affiliated with X Corp., GitHub, Reddit, Google, Anthropic, or OpenAI.
```

---

## 2. 分类与语言（Category & Languages）
- **Category**: `Productivity`（效率工具）
- **Primary Language**: `English`（或 `Chinese (Simplified)`，推荐后台同时添加 `en` + `zh_CN` 双语商店页）

---

## 3. 隐私权做法（Privacy Practices）表单模板

### Single Purpose Description（单一用途说明）
```text
Provide user-controlled, own-API-key AI bilingual reading and 5-style multilingual writing across web pages, X (Twitter), video subtitles, and PDF documents.
```

### Permission Justifications（逐项权限说明）
- **`storage`**:
  > Stores user-configured AI model profiles (provider, protocol, base URL, model ID, API key), per-scene routing preferences, target languages, site preferences, floating dock position, whitelist/blocklist rules, custom shortcuts, and writing prompts locally in chrome.storage.local.
- **`activeTab`**:
  > Allows the extension popup and keyboard shortcut to toggle bilingual translation or open the 5-style writer on the currently active tab upon explicit user action.
- **`contextMenus`**:
  > Adds right-click context menu shortcuts to toggle translation on the current page or open a PDF link in Paraline's built-in bilingual PDF reader.
- **`host_permissions` & `optional_host_permissions`**:
  > Required so the MV3 service worker can send streaming requests directly from the user's browser to their selected AI providers (Anthropic, OpenAI, Google Gemini, DeepSeek, OpenRouter, custom relays, or local Ollama), detect available models on user-configured endpoints, and fetch online PDFs explicitly opened in the built-in PDF reader.
- **Broad content script match (`http://*/*`, `https://*/*`)**:
  > Enables on-demand bilingual web page translation, selection quick-translate, and manual/whitelisted 5-style writing on pages the user chooses to read or write on. Page text is never transmitted unless the user explicitly triggers translation/writing or manually adds the domain to their auto-translate list.
- **Remote Code**:
  > Select **No**. All code, including `pdf.worker.min.mjs`, is bundled locally inside the extension package.

### Data Usage Disclosures（数据使用披露）
- 勾选 **Website content**（仅在用户主动触发翻译/写作时直接发送给用户自行配置的 AI 服务商）
- 勾选底部全部 3 项合规声明：
  1. I do not sell or transfer user data to third parties, outside of the approved use cases.
  2. I do not use or transfer user data for purposes that are unrelated to the item's single purpose.
  3. I do not use or transfer user data to determine creditworthiness or for lending purposes.

---

## 4. 审核员测试说明（Notes for Reviewers）

```text
Paraline connects directly to user-supplied API keys with no developer backend server.

1. Quick testing without an API key (uses built-in Google Translate fallback):
- Open any English article (e.g., https://en.wikipedia.org/wiki/Translation).
- Click the Paraline toolbar icon -> "Translate Current Page" (or press Alt+T / Option+T).
- Hover the edge-tucked floating orb to switch between 4 display modes (Dual / Replace / Replace+Hover / Hover-to-Translate), 4 visual styles, and 3 scopes, or drag the orb to either edge of the screen.
- Click the Paraline icon -> "PDF Bilingual Reader", paste an open-access PDF URL (e.g., https://arxiv.org/pdf/1706.03762.pdf) or drop a local PDF, then click "Translate Page".

2. Testing with an API key (native Gemini / Anthropic / OpenAI / DeepSeek / Ollama):
- Click the Paraline icon -> "Settings" (Options).
- Enter any valid Base URL and API key — click "Detect & Fetch Models" to auto-detect the native protocol and populate the searchable model selector, then click "Test Connection".
- On https://x.com:
  a) Click "Translate post" under any foreign-language post (or "Translate article" on an X Article) to stream an inline translation card with "Hide original", Copy, Retry, and auto-cached restore on refresh.
  b) Type a draft in any post/reply box and click "✦ 5-Style" (or press Alt+E / Option+E) to stream 5 native-style variations across 20 target languages and click any card to insert into the editor.
```

---

## 5. 商店视觉素材清单（Chrome Web Store 规范）

### 必备图片尺寸
| 素材 | 尺寸（px） | 格式 | 说明 |
| :--- | :--- | :--- | :--- |
| 商店图标 | `128×128` | PNG（透明底） | 直接使用 `public/icons/icon128.png` |
| 功能截图（建议 5 张） | `1280×800` | PNG / JPEG（无透明通道） | 下面 5 个核心场景 |
| 小宣传图（Small Promo Tile） | `440×280` | PNG / JPEG | 商店搜索列表卡片展示 |
| 大横幅（Marquee，可选） | `1400×560` | PNG / JPEG | 首页精选推荐位 |

### 推荐 5 张 1280×800 截图剧本
1. **图 1（主图 · 网页极简双语）**：英文科技长文（如 OpenAI / Anthropic 博客）开启「双层 · 极简无框」模式 + 右侧磁吸悬浮球展开控制面板（展示 4 模式 / 4 样式 / 3 范围 / 记住站点偏好）。
2. **图 2（X 杀手级卖点 · 读+写一体）**：X 页面同时展示「单条推文 / 长文吸顶翻译卡（带只看译文 + ⚡ 已缓存）」或「发推框下方 5 选多语言写作面板」。
3. **图 3（PDF 论文双语阅读器）**：`Paraline PDF` 加载 *Attention Is All You Need*（arXiv 论文），左侧高清原稿、右侧流式双语译文 + 导出 Markdown。
4. **图 4（YouTube 视频双语字幕）**：YouTube 英文科技视频开启双语叠层字幕 + 右上角 `Paraline 字幕 开 | 双语` 胶囊。
5. **图 5（自有 API Key 设置中心）**：展示「自动检测原生协议（Gemini / Anthropic / OpenAI）+ 下拉搜索模型 + 分场景路由 + 省 Token 缓存统计与导出备份」，突出零订阅与 100% 本地隐私。
