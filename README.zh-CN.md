<div align="center">

<img src="./docs/assets/github-social-1280x640.png" alt="Paraline — AI 双语读写" width="760" />

# Paraline — AI 双语读写

**开源、自有 API Key 直连的全球 AI 双语阅读 & 5 选母语写作扩展（Chrome / Edge）**  
零订阅费 · 零后端服务器 · 20+ 语种 · 原生支持 Gemini / Claude / OpenAI / DeepSeek / Ollama

[English](./README.md) · **简体中文**

<p align="center">
  <a href="https://chromewebstore.google.com/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/nliahaoealjcajafmbnenchhlpcfmoha"><img src="https://img.shields.io/badge/Chrome_%E5%BA%94%E7%94%A8%E5%BA%97-%E4%B8%80%E9%94%AE%E5%AE%89%E8%A3%85-4285F4?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome 网上应用店安装" /></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/miiboaknpbggiapgejeephfimopekmfk"><img src="https://img.shields.io/badge/Edge_%E6%89%A9%E5%B1%95%E5%95%86%E5%BA%97-%E4%B8%80%E9%94%AE%E5%AE%89%E8%A3%85-0078D7?style=flat-square&logo=microsoftedge&logoColor=white" alt="Edge 扩展商店安装" /></a>
  <a href="https://github.com/RyanWeb31110/paraline/releases/latest"><img src="https://img.shields.io/github/v/release/RyanWeb31110/paraline?style=flat-square&color=3B82F6" alt="最新版本" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-22C55E?style=flat-square" alt="License: MIT" /></a>
  <a href="https://linux.do/"><img src="https://img.shields.io/badge/Community-LINUX%20DO-06B6D4?style=flat-square" alt="LINUX DO 社区" /></a>
</p>

