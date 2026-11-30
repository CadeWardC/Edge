// node Arcade/test/site.test.mjs
// Builds the site the way the publish workflow does and checks that the menu and every game are where the
// menu's links and its offline list expect them, and that a stamped release asks only for files that exist.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = join(mkdtempSync(join(tmpdir(), 'site-')), 'site');
execFileSync(join(root, 'Arcade/tools/build.sh'), [out, 'test123456'], { cwd: root, stdio: 'pipe' });

const missing = [], need = (dir, f) => { const p = join(out, dir, f.split('?')[0]); if (!existsSync(p) || (f.endsWith('/') && !existsSync(join(p, 'index.html')))) missing.push(join(dir, f)); };
const html = readFileSync(join(out, 'index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) need('', m[1]);
const games = [...html.matchAll(/class="game" href="([^"]+)\/"/g)].map(m => m[1]);
for (const dir of ['', ...games]) {
  const sw = readFileSync(join(out, dir, 'sw.js'), 'utf8');
  if (!sw.includes("const VERSION = 'test123456'")) missing.push(join(dir, 'sw.js') + ' (not stamped)');
  const v = dir ? '?v=test123456' : '';
  for (const m of sw.slice(sw.indexOf('ASSETS'), sw.indexOf('];')).matchAll(/'([^']+)'/g)) if (m[1] !== './') need(dir, m[1]);
  if (dir) {
    const page = readFileSync(join(out, dir, 'index.html'), 'utf8');
    if (!page.includes('js/main.js' + v)) missing.push(join(dir, 'index.html') + ' (main.js not stamped)');
    if (!page.includes('href="../"')) missing.push(join(dir, 'index.html') + ' (no link back to the menu)');
    if (existsSync(join(out, dir, 'test'))) missing.push(join(dir, 'test') + ' (should not be published)');
  }
}
rmSync(dirname(out), { recursive: true, force: true });
for (const f of missing) console.error('WRONG', f);
if (missing.length || games.length < 2) { console.error('the site is not complete'); process.exit(1); }
console.log(`the menu and ${games.length} games (${games.join(', ')}) are in place`);
