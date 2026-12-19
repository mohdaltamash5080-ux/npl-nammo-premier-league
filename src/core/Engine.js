import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { QUALITY_PRESETS, detectQuality } from './Quality.js';

/**
 * Owns the WebGL 2 renderer, scene, camera, post-processing and the adaptive-resolution loop.
 */
export class Engine {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    if (!this.renderer.capabilities.isWebGL2) {
      throw new Error('WebGL 2 is required');
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const det = detectQuality(this.renderer);
    this.detected = det;
    this.gpuName = det.gpu;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(20, innerWidth / innerHeight, 0.1, 1200);

    this.renderScale = 1;
    this.frameTimes = [];
    this.adaptTimer = 0;
    this.fps = 60;
    this.listeners = new Set();

    this.applyQuality(settings.quality);
    this.resize();
    addEventListener('resize', () => this.resize());
    screen.orientation?.addEventListener?.('change', () => setTimeout(() => this.resize(), 200));
  }

  get preset() { return this.q; }

  resolveQualityName(name) {
    return name === 'auto' ? this.detected.quality : name;
  }

  onQualityChange(fn) { this.listeners.add(fn); }

  applyQuality(name) {
    const qName = this.resolveQualityName(name);
    this.q = QUALITY_PRESETS[qName];
    const q = this.q;
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type = q.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderScale = 1;

    if (q.envMap && !this.envMap) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    this.scene.environment = q.envMap ? this.envMap : null;
    this.scene.environmentIntensity = 0.35;

    this.buildComposer();
    this.resize();
    // force shadow-map / material recompiles
    this.scene.traverse((o) => {
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => (m.needsUpdate = true));
      }
    });
    for (const fn of this.listeners) fn(q);
  }

  buildComposer() {
    if (this.composer) {
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
      this.composer = null;
    }
    const q = this.q;
    if (!q.bloom) return; // direct rendering is cheapest on low/medium (native MSAA)
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x || 1, size.y || 1, {
      type: THREE.HalfFloatType,
      samples: q.msaaSamples,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.45, 1.35);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    const pr = Math.min(devicePixelRatio || 1, this.q.maxPixelRatio) * this.renderScale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
  }

  /** Adaptive resolution – keeps the frame rate near the target by scaling the render resolution. */
  adapt(dtReal) {
    this.frameTimes.push(dtReal);
    if (this.frameTimes.length > 90) this.frameTimes.shift();
    this.adaptTimer += dtReal;
    if (this.adaptTimer < 1.0) return;
    this.adaptTimer = 0;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.fps = 1 / avg;
    if (!this.settings.adaptive) return;
    const target = this.settings.targetFps;
    const old = this.renderScale;
    if (this.fps < target * 0.88) this.renderScale = Math.max(this.q.minRenderScale, this.renderScale - 0.08);
    else if (this.fps > target * 0.98 && this.renderScale < 1) this.renderScale = Math.min(1, this.renderScale + 0.04);
    if (Math.abs(old - this.renderScale) > 0.001) this.resize();
  }

  render() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
