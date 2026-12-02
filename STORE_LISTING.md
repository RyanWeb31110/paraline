# Paraline — Chrome Web Store / Edge Add-ons 上架文案包

将下面内容直接复制到 Chrome Web Store 开发者后台对应栏位即可。

---

## 1. 商店基础信息（Store Listing）

### 中文版（zh_CN）
- **名称**：`Paraline — BYOK 读写双语：全网英译5选 + 网页/视频/PDF`
- **一句话简介（<=132 字符）**：
  > 自带 API Key 的读写双语神器：在 X、GitHub、Reddit、HN、Gmail 用中文一键生成 5 种母语英文，同时一站式解决网页、视频字幕与 PDF 双语阅读。
- **详细描述**：
```text
市面上的翻译插件大多只管「读」，不管「写」。Paraline 是一款专为开发者、独立创作者与出海用户打造的开源 BYOK（Bring Your Own Key）读写一体双语扩展——零订阅费、零后端服务器，一把自己的 API Key 打通「母语级英文输出」与「全场景双语阅读」。

核心王牌：全网场景自适应「英译 5 选」（Alt+E）
- 不再只是生硬的“输入框直译”！中文写完草稿，流式并行生成 5 种母语风格供对比挑选，支持一句话微调重译、一键回填输入框
- 内置 5 大场景预设，自动识别网站并抓取上下文：
  · X (Twitter)：深度 Draft.js 无损回填 + 地道口语/金句/洞察/玩梗/互动钩子 + X 加权字数统计 + 发送拦截与中文回复跟随
  · GitHub 工程协作：自动读取 Issue/PR 上下文，生成简洁直给 / 礼貌协作 / 结构化 Issue / 建设性 Code Review / 轻松社区感
  · Reddit / Hacker News / Product Hunt：去营销味、地道真实网友口吻 / 观点犀利 / Show HN 独立开发者分享
  · Gmail / Outlook / LinkedIn：自然高效 / 极简快讯 / 正式得体 / 破冰建联 / 温和有边界
  · 全网任意输入框：按 Alt+E 或点击中文输入气泡随时唤起，支持 React / Vue / contenteditable 无缝填入

一站式 BYOK 双语阅读（省去同时装多个插件）：
1. 网页双语对照（Alt+T）：可视区懒加载 + 本地 IndexedDB 缓存不重复扣费，支持双语/仅译文、4 种样式、划词翻译与域名白名单
2. 视频双语字幕：支持 YouTube 与 Bilibili 字幕轨实时双语叠层，兼容全屏
3. 内置 PDF 双语阅读器：拖入本地 PDF 或加载在线链接，左侧原版渲染、右侧流式双语段落 + 导出 Markdown

分场景 BYOK 模型路由（又快又省钱）：
- 支持 Claude (Anthropic)、OpenAI、Gemini、DeepSeek、OpenRouter 及任意 OpenAI 兼容中转 / 本机 Ollama
- 网页/字幕可用便宜高速的 Flash / DeepSeek，英文写作单独指定 Claude Sonnet / GPT-4o
- 无自有服务器，API Key 仅存本机浏览器；未填 Key 时可选免费 Google 翻译兜底

免责声明：本插件为独立开源项目，与 X Corp.、GitHub、Reddit、Google 及各 AI 服务商无隶属关系。
```

### English Version (en)
- **Name**: `Paraline — BYOK AI Writing (5-Style) & Bilingual Translator`
- **Summary (<=132 chars)**:
  > Read & Write with your own API keys: 5-style native English composer on X, GitHub, Reddit, HN & Gmail + bilingual Web, Video & PDF.
- **Description**:
```text
Most translation extensions only help you read. Paraline is an open-source, Bring-Your-Own-Key (BYOK) Read & Write bilingual assistant built for developers, indie makers, and global creators — zero subscriptions, zero backend servers.

Flagship Feature — Site-Aware 5-Direction Native English Composer (Alt+E):
- Go far beyond rigid literal input-box translation: draft in Chinese and stream 5 genuinely distinct native English versions side-by-side, refine with one sentence, and insert back into the editor in one click.
- Automatic context & tone presets for where global builders actually write:
  · X (Twitter): Deep Draft.js bridge, Native Casual / Punchy / Insightful / Witty / Engaging Hook, weighted 280-char counter, optional send interception
  · GitHub: Auto-reads Issue/PR context — Concise Dev, Polite Maintainer, Structured Issue/RFC, Constructive Code Review, Friendly OSS
  · Reddit / Hacker News / Product Hunt: Authentic Native, Sharp & Direct, Show HN Builder (zero marketing fluff), Helpful Breakdown, Discussion Starter
  · Gmail / Outlook / LinkedIn: Warm & Crisp, Executive Brief, Formal & Polished, Friendly Outreach, Polite Pushback
  · Any Website Input: Press Alt+E in any textarea or contenteditable field (React/Vue/rich-text compatible)

All-in-One BYOK Bilingual Reading:
1. Web Bilingual Translation (Alt+T): Viewport lazy loading + local IndexedDB cache, Bilingual/Replace toggle, 4 visual styles, selection quick-translate, domain rules
2. Video Bilingual Subtitles: Fullscreen-compatible bilingual subtitle overlay for YouTube and Bilibili
3. Built-in PDF Bilingual Reader: Drag-and-drop local PDFs or paste online URLs for side-by-side canvas + streaming translation + Markdown export

Per-Scene BYOK Model Routing:
- Supports Claude, OpenAI, Gemini, DeepSeek, OpenRouter, custom relays, and local Ollama
- Route Web/Video/PDF reading to fast, affordable models and route 5-style English writing to flagship models
- 100% local privacy: keys stay in chrome.storage.local; optional Google Translate fallback when no key is set

Note: Paraline is an independent project and is not affiliated with X Corp., GitHub, Reddit, or Google.
```

