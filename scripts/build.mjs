import { build } from 'vite';
import preact from '@preact/preset-vite';
import tailwindcss from '@tailwindcss/vite';
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = resolve(ROOT, 'dist');

const alias = {
  '@': resolve(ROOT, 'src'),
};

async function main() {
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });

  // 1. Extension UI pages (Popup, Options, PDF Bilingual Viewer) + public/ assets (manifest & icons)
  console.log('[1/3] Building extension pages (popup, options, pdf-viewer)...');
  await build({
    root: ROOT,
    base: './',
    plugins: [preact(), tailwindcss()],
    resolve: { alias },
    publicDir: resolve(ROOT, 'public'),
    build: {
      outDir: DIST,
      emptyOutDir: false,
      sourcemap: false,
      rollupOptions: {
        input: {
          popup: resolve(ROOT, 'popup.html'),
          options: resolve(ROOT, 'options.html'),
          'pdf-viewer': resolve(ROOT, 'pdf-viewer.html'),
        },
      },
    },
    logLevel: 'warn',
  });

  // 2. Background Service Worker (single ESM bundle)
  console.log('[2/3] Building MV3 background service worker...');
  await build({
    root: ROOT,
    configFile: false,
    resolve: { alias },
    publicDir: false,
    build: {
      outDir: DIST,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: resolve(ROOT, 'src/background/index.ts'),
        formats: ['es'],
        fileName: () => 'background.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
    logLevel: 'warn',
  });

  // 3. Self-contained IIFE Content Scripts (Web, Video, X)
  const contentEntries = [
    { name: 'content-web', entry: 'src/content/web/index.tsx', usePreact: true },
    { name: 'content-video-main', entry: 'src/content/video/main.ts', usePreact: false },
    { name: 'content-video', entry: 'src/content/video/index.tsx', usePreact: true },
    { name: 'content-x-main', entry: 'src/content/x/main.ts', usePreact: false },
    { name: 'content-x', entry: 'src/content/x/index.tsx', usePreact: true },
  ];

  console.log('[3/3] Building content scripts (Web, Video, X)...');
  for (const item of contentEntries) {
    await build({
      root: ROOT,
      configFile: false,
      plugins: item.usePreact ? [preact()] : [],
      resolve: { alias },
      publicDir: false,
      define: {
        'process.env.NODE_ENV': '"production"',
      },
      build: {
        outDir: DIST,
        emptyOutDir: false,
        sourcemap: false,
        cssCodeSplit: false,
        lib: {
          entry: resolve(ROOT, item.entry),
          name: item.name.replace(/-/g, '_'),
          formats: ['iife'],
          fileName: () => `${item.name}.js`,
        },
        rollupOptions: {
          output: {
            inlineDynamicImports: true,
          },
        },
      },
      logLevel: 'warn',
    });
  }

  // 4. Copy pdfjs-dist worker for offline/sandboxed PDF rendering
  const pdfWorkerSrc = resolve(ROOT, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs');
  if (existsSync(pdfWorkerSrc)) {
    copyFileSync(pdfWorkerSrc, resolve(DIST, 'pdf.worker.min.mjs'));
    for (const asset of ['cmaps', 'standard_fonts', 'wasm', 'LICENSE']) {
      cpSync(resolve(ROOT, 'node_modules/pdfjs-dist', asset), resolve(DIST, 'pdfjs', asset), {
        recursive: true,
        filter: source => !source.endsWith('.wasm') && !source.endsWith('quickjs-eval.js'),
      });
    }
  } else {
    console.warn('Warning: pdf.worker.min.mjs not found in node_modules/pdfjs-dist/build/');
  }

  mkdirSync(resolve(DIST, 'licenses'), { recursive: true });
  for (const name of ['@noble/hashes', 'dompurify', 'idb', 'katex', 'lucide-preact', 'marked', 'preact']) {
    const source = resolve(ROOT, 'node_modules', name, name === 'marked' ? 'LICENSE.md' : 'LICENSE');
    copyFileSync(source, resolve(DIST, 'licenses', `${name.replace('/', '-')}.txt`));
  }
  copyFileSync(resolve(ROOT, 'LICENSE'), resolve(DIST, 'LICENSE'));
  console.log('✓ Paraline build complete → dist/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
