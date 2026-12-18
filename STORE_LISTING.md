# Paraline — Chrome Web Store / Edge Add-ons 上架素材包

将下面内容直接复制到 Chrome Web Store / Edge Add-ons 开发者后台对应栏位即可。所有文案已同步至最新版本，不含「BYOK」等生僻缩写，名称与简介长度均针对商店卡片优化（不截断）。

---

## 1. 商店基础信息（Store Listing）

### 中文版（zh_CN）
- **名称（<=45 字符）**：`Paraline — AI 双语读写`
- **短名称**：`Paraline`
- **一句话简介（<=132 字符）**：
  > 自有 API Key 的 AI 双语阅读与 5 选写作助手：支持网页、X、视频字幕与 PDF，零订阅费。
- **详细描述**（已去除品牌/语种堆砌，完全符合 Chrome Web Store Yellow Argon 规范）：
```text
市面上的翻译插件大多只管「读」、不管「写」，还要按月买会员。Paraline 是一款开源、自有 API Key 直连的 AI 双语读写扩展——零订阅费、零开发者服务器，支持 20 多种主流语言的高品质双语阅读与母语级写作。

一、网页智能双语阅读（⌥T / Alt+T）
- 4 种显示模式：双层对照 / 纯译文覆盖 / 覆盖+悬停看原文 / 悬停即译（极省 Token）
- 4 种克制排版样式：极简无框 / 左竖线引导 / 弱化原文 / 极细虚线，拒绝厚重色块
- 3 档翻译范围：智能全页（正文 + 导航 + 目录 + 页脚）/ 仅正文 / 强制全页，保留按钮图标与原有布局，并自动解除卡片行数截断让译文完整展开
- 按站点记忆偏好：自动记住每个网站的模式、样式与范围
- 自由拖动磁吸悬浮球：可拖到任意位置，贴近左右边缘自动半隐藏收起，不遮挡内容
- 智能滚屏省 Token：非对称预加载下一屏，快速滑过中间段落不发请求、不浪费额度
- 支持划词快译与自定义快捷键

二、社交平台深度读写一体
- 单条帖子、文章预览卡片与简介一键翻译：仅在外语内容下方显示轻量按钮；展开流式译文卡，自带「只看译文 / 显示原文」、复制、重译、收起，自动适配浅色 / 暗蓝 / 纯黑主题
- 长文逐段渐进翻译：顶部毛玻璃吸顶进度栏（显示已译段数），支持随滚按需续翻、随时暂停/继续、只看译文与还原原文
- 已缓存内容重访自动秒展开：刷新或重访看过的帖子/长文，0 Token 瞬间展开
- 多图发帖无损拖拽排序：上传 2–4 张图片时在预览下方显示轻量排序条，本地无损暂存原图，支持拖拽或箭头自由调整图片顺序并一键回填，无需删图重传
- 帖子 5 选母语写作：主动唤起、填入译文、恢复原文、字数统计，发布和回复始终使用 X 原生按钮或快捷键

三、全网全语种「5 选母语写作」（⌥E / Alt+E）
- 支持任意源语言与 20 多种全球主流语言互写，面板内一键切换目标语种
- 并行流式生成 5 种不同语气与母语表达风格供对比挑选，支持一句话微调重译并一键填入输入框
- 内置 5 大可自定义写作场景预设，覆盖社交媒体发帖、开源工程协作、技术社区讨论、商务邮件沟通与全网通用写作
- 白名单精准防打扰：自动气泡默认仅在白名单站点的多行正文编辑框出现，屏蔽搜索框，并支持悬停一键静默当前网站（任意页面仍可随时按快捷键手动唤起）

四、视频双语字幕 & 内置 PDF 双语阅读器
- 视频双语字幕：支持主流视频网站字幕轨实时双语叠层，按播放进度按需预取，兼容全屏观看
- Paraline Paper：PDF 对照翻译、概览、带引用问答、框选公式和表格提取、本地文献库、批注、Markdown 笔记及可选的 WebDAV、Zotero 同步

五、自有 API Key 直连 & 本地缓存隐私保护
- 兼容主流大模型原生接口、自定义中转接口以及本机部署的本地模型服务
- 自动探测接口协议与可用模型列表（0 Token 检测），支持搜索选择或手动输入模型 ID
- 分场景模型路由：日常网页与字幕可选用高速经济模型，5 选写作可单独指定旗舰模型；未配置 Key 时也提供免费翻译服务即开即用
- 严格按「渠道 + 模型」隔离的本地 IndexedDB LRU 缓存（上限 10,000 条），提供省字统计与 JSON 导出/导入备份
- 内置 5 种界面语言，100% 本地隐私优先，API Key 仅保存在当前浏览器本地

声明：Paraline 为独立开源项目，与任何第三方网站或 AI 模型服务商均无隶属关系。
```

