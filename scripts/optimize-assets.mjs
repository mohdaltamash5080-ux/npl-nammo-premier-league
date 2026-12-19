// Compresses every raw .glb in /assets-src into /public/assets/models using glTF-Transform:
//   - Meshopt geometry compression + quantization
//   - WebP textures resized to max 1024px (use --texture-compress ktx2 if you have `toktx` installed)
// Usage:  npm run optimize-assets
import { readdirSync, mkdirSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = resolve(root, 'assets-src');
const outDir = resolve(root, 'public/assets/models');

if (!existsSync(srcDir)) {
  console.log('Put your downloaded .glb files in /assets-src first (see README).');
  process.exit(0);
}
mkdirSync(outDir, { recursive: true });

for (const file of readdirSync(srcDir).filter((f) => f.endsWith('.glb'))) {
  const input = resolve(srcDir, file);
  const output = resolve(outDir, file);
  const cmd = `npx --yes @gltf-transform/cli optimize "${input}" "${output}" --compress meshopt --texture-compress webp --texture-size 1024`;
  console.log('>', cmd);
  execSync(cmd, { stdio: 'inherit' });
}
console.log('Done. Optimised models are in public/assets/models');
