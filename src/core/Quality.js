// Graphics presets. Every system reads from the active preset so a single switch rescales the game.
export const QUALITY_PRESETS = {
  low: {
    name: 'low',
    maxPixelRatio: 1.0,
    minRenderScale: 0.55,
    antialias: false,
    msaaSamples: 0,
    shadows: false,
    shadowMapSize: 512,
    softShadows: false,
    crowdCount: 1800,
    crowdAnimated: false,
    bloom: false,
    anisotropy: 1,
    grassDetail: false,
    envMap: false,
    lightBanks: 4,
    fieldTexSize: 1024,
  },
  medium: {
    name: 'medium',
    maxPixelRatio: 1.5,
    minRenderScale: 0.6,
    antialias: true,
    msaaSamples: 0,
    shadows: true,
    shadowMapSize: 1024,
    softShadows: false,
    crowdCount: 5000,
    crowdAnimated: true,
    bloom: false,
    anisotropy: 4,
    grassDetail: true,
    envMap: true,
    lightBanks: 6,
    fieldTexSize: 2048,
  },
  high: {
    name: 'high',
    maxPixelRatio: 2.0,
    minRenderScale: 0.65,
    antialias: true,
    msaaSamples: 4,
    shadows: true,
    shadowMapSize: 2048,
    softShadows: true,
    crowdCount: 11000,
    crowdAnimated: true,
    bloom: true,
    anisotropy: 8,
    grassDetail: true,
    envMap: true,
    lightBanks: 6,
    fieldTexSize: 2048,
  },
  ultra: {
    name: 'ultra',
    maxPixelRatio: 2.5,
    minRenderScale: 0.75,
    antialias: true,
    msaaSamples: 4,
    shadows: true,
    shadowMapSize: 4096,
    softShadows: true,
    crowdCount: 20000,
    crowdAnimated: true,
    bloom: true,
    anisotropy: 16,
    grassDetail: true,
    envMap: true,
    lightBanks: 8,
    fieldTexSize: 4096,
  },
};

/** Rough device classification used by the AUTO setting. */
export function detectQuality(renderer) {
  const gl = renderer.getContext();
  let gpu = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  } catch { /* ignore */ }
  const g = String(gpu).toLowerCase();
  const mobile = /android|iphone|ipad|mobile/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1;
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;

  let q = 'medium';
  if (/swiftshader|llvmpipe|software|mali-4|mali-t|adreno \(tm\) [34]\d\d|powervr/.test(g) || mem <= 2) q = 'low';
  else if (mobile) {
    if (/apple gpu|adreno \(tm\) (7[3-9]\d|8\d\d)|mali-g7[1-9]|mali-g[6-9]\d\d|xclipse|immortalis/.test(g) && mem >= 6) q = 'high';
    else q = 'medium';
  } else {
    if (/rtx|radeon rx|apple m[1-9]|arc/.test(g) || (cores >= 8 && mem >= 8)) q = 'ultra';
    else q = 'high';
  }
  return { quality: q, gpu: gpu || 'unknown', mobile };
}
