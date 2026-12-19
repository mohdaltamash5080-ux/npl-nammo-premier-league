import * as THREE from 'three';

// Procedurally painted textures. They give a premium look with zero downloads; any of them can be
// swapped for photo-scanned PBR textures (see README) by loading a file in their place.

export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTex(c, { repeat = false, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Tileable high-frequency grass blade detail (multiplied over the macro field texture). */
export function grassDetailTexture(aniso) {
  const S = 256;
  const [c, g] = canvas(S, S);
  const r = rng(7);
  g.fillStyle = 'rgb(128,128,128)';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    const x = r() * S, y = r() * S;
    const l = 2 + r() * 5;
    const v = 95 + r() * 80;
    g.strokeStyle = `rgba(${v * 0.9 | 0},${v | 0},${v * 0.8 | 0},${0.35 + r() * 0.4})`;
    g.lineWidth = 0.6 + r() * 0.8;
    g.beginPath();
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      g.moveTo(x + ox, y + oy);
      g.lineTo(x + ox + (r() - 0.5) * 2, y + oy - l);
    }
    g.stroke();
  }
  return toTex(c, { repeat: true, srgb: false, aniso });
}

/** Macro field: mowing stripes, 30-yard circle, wear around the square. Covers [-80,80] m. */
export function fieldTexture(size, aniso) {
  const S = size;
  const [c, g] = canvas(S, S);
  const m2p = S / 160; // metres → pixels
  const cx = S / 2, cy = S / 2;
  const r = rng(11);

  // base
  g.fillStyle = '#2f6b25';
  g.fillRect(0, 0, S, S);

  // mowing stripes (parallel to the pitch) and a cross-hatch for the outfield
  const stripe = 6 * m2p;
  for (let i = -20; i < 40; i++) {
    g.fillStyle = i % 2 ? 'rgba(160,220,110,0.13)' : 'rgba(10,40,10,0.12)';
    g.fillRect(cx + i * stripe - stripe / 2 - 20 * stripe, 0, stripe, S);
  }
  // circular mow rings in the outfield
  g.save();
  g.globalCompositeOperation = 'overlay';
  for (let rad = 36; rad < 80; rad += 4) {
    g.strokeStyle = (rad / 4) % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    g.lineWidth = 4 * m2p;
    g.beginPath(); g.arc(cx, cy, rad * m2p, 0, Math.PI * 2); g.stroke();
  }
  g.restore();

  // blotchy natural variation
  for (let i = 0; i < 2600; i++) {
    const x = r() * S, y = r() * S, rad = (0.6 + r() * 3) * m2p;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const a = r() * 0.08;
    gr.addColorStop(0, r() > 0.5 ? `rgba(200,230,120,${a})` : `rgba(20,45,10,${a})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // square (wear around the pitches)
  const sq = g.createRadialGradient(cx, cy, 2 * m2p, cx, cy, 14 * m2p);
  sq.addColorStop(0, 'rgba(120,130,60,0.35)');
  sq.addColorStop(1, 'rgba(120,130,60,0)');
  g.fillStyle = sq;
  g.fillRect(cx - 16 * m2p, cy - 16 * m2p, 32 * m2p, 32 * m2p);

  // 30-yard circle (two semicircles joined by straight lines, like the real marking)
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = Math.max(2, 0.09 * m2p);
  g.setLineDash([0.6 * m2p, 1.2 * m2p]);
  const R30 = 27.4 * m2p, off = 10.06 * m2p;
  g.beginPath();
  g.arc(cx, cy - off, R30, Math.PI, 0);
  g.lineTo(cx + R30, cy + off);
  g.arc(cx, cy + off, R30, 0, Math.PI);
  g.closePath();
  g.stroke();
  g.setLineDash([]);

  // edge darkening near the rope
  const edge = g.createRadialGradient(cx, cy, 60 * m2p, cx, cy, 80 * m2p);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,20,0,0.35)');
  g.fillStyle = edge;
  g.fillRect(0, 0, S, S);

  // painted sponsor logo on the outfield (fictional)
  g.save();
  g.translate(cx + 40 * m2p, cy);
  g.rotate(-Math.PI / 2);
  g.font = `900 ${5 * m2p}px Arial`;
  g.textAlign = 'center';
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.fillText('NPL', 0, 0);
  g.restore();
  g.save();
  g.translate(cx - 40 * m2p, cy);
  g.rotate(Math.PI / 2);
  g.font = `900 ${4 * m2p}px Arial`;
  g.textAlign = 'center';
  g.fillStyle = 'rgba(255,255,255,0.2)';
  g.fillText('VOLTA', 0, 0);
  g.restore();

  return toTex(c, { aniso });
}

/** Pitch strip: 3.2 m × 24 m, with creases, footmarks, cracks and rolled-grass shading. */
export function pitchTexture(aniso) {
  const W = 512, H = 3072;
  const [c, g] = canvas(W, H);
  const r = rng(23);
  const px = W / 3.2, pz = H / 24;
  const X = (x) => W / 2 + x * px;
  const Z = (z) => H / 2 + z * pz;

  const base = g.createLinearGradient(0, 0, W, 0);
  base.addColorStop(0, '#9c9a5c');
  base.addColorStop(0.15, '#b9ad78');
  base.addColorStop(0.5, '#c8b98a');
  base.addColorStop(0.85, '#b9ad78');
  base.addColorStop(1, '#9c9a5c');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);

  // grain / dry speckle
  for (let i = 0; i < 60000; i++) {
    const v = r();
    g.fillStyle = v > 0.5 ? `rgba(255,245,215,${r() * 0.18})` : `rgba(80,70,40,${r() * 0.18})`;
    g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
  }
  // faint live grass patches
  for (let i = 0; i < 400; i++) {
    g.fillStyle = `rgba(110,140,60,${r() * 0.12})`;
    const w = 8 + r() * 40;
    g.fillRect(r() * W, r() * H, w, w * (1 + r()));
  }
  // cracks
  g.strokeStyle = 'rgba(70,55,35,0.45)';
  for (let i = 0; i < 70; i++) {
    let x = r() * W, y = r() * H;
    g.lineWidth = 0.6 + r() * 1.2;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 50; g.lineTo(x, y); }
    g.stroke();
  }
  // bowlers' footmarks and batters' guard marks
  for (const end of [-1, 1]) {
    for (let i = 0; i < 26; i++) {
      const fx = X((r() - 0.5) * 1.4);
      const fz = Z(end * (8.0 + r() * 3.5));
      g.fillStyle = `rgba(110,90,55,${0.15 + r() * 0.2})`;
      g.beginPath(); g.ellipse(fx, fz, 10 + r() * 10, 18 + r() * 14, r(), 0, Math.PI * 2); g.fill();
    }
  }

  // crease lines
  g.fillStyle = 'rgba(255,255,255,0.95)';
  const line = 0.05;
  for (const s of [-1, 1]) {
    // popping crease (full width)
    g.fillRect(0, Z(s * 8.84) - line * pz / 2, W, line * pz);
    // bowling crease
    g.fillRect(X(-1.32), Z(s * 10.06) - line * pz / 2, 2.64 * px, line * pz);
    // return creases
    for (const xs of [-1.32, 1.32]) {
      const z0 = Math.min(Z(s * 8.84), Z(s * 11.5));
      g.fillRect(X(xs) - line * px / 2, z0, line * px, Math.abs(Z(s * 11.5) - Z(s * 8.84)));
    }
    // wide guidelines
    for (const xs of [-0.89, 0.89]) {
      const z0 = Math.min(Z(s * 8.84), Z(s * 7.84));
      g.fillRect(X(xs) - line * px / 2, z0, line * px, 1.0 * pz);
    }
  }
  return toTex(c, { aniso });
}

/** LED advertising board strip, fictional sponsors. */
export function adBoardTexture(variant = 0) {
  const W = 2048, H = 128;
  const [c, g] = canvas(W, H);
  const sponsors = [
    ['VOLTA ENERGY', '#00e5ff', '#09124a'],
    ['SKYPAY', '#ffffff', '#ff2e88'],
    ['NOVA MOBILE', '#ffc531', '#1b0d3d'],
    ['ZESTO COLA', '#ffffff', '#d6002e'],
    ['ORBIT TYRES', '#111111', '#ffc531'],
    ['KRISP CHIPS', '#ffffff', '#ff7a18'],
    ['ASTRA BANK', '#ffffff', '#0b4fc4'],
    ['NPL FAN ZONE', '#1b0d3d', '#19e3c4'],
  ];
  const seg = W / 4;
  for (let i = 0; i < 4; i++) {
    const [txt, fg, bg] = sponsors[(i + variant * 3) % sponsors.length];
    const gr = g.createLinearGradient(i * seg, 0, i * seg, H);
    gr.addColorStop(0, bg);
    gr.addColorStop(1, shade(bg, -40));
    g.fillStyle = gr;
    g.fillRect(i * seg, 0, seg, H);
    g.fillStyle = fg;
    g.font = '900 italic 72px Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(txt, i * seg + seg / 2, H / 2 + 4);
  }
  // LED pixel grid
  g.fillStyle = 'rgba(0,0,0,0.22)';
  for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H);
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  const t = toTex(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const gg = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${gg},${b})`;
}

/** White ball leather with stitched seam. */
export function ballTexture() {
  const W = 256, H = 128;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#f4f1ea';
  g.fillRect(0, 0, W, H);
  const r = rng(3);
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(120,110,90,${r() * 0.08})`;
    g.fillRect(r() * W, r() * H, 2, 2);
  }
  g.fillStyle = '#c9c2b0';
  g.fillRect(0, H / 2 - 5, W, 10);
  g.strokeStyle = '#8a1b1b';
  g.lineWidth = 1.5;
  for (let x = 0; x < W; x += 6) {
    for (const yy of [H / 2 - 4, H / 2 + 4]) {
      g.beginPath(); g.moveTo(x, yy - 2); g.lineTo(x + 3, yy + 2); g.stroke();
    }
  }
  return toTex(c);
}

/** Jersey with player number + team stripe – used on the back of procedural players. */
export function jerseyTexture(primary, secondary, number, name) {
  const W = 512, H = 512;
  const [c, g] = canvas(W, H);
  g.fillStyle = primary;
  g.fillRect(0, 0, W, H);
  // sublimated pattern
  g.globalAlpha = 0.18;
  g.fillStyle = secondary;
  for (let i = -10; i < 20; i++) {
    g.beginPath();
    g.moveTo(i * 60, 0); g.lineTo(i * 60 + 30, 0); g.lineTo(i * 60 + 230, H); g.lineTo(i * 60 + 200, H);
    g.fill();
  }
  g.globalAlpha = 1;
  // shoulder stripes / collar band
  g.fillStyle = secondary;
  g.fillRect(0, 0, W, 26);
  g.fillRect(0, H - 40, W, 14);
  // back (texture u 0.25..0.75 maps to the back side of the lathe torso)
  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.font = '900 52px Arial';
  g.fillText(name, W * 0.5, 130);
  g.font = '900 190px Arial';
  g.fillStyle = secondary;
  g.fillText(String(number), W * 0.5 + 4, 320 + 4);
  g.fillStyle = '#ffffff';
  g.fillText(String(number), W * 0.5, 320);
  // front logo (u≈0 / 1 is the front)
  g.font = '900 italic 40px Arial';
  g.fillStyle = secondary;
  // drawn across the u=0/u=1 seam so it reads once on the chest
  g.fillText('NPL', 0, 150);
  g.fillText('NPL', W, 150);
  return toTex(c, { aniso: 4 });
}

/** Big screen canvas that the game redraws (SIX!, FOUR!, WICKET!, score). */
export function createBigScreen() {
  const [c, g] = canvas(1024, 512);
  const tex = toTex(c);
  return { canvas: c, ctx: g, texture: tex };
}
