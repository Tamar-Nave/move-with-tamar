// Run after `expo export -p web`. Expo writes <html lang="en"> into every page, so Chrome / Samsung Internet on
// Android treat the Hebrew app as English and auto-translate it (garbled words, added niqqud, lost spaces).
// This marks every exported page as Hebrew / RTL / do-not-translate. A custom +html.tsx can't be used for this:
// in Expo SDK 58 it drops the <script src> tags of the app bundle (blank screen). So we edit the output instead,
// and fail loudly if anything looks wrong.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const OLD = '<html lang="en">';
const NEW = '<html lang="he" dir="rtl" translate="no" class="notranslate">';
const META = '<meta name="google" content="notranslate"/>';

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : [];
  });
}

const files = walk(dist);
if (files.length === 0) throw new Error('no html files in ' + dist);
for (const f of files) {
  let t = readFileSync(f, 'utf8');
  if (t.includes(NEW)) continue; // already done
  if (!t.includes(OLD)) throw new Error('unexpected <html> tag in ' + f);
  const scriptsBefore = (t.match(/<script[^>]*\ssrc=/g) ?? []).length;
  t = t.replace(OLD, NEW).replace('<head>', '<head>' + META);
  const scriptsAfter = (t.match(/<script[^>]*\ssrc=/g) ?? []).length;
  if (scriptsBefore !== scriptsAfter || !t.includes(META)) throw new Error('edit check failed in ' + f);
  writeFileSync(f, t);
}
const index = readFileSync(join(dist, 'index.html'), 'utf8');
if (!/<script[^>]*\ssrc=/.test(index)) throw new Error('index.html has no app script tags');
console.log('marked ' + files.length + ' pages as Hebrew/no-translate');
