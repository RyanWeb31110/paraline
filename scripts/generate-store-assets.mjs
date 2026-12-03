import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const docsAssetsDir = path.join(rootDir, 'docs', 'assets');
const releaseDir = path.join(rootDir, 'release');
fs.mkdirSync(docsAssetsDir, { recursive: true });
fs.mkdirSync(releaseDir, { recursive: true });

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];
const chromeBin = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chromeBin) {
  console.error('Could not find Chrome/Edge binary to render PNG store assets.');
  process.exit(1);
}

const LOGO_SVG = (size = 56) => `
<svg viewBox="0 0 128 128" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="pl-bg" x1="12" y1="8" x2="116" y2="120" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#4f46e5"/>
      <stop offset="55%" stop-color="#3b82f6"/>
      <stop offset="100%" stop-color="#06b6d4"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="120" height="120" rx="30" fill="url(#pl-bg)"/>
  <rect x="28" y="39" width="60" height="15" rx="7.5" fill="#ffffff"/>
  <rect x="40" y="74" width="60" height="15" rx="7.5" fill="#ffffff" fill-opacity="0.82"/>
</svg>`;

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", "PingFang SC", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
`;

// 1. Small Promo Tile (440x280)
const smallPromoHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
${BASE_CSS}
body {
  background: radial-gradient(circle at 12% 14%, rgba(79, 70, 229, 0.34), transparent 55%),
              radial-gradient(circle at 92% 90%, rgba(6, 182, 212, 0.32), transparent 55%),
              linear-gradient(135deg, #0b1020 0%, #111827 58%, #0c1729 100%);
  color: #f8fafc;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 26px 28px;
  position: relative;
}
.grid {
  position: absolute; inset: 0;
  background-image: linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px);
  background-size: 28px 28px;
}
.top { position: relative; z-index: 1; display: flex; align-items: center; gap: 14px; }
.brand-name { font-size: 30px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.05; }
.brand-sub { font-size: 13px; color: #94a3b8; font-weight: 500; margin-top: 3px; }
.mid { position: relative; z-index: 1; }
.headline {
  font-size: 20px; font-weight: 700; line-height: 1.32; letter-spacing: -0.02em;
  background: linear-gradient(90deg, #ffffff 20%, #a5f3fc 100%);
  -webkit-background-clip: text; -webkit-text-fill-color: transparent;
}
.pills { position: relative; z-index: 1; display: flex; flex-wrap: wrap; gap: 7px; }
.pill {
  font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
  background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14);
  color: #e2e8f0;
}
.pill.accent {
  background: rgba(79,70,229,0.28); border-color: rgba(129,140,248,0.45); color: #c7d2fe;
}
</style></head><body>
  <div class="grid"></div>
  <div class="top">
    ${LOGO_SVG(52)}
    <div>
      <div class="brand-name">Paraline</div>
      <div class="brand-sub">AI Read &amp; Write · Open Source</div>
    </div>
  </div>
  <div class="mid">
    <div class="headline">Bilingual Reading &amp; 5-Style<br/>Native Writing in 20+ Languages</div>
  </div>
  <div class="pills">
    <span class="pill accent">Own API Key · $0/mo</span>
    <span class="pill">Web</span>
    <span class="pill">X</span>
    <span class="pill">YouTube</span>
    <span class="pill">PDF</span>
  </div>
</body></html>`;

