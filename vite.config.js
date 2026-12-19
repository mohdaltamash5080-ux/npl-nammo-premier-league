import { defineConfig } from 'vite';

// `CDN_THREE=1 npm run build` → loads three.js from jsDelivr through an import map instead of
// bundling it (smaller upload, used for the Vercel deployment). Default build bundles everything.
const CDN = process.env.CDN_THREE === '1';
const THREE_VERSION = '0.187.0';
const cdnBase = `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}`;

const importMap = {
  name: 'three-import-map',
  transformIndexHtml(html) {
    if (!CDN) return html;
    const map = { imports: { three: `${cdnBase}/build/three.module.js`, 'three/examples/jsm/': `${cdnBase}/examples/jsm/` } };
    return html.replace('<head>', `<head>\n    <script type="importmap">${JSON.stringify(map)}</script>`);
  },
};

// Relative base so the build works from any sub-path (itch.io, GitHub Pages, a CDN folder…)
export default defineConfig({
  base: './',
  server: { host: true },
  plugins: [importMap],
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      external: CDN ? [/^three($|\/)/] : [],
      // CDN build: split app code by folder so every file stays small (upload limits)
      output: CDN ? {
        manualChunks(id) {
          const m = id.match(/src\/(characters|world|gameplay|core|ui|camera|fx|audio|replay)\//);
          if (!m) return undefined;
          return { characters: 'chars', world: 'world', gameplay: 'play', camera: 'play', fx: 'world', replay: 'play' }[m[1]] || 'core';
        },
      } : {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
        },
      },
    },
  },
});
