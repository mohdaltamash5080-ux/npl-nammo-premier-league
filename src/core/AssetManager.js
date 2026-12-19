import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Optional external assets. Everything in the game has a procedural fallback, so the game runs
 * with zero downloads; drop GLB files into /public/assets/models with these names to upgrade.
 * See README.md → "External assets" for where to get them.
 */
export const OPTIONAL_ASSETS = {
  batter: 'assets/models/batter.glb',      // rigged humanoid (Mixamo skeleton) with cricket kit
  bowler: 'assets/models/bowler.glb',      // rigged humanoid (Mixamo skeleton)
  fielder: 'assets/models/fielder.glb',    // rigged humanoid (Mixamo skeleton)
  animations: 'assets/models/animations.glb', // clips: Idle, Run, BatStance, Drive, Pull, Cut, Defend, Bowl, Celebrate, Catch, Throw
  bat: 'assets/models/bat.glb',
  stadium: 'assets/models/stadium.glb',    // optional replacement for the procedural stands
};

export class AssetManager {
  constructor(renderer) {
    const base = import.meta.env.BASE_URL;
    this.base = base;
    // three.js r18x bundles the Draco / Basis decoders through `new URL(…, import.meta.url)`,
    // so Vite emits them as hashed assets and the PWA caches them – no manual copy needed.
    this.draco = new DRACOLoader();
    this.ktx2 = new KTX2Loader().detectSupport(renderer);
    this.gltf = new GLTFLoader()
      .setDRACOLoader(this.draco)
      .setKTX2Loader(this.ktx2)
      .setMeshoptDecoder(MeshoptDecoder);
    this.cache = new Map();
  }

  /** Returns the parsed glTF or null when the file is missing – never throws. */
  async tryLoad(key) {
    if (this.cache.has(key)) return this.cache.get(key);
    const url = this.base + OPTIONAL_ASSETS[key];
    let result = null;
    try {
      const head = await fetch(url, { method: 'HEAD' });
      const type = head.headers.get('content-type') || '';
      if (head.ok && !type.includes('text/html')) {
        result = await this.gltf.loadAsync(url);
        result.scene.traverse((o) => {
          if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
        });
      }
    } catch { result = null; }
    this.cache.set(key, result);
    return result;
  }

  async loadAll(onProgress) {
    const keys = Object.keys(OPTIONAL_ASSETS);
    let done = 0;
    await Promise.all(keys.map(async (k) => {
      await this.tryLoad(k);
      onProgress?.(++done / keys.length, k);
    }));
    return Object.fromEntries(keys.map((k) => [k, this.cache.get(k)]));
  }
}

export function loadedSummary(assets) {
  return Object.entries(assets).map(([k, v]) => `${k}: ${v ? 'GLB' : 'procedural'}`).join(', ');
}

export { THREE };