// Shared rich hero template for 1280x640 (GitHub Social Preview) & 1400x560 (Chrome Web Store Marquee)
function buildHeroBanner({ width, height, badgeText, compact }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${BASE_CSS}
body {
  width: ${width}px;
  height: ${height}px;
  background: radial-gradient(circle at 8% 15%, rgba(79, 70, 229, 0.34), transparent 48%),
              radial-gradient(circle at 88% 85%, rgba(6, 182, 212, 0.28), transparent 50%),
              linear-gradient(135deg, #090e1c 0%, #0f172a 55%, #0a1426 100%);
  color: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${compact ? '42px 64px' : '54px 68px'};
  gap: 48px;
  position: relative;
}
.grid {
  position: absolute; inset: 0;
  background-image: linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px);
  background-size: 36px 36px;
}
.left {
  position: relative; z-index: 2;
  flex: 1.05;
  display: flex; flex-direction: column; gap: ${compact ? '18px' : '22px'};
}
.brand-row { display: flex; align-items: center; gap: 16px; }
.brand-text { font-size: 38px; font-weight: 800; letter-spacing: -0.03em; }
.mit-badge {
  font-size: 13px; font-weight: 700; padding: 5px 12px; border-radius: 999px;
  background: rgba(16, 185, 129, 0.16); border: 1px solid rgba(16, 185, 129, 0.4);
  color: #6ee7b7; letter-spacing: 0.01em;
}
h1 {
  font-size: ${compact ? '46px' : '50px'};
  font-weight: 800;
  line-height: 1.12;
  letter-spacing: -0.035em;
  color: #ffffff;
}
h1 .grad {
  background: linear-gradient(90deg, #818cf8 0%, #38bdf8 55%, #22d3ee 100%);
  -webkit-background-clip: text; -webkit-text-fill-color: transparent;
}
.desc {
  font-size: ${compact ? '18px' : '19px'};
  line-height: 1.55;
  color: #94a3b8;
  max-width: 560px;
}
.tags { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 4px; }
.tag {
  font-size: 13.5px; font-weight: 600; padding: 7px 14px; border-radius: 999px;
  background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.13);
  color: #e2e8f0;
}
.tag.hi {
  background: rgba(79, 70, 229, 0.25); border-color: rgba(129, 140, 248, 0.45); color: #e0e7ff;
}

.right {
  position: relative; z-index: 2;
  width: ${compact ? '560px' : '500px'};
  display: flex; flex-direction: column; gap: 14px;
}
.card {
  background: rgba(255, 255, 255, 0.96);
  color: #0f172a;
  border-radius: 18px;
  padding: ${compact ? '16px 20px' : '18px 22px'};
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.42), 0 0 0 1px rgba(255, 255, 255, 0.15);
}
.card-head {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 10px;
}
.chip {
  font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px;
  background: linear-gradient(135deg, #4f46e5, #06b6d4); color: #ffffff;
}
.meta { font-size: 11.5px; color: #64748b; font-weight: 600; }
.orig { font-size: 13.5px; color: #334155; line-height: 1.5; }
.trans {
  margin-top: 8px;
  padding-left: 11px;
  border-left: 3px solid #4f46e5;
  font-size: 14px; font-weight: 500; color: #0f172a; line-height: 1.55;
}
.cached-row {
  display: flex; align-items: center; justify-content: space-between;
  margin-top: 10px; padding-top: 8px; border-top: 1px solid #e2e8f0;
  font-size: 11px; color: #64748b;
}
.cached-badge {
  color: #059669; background: #ecfdf5; padding: 2px 7px; border-radius: 6px; font-weight: 700;
}

.compose-card {
  background: rgba(15, 23, 42, 0.86);
  backdrop-filter: blur(14px);
  border: 1px solid rgba(148, 163, 184, 0.24);
  color: #f8fafc;
  border-radius: 18px;
  padding: ${compact ? '15px 18px' : '16px 20px'};
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
}
.style-item {
  margin-top: 9px;
  padding: 9px 12px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.09);
}
.style-item.sel {
  background: rgba(79, 70, 229, 0.22);
  border-color: rgba(129, 140, 248, 0.55);
}
.style-top {
  display: flex; align-items: center; justify-content: space-between;
  font-size: 11.5px; font-weight: 700; color: #c7d2fe; margin-bottom: 4px;
}
.style-body { font-size: 13px; color: #f1f5f9; line-height: 1.45; }
</style></head><body>
  <div class="grid"></div>
  <div class="left">
    <div class="brand-row">
      ${LOGO_SVG(58)}
      <span class="brand-text">Paraline</span>
      <span class="mit-badge">${badgeText}</span>
    </div>
    <h1>Read Globally.<br/><span class="grad">Write Like a Native.</span></h1>
    <div class="desc">
      Own-API-key AI bilingual reading &amp; 5-style multilingual writing for Web, X, YouTube &amp; PDF. Zero subscriptions. 100% local privacy.
    </div>
    <div class="tags">
      <span class="tag hi">20+ Languages</span>
      <span class="tag">Gemini · Claude · OpenAI · Ollama</span>
      <span class="tag">Web · X · Video · PDF</span>
    </div>
  </div>

  <div class="right">
    <div class="card">
      <div class="card-head">
        <span class="chip">Bilingual Reading</span>
        <span class="meta">Web · X Articles · PDF</span>
      </div>
      <div class="orig">Our models demonstrate intrinsic reasoning and code capabilities across scientific workflows.</div>
      <div class="trans">我们的模型在各类科研工作流中展现出原生的推理与编程能力。</div>
      <div class="cached-row">
        <span>Paraline · Gemini / Claude / DeepSeek</span>
        <span class="cached-badge">⚡ 0-Token Cached</span>
      </div>
    </div>

    <div class="compose-card">
      <div class="card-head" style="margin-bottom:4px;">
        <span class="chip">✦ 5-Style Native Writer</span>
        <span class="meta" style="color:#94a3b8;">Draft in any lang → 20 targets</span>
      </div>
      <div class="style-item sel">
        <div class="style-top"><span>1 · Native Casual</span><span style="color:#6ee7b7;">✓ Inserted</span></div>
        <div class="style-body">Just open-sourced Paraline — bring your own API key to read &amp; write across 20+ languages with zero subscriptions.</div>
      </div>
      <div class="style-item">
        <div class="style-top"><span>2 · Punchy &amp; Sharp</span><span style="color:#94a3b8;">88 / 280</span></div>
        <div class="style-body">Stop paying monthly for read-only translators. Read + write in 20+ languages with your own key.</div>
      </div>
    </div>
  </div>
</body></html>`;
}

const assets = [
  { name: 'promo-small-440x280.png', width: 440, height: 280, html: smallPromoHtml },
  {
    name: 'promo-marquee-1400x560.png',
    width: 1400,
    height: 560,
    html: buildHeroBanner({ width: 1400, height: 560, badgeText: 'MIT Open Source · $0/mo', compact: true }),
  },
  {
    name: 'github-social-1280x640.png',
    width: 1280,
    height: 640,
    html: buildHeroBanner({ width: 1280, height: 640, badgeText: 'MIT Open Source', compact: false }),
  },
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paraline-assets-'));
try {
  for (const a of assets) {
    const htmlPath = path.join(tmpDir, `${a.name}.html`);
    const docsPath = path.join(docsAssetsDir, a.name);
    const relPath = path.join(releaseDir, a.name);
    fs.writeFileSync(htmlPath, a.html, 'utf8');
    execFileSync(
      chromeBin,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--window-size=${a.width},${a.height}`,
        `--screenshot=${docsPath}`,
        `file://${htmlPath}`,
      ],
      { stdio: 'pipe' },
    );
    fs.copyFileSync(docsPath, relPath);
    console.log(`✓ Generated docs/assets/${a.name} & release/${a.name} (${a.width}×${a.height})`);
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
