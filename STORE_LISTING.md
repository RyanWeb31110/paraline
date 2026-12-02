# Paraline — Chrome Web Store / Edge Add-ons 上架文案包

将下面内容直接复制到 Chrome Web Store 开发者后台对应栏位即可。

---

## 1. 商店基础信息（Store Listing）

### 中文版（zh_CN）
- **名称**：`Paraline — BYOK 网页、视频、PDF 与 X 翻译器`
- **一句话简介（<=132 字符）**：
  > 开源 BYOK 双语翻译插件：自带 API Key，无订阅费，一站式支持网页对照、YouTube/B站字幕、PDF 双语阅读与 X 发推英译 5 选。
- **详细描述**：
```text
Paraline 是一款面向效率用户的开源 BYOK（Bring Your Own Key）AI 双语翻译扩展。直接使用你自己的模型 API Key（无订阅费、无中间服务器），一站式覆盖网页阅读、视频字幕、PDF 文档与 X 英文发推写作。

核心功能：
1. 网页双语对照翻译（Alt+T）
   - 智能识别正文段落，自动跳过代码块与导航栏
   - 可视区域懒加载 + 本地 IndexedDB 缓存，滚屏和刷新不重复消耗 Token
   - 支持「双语对照 / 仅译文」切换、4 种译文视觉样式、悬浮快捷球与划词翻译
   - 支持按域名设置自动翻译白名单

2. 视频双语字幕
   - 支持 YouTube 与 Bilibili 字幕轨实时双语翻译与叠层显示
   - 兼容全屏播放，支持自定义字号、距底部高度以及双语/仅译文切换

3. 内置 PDF 双语对照阅读器
   - 拖入本地 PDF 或粘贴在线 PDF 链接即可阅读
   - 左侧原版渲染，右侧流式生成 BYOK 双语对照，支持一键导出 Markdown

4. X（Twitter）写推文 · 英译 5 选（Alt+E）
   - 在发帖框、回复框输入中文，流式生成 5 种风格（地道口语、短平快金句、专业洞察、幽默玩梗、强互动钩子）的地道英文
   - 支持自定义 5 个方向的 Prompt、微调重生成、回复上下文理解、中文回复跟随与 X 加权字数统计
   - 点击任一版本直接无缝填入 X 输入框

5. 多套 BYOK 模型与分场景路由
   - 原生支持 Claude (Anthropic)、OpenAI、Gemini、DeepSeek、OpenRouter 及任意 OpenAI 兼容中转站 / 本机 Ollama
   - 支持分场景指定模型：网页与字幕用便宜高速的 Flash 模型，写推文单独指定旗舰模型
   - 无自有服务器，API Key 仅保存在你的浏览器本地；未填 Key 时可选免费 Google 翻译兜底

免责声明：本插件为独立开源项目，与 X Corp. 及各 AI 模型服务商无隶属关系。
```

### English Version (en)
- **Name**: `Paraline — AI Web, Video, PDF & X Translator`
- **Summary (<=132 chars)**:
  > Open-source BYOK bilingual AI translator for web pages, YouTube/Bilibili subtitles, PDFs, and 5-direction English drafting on X.
- **Description**:
```text
Paraline is an open-source, Bring-Your-Own-Key (BYOK) bilingual AI translator extension with zero subscriptions and zero backend servers. Plug in your own API keys (Claude, OpenAI, Gemini, DeepSeek, OpenRouter, custom relays, or local Ollama) and get fast streaming bilingual translation everywhere you read and write.

Key Features:
1. Web Bilingual Translation (Alt+T)
   - Smart paragraph extraction that skips code blocks, navigation, and inputs
   - Viewport-only lazy translation + local IndexedDB caching to minimize token usage
   - Switch between Bilingual and Translation-Only modes, 4 visual styles, floating dock, and selection quick-translate
   - Per-domain auto-translate rules

2. Video Bilingual Subtitles
   - Real-time bilingual subtitle overlay for YouTube and Bilibili
   - Fullscreen-compatible with customizable font size, vertical offset, and bilingual/translated-only toggle

3. Built-in PDF Bilingual Reader
   - Drag and drop local PDFs or load online PDF URLs
   - Side-by-side layout: original PDF canvas on the left, streaming BYOK paragraph translations on the right, with one-click Markdown export

4. X (Twitter) 5-Direction English Tweet Composer (Alt+E)
   - Draft in Chinese and stream 5 distinct native English styles (Native Casual, Punchy & Sharp, Insightful & Crisp, Witty & Playful, Engaging & Hook)
   - Customize all 5 style prompts, refine with follow-up instructions, auto-detect reply context, and track weighted X character counts

5. Multi-Profile BYOK & Per-Scene Model Routing
   - Use a fast, affordable model (e.g. Gemini Flash or DeepSeek) for web/subtitles and a flagship model (e.g. Claude Sonnet or GPT-4o) for writing on X
   - Optional Google Translate fallback when no API key is set
   - 100% local privacy: API keys stay strictly in chrome.storage.local

Note: Paraline is an independent project and is not affiliated with X Corp.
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
