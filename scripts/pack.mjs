import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = resolve(ROOT, 'dist');
const RELEASE = resolve(ROOT, 'release');
const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));

mkdirSync(RELEASE, { recursive: true });
const outZip = resolve(RELEASE, `paraline-v${pkg.version}.zip`);
rmSync(outZip, { force: true });

execFileSync('zip', ['-r', '-q', outZip, '.'], { cwd: DIST, stdio: 'inherit' });
console.log(`✓ Packaged Chrome/Edge Web Store archive → release/paraline-v${pkg.version}.zip`);