---

### English Version (en)
- **Name (<=45 chars)**: `Paraline — AI Read & Write`
- **Short Name**: `Paraline`
- **Summary (<=132 chars)**:
  > Own-key AI bilingual translator & 5-style writer for Web, X, YouTube & PDF. Zero subscription.
- **Description** (Yellow-Argon compliant, no brand/keyword lists):
```text
Most translation extensions only help you read—and lock AI models behind monthly subscriptions. Paraline is an open-source, own-API-key Read & Write AI assistant supporting 20+ global languages with zero subscriptions and zero backend servers.

1. Smart Web Bilingual Reading (⌥T / Alt+T)
- 4 Display Modes: Bilingual Stacked, Replace Original, Replace + Hover Original Popover, and Hover-to-Translate
- 4 Refined Visual Styles: Minimal Borderless, Left Accent Line, Dim Original, and Dashed Underline — crisp typography with zero bulky boxes
- 3 Scopes: Smart Full Page (Article + Nav + TOC + Footer), Main Content Only, and Force All — preserves button icons and clean layouts, and automatically unclips clamped blog/card excerpts so translations stay fully visible
- Per-site preference memory & freely draggable magnetic floating orb that auto-tucks at left/right screen edges
- Smart scroll-settle 1-screen preload: skips rapidly scrolled-past sections so you never waste tokens
- Selection quick-translate bubble & customizable keyboard shortcuts

2. Social Feed & Long-Form Read-and-Write
- One-Click Post, Card & Bio Translation: Subtle button under foreign-language posts, embedded article preview cards, and user bios; streams a Light/Dim/Dark-adaptive card with Hide Original toggle, Copy, Retry, and Collapse
- Progressive Long-Form Article Translation: Frosted-glass sticky progress bar with scroll-on-demand translation, Pause/Resume, Hide Original toggle, and one-click Restore
- Instant Auto-Restore: Previously translated posts & articles auto-expand from local cache at 0 tokens when revisited
- Lossless Multi-Image Drag-to-Reorder: Shows a lightweight reorder bar under 2–4 attached photos in the post composer—drag or click arrows to rearrange images and apply the new order in one click without deleting and re-uploading manually
- Native 5-Style Post Composer: Manually insert or restore text and check character counts. X handles posting and replies directly.

3. Site-Aware 5-Style Multilingual Writer (⌥E / Alt+E)
- Draft in any language and stream 5 genuinely distinct native-level versions across 20+ global languages, with instant language switching inside the panel
- 5 customizable writing presets tailored for social posts, developer issue/PR discussions, community forums, professional emails, and general writing
- Distraction-free whitelist scope: auto-hint pill appears only in multiline editors on whitelisted sites (never on search bars), with one-click site mute — while ⌥E / Alt+E works manually on any page

4. Video Bilingual Subtitles & Built-in PDF Bilingual Reader
- Video Subtitles: Fullscreen-safe bilingual subtitle overlay on supported video platforms with playback-window prefetching and local caching
- Paraline Paper: Bilingual reading, summaries, source-linked questions, formula and table extraction, local library, highlights, Markdown notes and optional WebDAV and Zotero sync

5. Own API Key, Direct Connections & Zero-Waste Local Cache
- Connects directly from your browser to major cloud AI providers, custom compatible endpoints, or local self-hosted models — with zero-token protocol & model auto-detection and a searchable model selector
- Per-scene model routing (fast models for reading and subtitles, flagship models for 5-style writing) plus built-in free translation ready out of the box when no API key is configured
- Strict per-endpoint & per-model local IndexedDB LRU cache (10,000 entries) with token-savings statistics and JSON export/import backup
- Supports 5 interface languages with 100% local-first privacy — your API keys never leave your browser

Note: Paraline is an independent open-source project and is not affiliated with any third-party platform or AI service provider.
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
  > Access selected AI providers, detect models on user-configured endpoints, fetch PDFs on demand, and optionally connect to the user's WebDAV server, Zotero and file storage when they initiate a manual sync.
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
