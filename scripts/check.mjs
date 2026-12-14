// Verificação leve: sintaxe dos módulos JS, JSON válido e consistência do Service Worker.
import { readdirSync, statSync, existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, relative } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let errors = 0;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const full = join(dir, name);
    const info = statSync(full);
    if (info.isDirectory()) walk(full, out);
    else if (['.js', '.mjs'].includes(extname(name))) out.push(full);
  }
  return out;
}

// 1) Sintaxe de todos os módulos JS
for (const file of walk(root)) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (e) {
    errors++;
    console.error('✗ syntax', relative(root, file), '\n', String(e.stderr || e.message).split('\n').slice(0, 3).join('\n'));
  }
}

// 2) JSON válido
for (const f of ['package.json', 'manifest.json']) {
  try { JSON.parse(readFileSync(join(root, f), 'utf8')); }
  catch (e) { errors++; console.error('✗ json', f, e.message); }
}

// 3) Arquivos do precache do Service Worker existem
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const shell = (sw.match(/const SHELL = \[([\s\S]*?)\];/) || [])[1] || '';
for (const m of shell.matchAll(/'([^']+)'/g)) {
  const p = m[1];
  if (p === './') continue;
  if (!existsSync(join(root, p))) { errors++; console.error('✗ sw precache ausente:', p); }
}

if (errors) { console.error(`\n${errors} problema(s) encontrado(s).`); process.exit(1); }
console.log('✓ check ok — sintaxe, JSON e precache do SW consistentes.');
