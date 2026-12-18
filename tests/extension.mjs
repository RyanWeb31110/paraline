import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const extension = resolve('dist');
const browser = await chromium.launchPersistentContext('', {
  headless: true, channel: 'chromium', executablePath: process.env.CHROMIUM_PATH || undefined,
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
browser.setDefaultTimeout(7000);
const errors = [];
const modelRequests = [];
const dav = new Map();
let delay = 0;
const server = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Headers', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT');
  response.setHeader('Access-Control-Expose-Headers', 'ETag');
  if (request.method === 'OPTIONS') return response.end();
  if (request.url.startsWith('/dav/')) {
    const stored = dav.get(request.url);
    if (request.method === 'PUT') {
      const header = request.headers[stored ? 'if-match' : 'if-none-match'];
      if (header !== (stored?.etag ?? '*')) response.statusCode = 412;
      else dav.set(request.url, { body, etag: `"${crypto.randomUUID()}"` });
      return response.end();
    }
    if (!stored) response.statusCode = 404;
    else response.setHeader('ETag', stored.etag);
    return response.end(stored?.body);
  }
  const payload = JSON.parse(body);
  modelRequests.push(payload);
  if (delay) await new Promise(resolve => setTimeout(resolve, delay));
  const [system, user] = payload.messages.map(message => message.content);
  let content = 'Finding sourced to page two [2:1]';
  if (Array.isArray(user)) content = system.includes('LaTeX') ? 'a^2+b^2' : '| Year | Value |\n|---|---|\n| 2026 | 7 |';
  else if (system.includes('NOTE:')) content = '@@1\nNOTE: test\nTEXT:\nMy translated post';
  else if (user.includes('@@1')) content = Array.from({ length: 50 }, (_, index) => `@@${index + 1}\n译文 ${index + 1}`).join('\n');
  response.setHeader('Content-Type', 'text/event-stream');
  response.end(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;

try {
  const worker = browser.serviceWorkers()[0] ?? await browser.waitForEvent('serviceworker');
  const root = new URL(worker.url()).host;
  await worker.evaluate(async endpoint => {
    await chrome.storage.local.set({ paraline_settings_v1: {
      uiLang: 'zh-CN', targetLang: 'zh-CN', fallbackToGoogle: false,
      activeProfileId: 'local', profiles: [{ id: 'local', provider: 'custom', label: 'offline', apiType: 'openai', base: endpoint, model: 'test', apiKey: '' }],
      xComposer: { interceptSend: true, enabled: true },
    } });
  }, base);
  const page = await browser.newPage();
  page.on('pageerror', error => { errors.push(error); console.error(error); });
  const button = name => page.getByRole('button', { name, exact: true });
  await page.route('https://x.com/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html>
    <div><div data-testid="tweetTextarea_0" contenteditable="true"><div data-block="true">今天发中文</div><div data-block="true"><br></div><div data-block="true">保留空行</div></div><button data-testid="tweetButton">Post</button></div>
    <div><div data-testid="tweetTextarea_1" contenteditable="true">中文回复</div><button data-testid="tweetButtonInline">Reply</button></div>` }));
  await page.goto('https://x.com/test-post');
  await page.evaluate(() => {
    window.posts = [];
    for (const editor of document.querySelectorAll('[contenteditable]')) {
      class Draft {
        static push(_state, next) { return next; }
        static moveFocusToEnd(next) { return next; }
        static createFromText(text) { return text; }
        getCurrentContent() { return this; }
      }
      editor.__reactFiberMock = { memoizedProps: { editorState: new Draft(), onChange: value => { editor.innerText = value; } } };
      const post = () => {
        const blocks = editor.querySelectorAll('[data-block]');
        window.posts.push(blocks.length ? Array.from(blocks, block => block.textContent).join('\n') : editor.innerText);
      };
      editor.parentElement.querySelector('button[data-testid]').onclick = post;
      editor.onkeydown = event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) post(); };
    }
  });
  const trigger = page.locator('[data-paraline-x="compose"]').first();
  await trigger.waitFor();
  await button('Post').click();
  await button('Reply').click();
  const editor = page.locator('[contenteditable]').first();
  await editor.press('Meta+Enter');
  await editor.press('Control+Enter');
  assert.equal(modelRequests.length, 0);
  const original = '今天发中文\n\n保留空行';
  assert.deepEqual(await page.evaluate(() => window.posts), [original, '中文回复', original, original]);
  await trigger.click();
  assert.equal(await button('恢复原文').count(), 0);
  await page.locator('.plx-body').first().click();
  assert.equal(await editor.innerText(), 'My translated post');
  await button('恢复原文').click();
  assert.equal(await editor.innerText(), original);
  assert.equal(await page.evaluate(() => window.posts.length), 4);
  await button('Post').click();
  assert.equal(await page.evaluate(() => window.posts.at(-1)), original);
  await page.locator('.plx-body').first().click();
  await button('Post').click();
  assert.equal(await page.evaluate(() => window.posts.at(-1)), 'My translated post');
  const beforeReopen = modelRequests.length;
  await editor.fill('Edited version');
  await page.keyboard.press('Escape');
  await trigger.click();
  await button('恢复原文').click();
  assert.equal(await editor.innerText(), original);
  assert.equal(modelRequests.length, beforeReopen);
  await page.locator('.plx-body').first().click();
  await page.keyboard.press('Escape');
  await editor.fill('');
  await editor.fill('另一条草稿');
  await trigger.click();
  await page.locator('.plx-body').first().waitFor();
  assert.equal(await button('恢复原文').count(), 0);
  assert.equal(modelRequests.length, beforeReopen + 1);
  console.log('X: native post/reply, shortcuts, restore and apply passed');

  await page.route('https://arxiv.org/**', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <a href="#content">Skip</a><a href="/pdf/1706.03762">Mobile</a><a href="/abs/1706.03762v1">v1</a>
    <a aria-describedby="download-button-info" href="/pdf/1706.03762">View PDF</a><a href="?context=cs">cs</a>` }));
  await page.goto('https://arxiv.org/abs/1706.03762');
  await page.locator('a[aria-describedby] + [data-paraline-paper]').waitFor();
  assert.equal(await page.locator('[data-paraline-paper]').count(), 1);

  await page.goto('about:blank');
  await page.setContent(`<title>Notes on estimation</title><style>section {break-after:page} p {font:16px/1.6 Georgia}</style>
    <section><h1>Notes on estimation</h1>${Array.from({ length: 12 }, (_, index) => `<p>Experiment ${index + 1}. We measured the results of a controlled experiment under three conditions. This sentence is a selectable passage.</p>`).join('')}</section>
    <section><h1>Findings</h1><p>The result was seven.</p></section>`);
  const file = await page.pdf({ format: 'A4', margin: { top: '35px', bottom: '35px', left: '48px', right: '48px' } });
  await page.goto(`chrome-extension://${root}/pdf-viewer.html`);
  await page.locator('input[type=file]:enabled').setInputFiles({ name: 'study.pdf', mimeType: 'application/pdf', buffer: file });
  await page.locator('.paper-text span').first().waitFor();
  const originalPage = page.url();
  assert.ok(await page.locator('.paper-sheet canvas').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.some((byte, index) => index % 4 === 0 && byte < 100 && pixels[index + 3] > 200);
  }));
  await button('翻译当前页').click();
  await page.locator('.passages').getByText('译文 1', { exact: true }).first().waitFor();
  await button('重译').waitFor();
  await button('翻译全文').waitFor();
  assert.equal(await page.locator('.full-progress').count(), 0);
  if (process.env.PAPER_PREVIEW) await page.screenshot({ path: `${process.env.PAPER_PREVIEW}/reader.png` });
  const selectText = () => page.locator('.paper-text span').first().dblclick();
  await selectText();
  await page.locator('.selection-bar .swatch').first().click();
  await page.getByPlaceholder('添加批注').fill('revisit');
  await button('笔记').click();
  await page.locator('.notebook').fill('# Review\n\n**important**');
  await button('预览').click();
  assert.equal(await page.locator('.markdown strong').innerText(), 'important');
  await button('概览').click();
  await button('生成论文概览').click();
  await button('[2:1]').click();
  await page.locator('.paper-text').getByText('Findings').waitFor();
  await page.locator('i.focus').first().waitFor();
  await button('问答').click();
  await page.locator('.paper-chat textarea').fill('How many?');
  await button('提问').click();
  await button('[2:1]').waitFor();
  assert.ok(modelRequests.at(-1).messages[1].content.includes('Experiment 1'));
  await page.locator('.reader-head select').selectOption('en');
  await button('[2:1]').waitFor();
  await page.locator('.reader-head select').selectOption('zh-CN');
  await button('[2:1]').waitFor();
  for (const [name, expected] of [['公式转 LaTeX', 'a^2+b^2'], ['提取表格', 'Year']]) {
    await button('框选区域').click();
    const bounds = await page.locator('.paper-sheet').boundingBox();
    await page.mouse.move(bounds.x + 25, bounds.y + 25);
    await page.mouse.down();
    await page.mouse.move(bounds.x + 250, bounds.y + 155);
    await page.mouse.up();
    await button(name).click();
    await page.locator('.paper-answer').filter({ hasText: expected }).waitFor();
  }
  await page.reload();
  await page.locator('.paper-text').getByText('Findings').waitFor();
  await button('问答').click();
  await button('[2:1]').waitFor();
  assert.equal(await page.locator('.paper-answer').count(), 3);
  await button('概览').click();
  await button('[2:1]').waitFor();
  const other = await browser.newPage();
  await other.goto(originalPage);
  await other.getByRole('button', { name: '笔记', exact: true }).click();
  await button('笔记').click();
  await page.locator('.notebook').fill('First tab note');
  await page.getByTitle('文献库').click();
  await page.locator('.paper-title').waitFor();
  await other.locator('.notebook').fill('Other tab note');
  await other.locator('.note-conflicts summary').click();
  assert.equal(await other.locator('.note-conflicts pre').innerText(), 'First tab note');
  await other.getByRole('button', { name: '合并到笔记' }).click();
  await other.locator('.note-conflicts').waitFor({ state: 'detached' });
  await other.close();
  await page.locator('.paper-title').click();
  await button('笔记').click();
  assert.equal(await page.locator('.notebook').inputValue(), 'Other tab note\n\n---\n\nFirst tab note');
  await page.getByRole('button', { name: /批注/ }).click();
  assert.equal(await page.getByPlaceholder('添加批注').inputValue(), 'revisit');
  await page.locator('.mark-source').click();
  await page.locator('.paper-text').getByText('Notes on estimation').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  if (process.env.PAPER_PREVIEW) await page.screenshot({ path: `${process.env.PAPER_PREVIEW}/mobile.png` });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.setViewportSize({ width: 1280, height: 800 });
  await button('翻译').click();
  await page.getByTitle('连续阅读').click();
  await page.locator('[data-slot="2"]').scrollIntoViewIfNeeded();
  await page.locator('.paper-scroll').evaluate(element => { element.scrollTop = element.scrollHeight; });
  await page.waitForFunction(() => document.querySelector('.pager input')?.value === '2');
  await page.locator('.passages').getByText('Findings').waitFor();
  await page.getByTitle('连续阅读').click();
  const beforeFull = modelRequests.length;
  page.once('dialog', dialog => dialog.accept());
  await button('翻译全文').click();
  await page.getByTitle('导出全文 Markdown').waitFor();
  assert.equal(modelRequests.length, beforeFull + 1);
  const [fullExport] = await Promise.all([page.waitForEvent('download'), page.getByTitle('导出全文 Markdown').click()]);
  const contents = await readFile(await fullExport.path(), 'utf8');
  assert.ok(contents.includes('Experiment 1') && contents.includes('Findings') && contents.includes('译文 1'));
  await page.locator('.reader-head select').selectOption('ja');
  await button('翻译全文').waitFor();
  const beforePause = modelRequests.length;
  delay = 450;
  page.once('dialog', dialog => dialog.accept());
  await button('翻译全文').click();
  await button('暂停').click();
  await button('继续翻译').waitFor();
  delay = 0;
  assert.equal(modelRequests.length, beforePause + 1);
  await page.reload();
  await page.locator('.reader-head select').selectOption('ja');
  await button('继续翻译').click();
  await page.getByTitle('导出全文 Markdown').waitFor();
  assert.equal(modelRequests.slice(beforePause).filter(request => request.messages[1].content.includes('Experiment 1.')).length, 1);
  page.once('dialog', dialog => dialog.accept());
  await page.getByTitle('清除全文进度').click();
  await button('翻译全文').waitFor();
  await page.locator('.reader-head select').selectOption('zh-CN');
  await page.getByTitle('导出全文 Markdown').waitFor();
  console.log('Reader: multi-tab edits, history, continuous mode, whole-paper resume and export passed');
  await page.getByTitle('文献库').click();
  await page.locator('.library-item').waitFor();
  console.log('PDF: text, translation, annotations, notes, citations, vision payloads and reload passed');

  await page.evaluate(() => { chrome.permissions.request = async () => true; });
  const sync = async (again = false) => {
    await button('同步').click();
    const url = page.getByRole('dialog').getByPlaceholder('https://', { exact: true });
    if (again) {
      await page.waitForFunction(() => document.querySelector('.sheet input[type=url]').value.endsWith('/dav/'));
      assert.equal(await url.inputValue(), `${base}/dav/`);
    } else {
      await url.fill(`${base}/dav/`);
      await page.locator('.session-option input').check();
    }
    await button('双向同步全部文献与笔记').click();
    await page.getByText(/同步完成/).waitFor();
    await page.getByTitle('关闭').click();
  };
  await sync();
  assert.equal(dav.size, 2);
  const filePath = [...dav.keys()].find(path => path.endsWith('.pdf'));
  dav.delete(filePath);
  await sync(true);
  assert.deepEqual(dav.get(filePath)?.body, file);
  const index = JSON.parse(dav.get('/dav/paraline-paper-v1.json').body);
  assert.equal(index.papers[0].note, 'Other tab note\n\n---\n\nFirst tab note');
  assert.ok(!JSON.stringify(index).includes('How many?'));
  page.once('dialog', dialog => dialog.accept());
  await page.getByTitle('删除').click();
  await page.locator('.library-item').waitFor({ state: 'detached' });
  await sync();
  await page.locator('.library-item').waitFor();
  assert.equal(await page.locator('.library-item').count(), 1);
  assert.deepEqual(errors, []);
  console.log('WebDAV: conditional upload and fresh download passed');

  await page.evaluate(() => {
    const items = new Map();
    const headers = [];
    const storage = new URL('https://test.s3.amazonaws.com/upload');
    let pdf;
    window.zoteroLog = { writes: [], headers };
    window.fetch = async (input, options = {}) => {
      const url = new URL(input);
      headers.push([url.hostname, new Headers(options.headers).has('Authorization')]);
      if (url.href === storage.href) {
        pdf = options.body;
        return new Response(null, { status: 204 });
      }
      if (url.hostname !== 'api.zotero.org') throw new Error('Unexpected destination');
      if (options.method === 'POST' && url.pathname.endsWith('/file')) {
        if (options.body.has('upload')) return new Response(null, { status: 204 });
        return Response.json({ url: storage, prefix: '', suffix: '', contentType: 'application/pdf', uploadKey: 'local' });
      }
      if (options.method === 'POST') {
        const [data] = JSON.parse(options.body);
        const key = data.key ?? String(items.size + 1).padStart(8, '0');
        window.zoteroLog.writes.push(data.itemType);
        const row = { data, key, version: 1 };
        items.set(key, row);
        return Response.json({ successful: { 0: row } });
      }
      if (url.pathname.endsWith('/file')) return new Response(pdf);
      if (url.pathname.endsWith('/children')) return Response.json([...items.values()].filter(item => item.data.itemType === 'annotation'));
      return Response.json([...items.values()].filter(item => item.data.itemType === 'attachment'));
    };
  });
  await button('同步').click();
  await button('Zotero').click();
  await page.getByLabel('Zotero User ID').fill('12345');
  await page.getByLabel('Zotero API Key').fill(crypto.randomUUID());
  await page.locator('.sheet select').selectOption({ index: 1 });
  const upload = button('同步所选 PDF、批注并导出笔记');
  await upload.click();
  await page.getByText('同步完成').waitFor();
  await button('浏览个人库').click();
  await button('导入').click();
  await page.getByText('同步完成').waitFor();
  await upload.click();
  await page.getByText('同步完成').waitFor();
  const { writes, headers } = await page.evaluate(() => window.zoteroLog);
  assert.deepEqual(writes, ['journalArticle', 'attachment', 'annotation', 'note']);
  assert.ok(headers.every(([host, auth]) => auth === (host === 'api.zotero.org')));
  assert.deepEqual(errors, []);
  console.log('Zotero: local mock file upload, import, deduplication and scoped authorization passed');

  await worker.evaluate(async () => {
    await chrome.storage.local.set({ paraline_settings_v1: { profiles: [], cacheEnabled: true, fallbackToGoogle: true } });
    self.fetch = async input => {
      if (new URL(input).hostname !== 'translate.googleapis.com') throw new Error('Unexpected translation engine');
      return Response.json([[['翻页缓存']]]);
    };
  });
  const restored = await page.evaluate(async () => {
    const request = { domain: 'pdf', targetLang: 'zh-CN', items: [{ id: 1, text: 'Cache across PDF pages' }] };
    await new Promise((resolve, reject) => {
      const port = chrome.runtime.connect({ name: 'paraline-batch' });
      port.onMessage.addListener(message => {
        if (message.type !== 'done') return;
        port.disconnect();
        if (message.error) reject(new Error(message.error));
        else resolve();
      });
      port.onDisconnect.addListener(() => reject(new Error('Translation disconnected')));
      port.postMessage({ ...request, type: 'batch', req: 1 });
    });
    return chrome.runtime.sendMessage({ ...request, type: 'lookupCache' });
  });
  assert.equal(restored.hits[1], '翻页缓存');
  console.log('Google PDF translation: cache available immediately after batch completion');
} catch (reason) {
  console.error(await browser.pages().at(-1).locator('body').innerText().catch(() => ''));
  if (process.env.PAPER_PREVIEW) await browser.pages().at(-1).screenshot({ path: `${process.env.PAPER_PREVIEW}/failure.png` });
  throw reason;
} finally {
  await browser.close();
  server.close();
}