[Chrome 网上应用店安装](https://chromewebstore.google.com/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/nliahaoealjcajafmbnenchhlpcfmoha) · [Microsoft Edge 扩展商店安装](https://microsoftedge.microsoft.com/addons/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/miiboaknpbggiapgejeephfimopekmfk) · [下载最新 Release 包](https://github.com/RyanWeb31110/paraline/releases/latest)

</div>

---

## 效果预览

| X 推文 5 选母语写作 | 英文网站极简双语阅读（保留导航与排版） |
| :---: | :---: |
| ![5 选母语写作](./docs/assets/screenshots/01-5style-native-writer-1280x800.png) | ![英文网站智能双语](./docs/assets/screenshots/02-web-bilingual-1280x800.png) |

| Reddit 英文社区主贴与多层评论随滚译 | X 长文吸顶进度条按需随滚翻 |
| :---: | :---: |
| ![Reddit 社区双语阅读](./docs/assets/screenshots/03-reddit-bilingual-1280x800.png) | ![X 长文随滚翻译](./docs/assets/screenshots/04-x-article-scroll-1280x800.png) |

<p align="center">
  <img src="./docs/assets/screenshots/05-pdf-reader-1280x800.png" alt="内置论文 PDF 双语阅读器" width="760" />
</p>

---

## 为什么做 Paraline？

市面上的翻译插件大多只管「读」、不管「写」，还把前沿大模型锁在每月几十到上百元的会员订阅里，并且往往要经过开发者服务器中转。

**Paraline** 把「极简无框双语阅读」与「多语种 5 选母语写作」合二为一，**100% MIT 开源可审计**，直连你自己的 API Key 或本机 Ollama：

| 对比维度 | 传统付费翻译插件 | Paraline（MIT 开源） |
| :--- | :---: | :---: |
| 会员订阅费 | ¥30 ~ ¥150 / 月 | **¥0（自有 API Key / 本机 Ollama）** |
| 隐私与服务器 | 多需登录账号/走中转 | **零后端服务器，Key 仅存本机浏览器** |
| 模型协议支持 | 局限或套壳兼容 | **原生 Gemini / Claude / OpenAI 协议 + 0 Token 自动探测** |
| 读 + 写一体 | 仅翻译阅读 | **阅读 + 20 语种 5 选母语写作** |
| X (Twitter) 体验 | 仅整页粗翻 | **推文/文章卡片/简介一键译 + 长文吸顶滚屏翻 + Draft.js 5 选写作** |
| 省 Token 机制 | 易整页狂刷 | **1 屏防滑过预加载 + 渠道/模型独立 64 位 LRU 缓存** |

---

## 核心功能

### 1. 网页智能双语阅读（`⌥T` / `Alt+T`）
- **4 种显示模式**：双层对照 / 纯译文覆盖 / 覆盖 + 悬停看原文 / 悬停即译（极省 Token）。
- **4 种克制视觉样式**：极简无框 / 左竖线引导 / 弱化原文 / 极细虚线，告别厚重色块。
- **3 档翻译范围**：智能全页（正文 + 顶栏导航 + 目录 + 页脚）/ 仅正文 / 强制全页；完整保留按钮图标（`↗` 等）、过滤 `.sr-only` 无障碍隐藏噪音，并自动解除 Tailwind `line-clamp` 卡片行数裁切。
- **智能滚屏省 Token 调度**：向上 `120px` / 向下精准预加载 1 屏 + `220ms` 滚动停驻防抖，快速滑过中间段落自动丢弃、绝不白烧 Token。
- **自由拖动磁吸悬浮球**：可拖至任意位置，贴近左右边缘自动半隐藏收起；支持按站点记忆偏好与划词快译。

### 2. X (Twitter) 深度读写一体
- **单条推文、文章预览卡片 & 简介一键翻译**：仅在外语推文、嵌入的 X 文章预览卡片（点上方推文时同批次联动翻译，无英文导语时独立挂按钮）、个人简介与右侧「相关人士」下方显示轻量按钮；展开流式译文卡，支持 **「只看译文 / 显示原文」**、复制、重译、收起，自动适配浅色 / 暗蓝 / 纯黑 3 套主题。
- **X 长文（Articles）逐段渐进翻译**：顶部毛玻璃**吸顶进度栏**（实时显示 `随滚翻译 (8/36)`），随滚动按需预加载下一屏，支持随时 **暂停 / 继续**、**只看译文** 与 **还原原文**。
- **重访自动秒展开**：刷新或重访看过的推文/卡片/长文，命中本地缓存即 **0 Token 瞬间展开**（带 `⚡ 已缓存` 标识）。
- **推文 5 选母语写作 & 智能 `# 标签` 推荐**：支持按正文与回复/引用上下文推荐大词/垂类/实体标签（悬浮浮层不跳滚动条，与「5 选写作」并行共存）；选中候选后可「恢复原文」，不拦截 X 原生发送。
- **X 视频双语字幕（原生 CC 自动翻 + 一键 `🎙 AI 字幕`）**：有原生 CC/WebVTT 字幕时自动双语叠层；无字幕视频（含引用推文视频与 HLS 流）支持点击右上角 **`🎙 AI 字幕`**，纯前端抽音轨 + 实时分阶段进度条 + 流式提前出字，支持 **Gemini 原生音频直译**（自动适配 Gemini 3.8 Flash 低思考加速）或 **Whisper 兼容接口**（Groq / OpenAI / 硅基流动），结果写入本地 IndexedDB 缓存、刷新重访 0 Token 秒出。
- **X 创作者与阅读工具箱**：发推多图（2–4 张）本地无损拖拽重排、爆帖流速徽章与黄金回复窗口排行榜、一键复制推文/整串 Thread/长文 Markdown、带实时进度的无损原图/视频下载、`t.co` 链接净化还原与超长图灯箱缩放。

### 3. 全网 20 语种「5 选母语写作」（`⌥E` / `Alt+E`）
- 任意语言输入草稿，并行流式生成 **20 种目标语言** 的 5 种地道母语表达，支持一句话微调重译与一键填入输入框。
- **5 大场景预设全部可自定义 Prompt**：X 推文 / GitHub 工程协作（自动读取 Issue/PR 上下文）/ Reddit & HN & Product Hunt / Gmail & Outlook & LinkedIn / 全网通用写作。
- **白名单精准防打扰**：自动浮现气泡默认仅在白名单网站的多行正文编辑框出现，**彻底屏蔽搜索框**，悬停点 `×` 可一键静默当前网站（白名单外随时可按 `⌥E` / `Alt+E` 手动唤起）。

### 4. YouTube / B站双语字幕 & 内置 PDF 双语阅读器
- **视频双语字幕**：支持 YouTube 与 Bilibili 字幕轨实时双语叠层，按播放进度窗口预取、兼容全屏与本地缓存。
- **Paraline Paper**：在 arXiv、Google Scholar、OpenReview 等站点点击 `Paraline PDF`，或在文献库拖入文件、粘贴链接。支持单页与连续阅读、段落联动、原文定位、目录、翻译当前页或全文。全文按页顺序处理，暂停会等当前批次结束，完成后可导出整篇双语 Markdown。开启缓存后，可在重新打开时选择相同语言和模型继续任务；不会自动续费调用。清除全文进度不会清除段落缓存。
- **论文助手**：使用设置中的 PDF 模型，按需生成概览、划选翻译或解释、结合全文提问，点击 `[页码:段落]` 定位原文。长文在本地检索、节选，最多约 48,000 字符的论文上下文；扫描件可框选局部。框选提问、公式转 LaTeX 和表格转 Markdown 需要支持图片的模型。仅阅读不调用模型。
- **本地文献库**：按内容去重，自动保存 PDF、页码、高亮、批注、概览、问答和 Markdown 笔记。换语言后仍可查阅对话，同一模型配置与目标语言下可继续追问。多标签同时改笔记时，笔记页会保留另一版供合并。公式支持离线排版。支持文件夹、标签、星标和搜索。卸载前请备份。
- **手动同步**：从文献库进入「同步」。WebDAV 填写已有的 HTTPS 文件夹和应用密码，双向同步 PDF、书目、阅读进度、批注和主笔记，补传远端缺失的 PDF；远端更新需要强 ETag 和条件写入。仅本机的冲突副本需先合并才能同步。本机移除不会删除远端文件，再次同步可恢复。Zotero 填个人库数字 ID 和有相应权限的 API Key，可导入存储在 Zotero 的 PDF 及高亮，或选择本机文献上传 PDF、交换高亮和导出笔记。同步凭据默认仅在面板打开期间保留，勾选记忆后在本次浏览器会话中有效。
- **RootFlowAI**：设置中新增模型配置，选择 `RootFlowAI` 预设，默认地址 `https://us.rootflowai.com/v1`、模型 `deepseek-v4.1-flash`。填入自己的 Key，点检测模型授予站点权限，再在场景路由中选择 PDF 或 X 写作模型。若只允许指定服务处理论文，请关闭 Google 翻译兜底。

### 5. 原生协议自动探测 & 零浪费本地缓存
- 原生支持 **Gemini**（自动过滤思考片段 + 翻译场景关闭多余思考延迟）、**Anthropic Claude**、**OpenAI**、**DeepSeek**、**OpenRouter**、自定义中转与本机 **Ollama**。
- 填完地址和 Key 后 0 Token 自动探测协议与模型列表，支持可搜索下拉/手输模型 ID；支持分场景路由（阅读用快模型、写作指定旗舰模型），未配置 API Key 时也支持免费谷歌翻译即开即用。
- **严格按「渠道 + 模型」隔离的 64 位 IndexedDB LRU 缓存**（上限 10,000 条），带累计省字统计、同批重复去重与 JSON 导出/导入备份。
- 完整支持 **简体中文 / 繁體中文 / English / 日本語 / 한국어** 5 种界面语言。

---

## 安装方式

### 方式 1：浏览器应用商店一键安装（推荐）
- **Chrome / Brave / Arc 等 Chromium 内核浏览器**：[前往 Chrome 网上应用店安装](https://chromewebstore.google.com/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/nliahaoealjcajafmbnenchhlpcfmoha)
- **Microsoft Edge**：[前往 Microsoft Edge 扩展商店安装](https://microsoftedge.microsoft.com/addons/detail/paraline-%E2%80%94-ai-%E5%8F%8C%E8%AF%AD%E8%AF%BB%E5%86%99/miiboaknpbggiapgejeephfimopekmfk)

### 方式 2：直接下载 Release 压缩包
1. 前往 [GitHub Releases](https://github.com/RyanWeb31110/paraline/releases/latest) 下载最新扩展 ZIP 包并解压。
2. 打开 `chrome://extensions`（或 `edge://extensions`），开启右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择解压后的目录即可。

### 方式 3：源码本地构建

```bash
git clone https://github.com/RyanWeb31110/paraline.git
cd paraline
pnpm install
pnpm run build     # 构建扩展到 dist/
pnpm run zip       # 打包商店上传包 release/paraline-v0.6.0.zip
pnpm run test      # 运行单元测试
pnpm test:extension # 用 Playwright Chromium 或通过 CHROMIUM_PATH 指定 Chrome for Testing
```

---

## 社区致谢

感谢 **[LINUX DO](https://linux.do/)** 开源社区的启发、交流与支持！欢迎佬友们提 Issue、讨论需求或提交 PR。

## 隐私与开源协议

Paraline **无任何开发者后端服务器、无账号体系、无任何统计埋点**，所有配置与缓存仅存于你的本地浏览器，详见 [隐私政策](./PRIVACY.md)。

本项目基于 [MIT License](./LICENSE) 开源，欢迎 Star、Issue 与 PR！
