// Gera os ícones PNG do PWA a partir de assets/icons/icon.svg.
// Ferramenta de build apenas — não faz parte do app em produção.
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'assets', 'icons', 'icon.svg');
const outDir = join(root, 'assets', 'icons');

const sizes = [16, 32, 48, 152, 167, 180, 192, 256, 384, 512];

const svg = await readFile(src);

for (const size of sizes) {
  const out = join(outDir, `icon-${size}.png`);
  await sharp(svg, { density: 384 })
    .resize(size, size, { fit: 'cover' })
    .png({ compressionLevel: 9 })
    .toFile(out);
  console.log('ok', `icon-${size}.png`);
}

// apple-touch-icon padrão (180) com nome canônico
await sharp(svg, { density: 384 })
  .resize(180, 180, { fit: 'cover' })
  .png({ compressionLevel: 9 })
  .toFile(join(outDir, 'apple-touch-icon.png'));
console.log('ok', 'apple-touch-icon.png');