---

## 2. 分类与标签（Category）
- **Category**: `Productivity`（效率工具）或 `Workflow & Planning`
- **Language**: `Chinese (Simplified)` + `English`

---

## 3. 隐私权做法（Privacy Practices）表单模板

### Single Purpose Description（单一用途说明）
```text
Provide user-controlled, Bring-Your-Own-Key (BYOK) AI bilingual translation across web pages, video subtitles, PDF documents, and X post drafting.
```

### Permission Justifications（逐项权限说明）
- **`storage`**:
  > Stores user-configured BYOK model profiles (provider, endpoint, model name, API key), per-scene routing preferences, target language, domain rules, and custom X composer prompts locally in chrome.storage.local.
- **`activeTab`**:
  > Allows the extension popup and keyboard shortcut to toggle bilingual translation on the currently active tab upon explicit user action.
- **`contextMenus`**:
  > Adds right-click context menu shortcuts to toggle translation on the current page or open a PDF link in Paraline's built-in bilingual PDF reader.
- **`host_permissions` & `optional_host_permissions`**:
  > Required so the MV3 service worker can send streaming translation requests directly from the user's browser to their selected AI providers (Anthropic, OpenAI, Google Gemini, DeepSeek, OpenRouter, custom OpenAI-compatible relays, or local Ollama) and fetch online PDFs when explicitly opened in the built-in PDF reader.
- **Broad content script match (`http://*/*`, `https://*/*`)**:
  > Enables on-demand bilingual web page translation and selection quick-translate on any webpage the user chooses to read. The script stays idle by default and never reads or transmits page text unless the user triggers translation (Alt+T / floating button / popup) or manually adds the domain to their auto-translate list.
- **Remote Code**:
  > Select **No**. All scripts, including `pdf.worker.min.mjs`, are bundled locally inside the extension package.

### Data Usage Disclosures（数据使用披露）
- 勾选 **Website content**（仅在用户主动触发翻译时发送给用户指定的 API 服务商）
- 勾选底部的全部 3 项合规声明：
  1. I do not sell or transfer user data to third parties, outside of the approved use cases.
  2. I do not use or transfer user data for purposes that are unrelated to the item's single purpose.
  3. I do not use or transfer user data to determine creditworthiness or for lending purposes.

---

## 4. 审核员测试说明（Notes for Reviewers）

```text
Paraline is a Bring-Your-Own-Key (BYOK) extension with no backend server.

Quick testing without an API key:
1. Open any English article (e.g., https://en.wikipedia.org/wiki/Translation).
2. Press Alt+T or click the Paraline toolbar icon -> "双语翻译当前网页". Because Google Translate fallback is enabled by default when no API key is configured, bilingual translations will appear immediately.
3. Click the Paraline icon -> "PDF 双语阅读器" and drop any sample PDF to test side-by-side PDF rendering and translation.

Testing BYOK streaming features (including X 5-direction composer):
1. Click the Paraline icon -> "完整设置" (Options).
2. Enter any valid OpenAI, Gemini, DeepSeek, or Anthropic API key and click "测试连接".
3. On https://x.com, type Chinese text into any post/reply box and click "✦ 英译5选" (or press Alt+E) to stream 5 distinct English variations and click any card to insert it into the composer.
```

---

## 5. 推荐截图清单（1280×800 PNG，4~5 张）
1. **图 1（主图）**：一篇英文技术博客开启 Paraline 双语对照 + 右侧悬浮球展开效果
2. **图 2（X 杀手级卖点）**：X 发帖框下方展开「✦ 英译 5 选」流式 5 方向面板
3. **图 3（视频字幕）**：YouTube 英文科技视频开启双语叠层字幕
4. **图 4（PDF 阅读器）**：Paraline PDF 双语阅读器左右分栏（左论文原稿、右中文双语段落）
5. **图 5（BYOK 设置页）**：多模型管理 + 分场景路由界面（突出零订阅、自带 Key）
