# Paraline — Chrome Web Store / Edge Add-ons 上架文案包

将下面内容直接复制到 Chrome Web Store 开发者后台对应栏位即可。

---

## 1. 商店基础信息（Store Listing）

### 中文版（zh_CN）
- **名称**：`Paraline — AI 全语种读写双语：5选写作 + 网页/视频/PDF`
- **一句话简介（<=132 字符）**：
  > 自带 API Key、零订阅费的 20+ 语种 AI 读写神器：在 X/GitHub/Reddit/Gmail 任意语言输入、一键生成 5 种母语风格，同时一站解决网页、视频字幕与 PDF 双语阅读。
- **详细描述**：
```text
市面上的翻译插件大多只管「读」，不管「写」，还要按月买会员。Paraline 是一款开源、自有 API Key 直连的全语种 AI 读写双语扩展——零订阅费、零后端服务器，支持 20+ 种主流语言任意互译与母语级写作。

核心王牌：全网全语种「5 选母语写作」（⌥E / Alt+E）
- 支持任意源语言 → 20 种目标语种（英、简中、繁中、日、韩、西、法、德、葡、俄、意、阿、印地、泰、越、印尼、土耳其、波兰、荷兰、乌克兰），面板内一键切换输出语种
- 不再只是生硬直译！流式并行生成 5 种母语风格供对比挑选，支持一句话微调重译、一键无损回填输入框
- 内置 5 大场景预设（全部可自定义 Prompt），自动识别网站并抓取上下文：
  · X (Twitter)：Draft.js 无损回填 + 5 风格推文 + 加权字数统计 + 同语种回复自动跟随
  · GitHub 工程协作：自动读取 Issue/PR 上下文，生成简洁直给 / 礼貌协作 / 结构化 Issue / 建设性 Code Review / 轻松社区感
  · Reddit / Hacker News / Product Hunt：去营销味、地道真实网友口吻 / 观点犀利 / Show HN 独立开发者分享
  · Gmail / Outlook / LinkedIn：自然高效 / 极简快讯 / 正式得体 / 破冰建联 / 温和有边界
  · 全网任意输入框：按 ⌥E / Alt+E 或点击浮现气泡随时唤起，兼容 React / Vue / contenteditable

一站式 AI 全语种双语阅读：
1. 网页双语对照（⌥T / Alt+T）：支持 20+ 语种，可视区懒加载 + 本地 IndexedDB 缓存不重复扣费，支持双语/仅译文、4 种样式、划词翻译、自定义快捷键与域名白名单
2. 视频双语字幕：支持 YouTube 与 Bilibili 字幕轨实时双语叠层，兼容全屏
3. 内置 PDF 双语阅读器：拖入本地 PDF 或加载在线链接，左侧原版渲染、右侧流式双语段落 + 导出 Markdown

自有 API Key 分场景路由（又快又省钱）：
- 支持 Claude (Anthropic)、OpenAI、Gemini、DeepSeek、OpenRouter 及任意 OpenAI 兼容中转 / 本机 Ollama
- 网页/字幕可用便宜高速的 Flash / DeepSeek，多语种写作单独指定 Claude Sonnet / GPT-4o
- 无自有服务器，API Key 仅存本机浏览器；未填 Key 时可选免费 Google 翻译兜底

免责声明：本插件为独立开源项目，与 X Corp.、GitHub、Reddit、Google 及各 AI 服务商无隶属关系。
```

### English Version (en)
- **Name**: `Paraline — AI Multilingual 5-Style Writer & Translator`
- **Summary (<=132 chars)**:
  > Use your own API key (no subscription) to read & write in 20+ languages: 5-style native composer on X, GitHub, Reddit & Gmail + Web, Video & PDF.
- **Description**:
```text
Most translation extensions only help you read—and lock AI models behind monthly subscriptions. Paraline is an open-source, own-API-key Read & Write multilingual assistant supporting 20+ languages with zero subscriptions and zero backend servers.

Flagship Feature — Site-Aware Multilingual 5-Style Native Composer (⌥E / Alt+E):
- Draft in ANY language and stream 5 genuinely distinct native-level versions in ANY of 20 target languages (English, Chinese, Japanese, Korean, Spanish, French, German, Portuguese, Russian, Italian, Arabic, Hindi, Thai, Vietnamese, Indonesian, Turkish, Polish, Dutch, Ukrainian). Switch output language right inside the panel in one click!
- Automatic context & customizable tone presets for where global builders actually write:
  · X (Twitter): Deep Draft.js bridge, 5 customizable styles, weighted 280-char counter, optional send interception & same-language reply detection
  · GitHub: Auto-reads Issue/PR context — Concise Dev, Polite Maintainer, Structured Issue/RFC, Constructive Code Review, Friendly OSS
  · Reddit / Hacker News / Product Hunt: Authentic Native, Sharp & Direct, Show HN Builder (zero marketing fluff), Helpful Breakdown, Discussion Starter
  · Gmail / Outlook / LinkedIn: Warm & Crisp, Executive Brief, Formal & Polished, Friendly Outreach, Polite Pushback
  · Any Website Input: Press ⌥E / Alt+E in any textarea or contenteditable field (React/Vue/rich-text compatible)

All-in-One 20+ Language AI Bilingual Reading:
1. Web Bilingual Translation (⌥T / Alt+T): Viewport lazy loading + local IndexedDB cache, Bilingual/Replace toggle, 4 visual styles, custom keyboard shortcuts, selection quick-translate, domain rules
2. Video Bilingual Subtitles: Fullscreen-compatible bilingual subtitle overlay for YouTube and Bilibili
3. Built-in PDF Bilingual Reader: Drag-and-drop local PDFs or paste online URLs for side-by-side canvas + streaming translation + Markdown export

Own-API-Key Per-Scene Model Routing:
- Supports Claude, OpenAI, Gemini, DeepSeek, OpenRouter, custom relays, and local Ollama
- Route Web/Video/PDF reading to fast, affordable models and route 5-style multilingual writing to flagship models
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
