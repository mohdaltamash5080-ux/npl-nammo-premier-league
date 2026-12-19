import * as THREE from 'three';

// Geometry builders for the procedural athlete. Every part is a smooth lathe profile (tapered,
// muscled limbs, elliptical torso) rather than primitives, so silhouettes read as real athletes.

/** Tapered capsule-like limb hanging down from y=0 to y=-L. */
export function limbGeometry(L, r0, r1, { bulge = 0, bulgeAt = 0.3, segs = 14, rings = 12, sx = 1, sz = 1 } = {}) {
  const pts = [];
  const cap = 6;
  // bottom cap
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * Math.PI / 2;
    pts.push(new THREE.Vector2(Math.max(0.0005, Math.sin(a) * r1), -L - Math.cos(a) * r1 * 0.55));
  }
  for (let i = 1; i < rings; i++) {
    const t = 1 - i / rings; // from bottom to top
    const base = r1 + (r0 - r1) * (1 - t);
    const b = bulge * Math.exp(-Math.pow((t - bulgeAt) / 0.22, 2));
    pts.push(new THREE.Vector2(base + b, -L * t));
  }
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * Math.PI / 2;
    pts.push(new THREE.Vector2(Math.max(0.0005, Math.cos(a) * r0), Math.sin(a) * r0 * 0.55));
  }
  const g = new THREE.LatheGeometry(pts, segs);
  if (sx !== 1 || sz !== 1) g.scale(sx, 1, sz);
  g.computeVertexNormals();
  return g;
}

/** Profile (radius, y) pairs → lathe with elliptical section. */
export function profileGeometry(profile, sx, sz, segs = 24, phiStart = 0) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y));
  const g = new THREE.LatheGeometry(pts, segs, phiStart);
  g.scale(sx, 1, sz);
  g.computeVertexNormals();
  return g;
}

export function headGeometry() {
  // egg-shaped cranium with a jaw/chin and slightly flattened sides
  const prof = [];
  const N = 22;
  for (let i = 0; i <= N; i++) {
    const t = i / N; // 0 bottom (chin) → 1 top
    const a = -Math.PI / 2 + t * Math.PI;
    let r = Math.cos(a) * 0.098;
    const y = Math.sin(a) * 0.118 + 0.118;
    if (t < 0.35) r *= 0.82 + t * 0.5; // narrower jaw
    prof.push([r, y]);
  }
  const g = profileGeometry(prof, 0.88, 1.0, 26);
  // push the face forward slightly & flatten back of head
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), y = p.getY(i);
    if (z > 0) p.setZ(i, z * (1.06 + (y < 0.08 ? 0.08 : 0)));
    else p.setZ(i, z * 0.96);
  }
  g.computeVertexNormals();
  return g;
}

export function noseGeometry() {
  const g = new THREE.ConeGeometry(0.014, 0.04, 8);
  g.rotateX(Math.PI / 2 + 0.35);
  return g;
}

export function handGeometry(gloved = false) {
  const s = gloved ? 1.35 : 1;
  const palm = new THREE.SphereGeometry(0.042 * s, 12, 10);
  palm.scale(1.0, 1.45, 0.62);
  palm.translate(0, -0.055 * s, 0);
  return palm;
}

export function thumbGeometry(gloved = false) {
  const s = gloved ? 1.3 : 1;
  const g = new THREE.CapsuleGeometry(0.013 * s, 0.035 * s, 4, 8);
  g.rotateZ(0.5);
  g.translate(0.03 * s, -0.04 * s, 0.015 * s);
  return g;
}

export function shoeGeometry() {
  const g = new THREE.CapsuleGeometry(0.048, 0.16, 6, 12);
  g.rotateX(Math.PI / 2);
  g.scale(0.95, 0.62, 1);
  g.translate(0, -0.03, 0.06);
  return g;
}

export function soleGeometry() {
  const g = new THREE.BoxGeometry(0.095, 0.022, 0.27);
  g.translate(0, -0.052, 0.06);
  return g;
}

/** Batting pad: curved shell in front of the shin with knee roll. */
export function padGeometry() {
  const shell = new THREE.CylinderGeometry(0.085, 0.075, 0.5, 16, 6, true, -Math.PI * 0.62, Math.PI * 1.24);
  shell.translate(0, -0.25, 0.012);
  // vertical ribs as a ripple
  const p = shell.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const a = Math.atan2(x, z);
    const k = 1 + 0.06 * Math.max(0, Math.cos(a * 7));
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  shell.computeVertexNormals();
  const knee = new THREE.SphereGeometry(0.085, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6);
  knee.scale(1, 0.8, 0.9);
  knee.translate(0, 0.05, 0.02);
  return [shell, knee];
}

export function helmetGeometries() {
  const shell = new THREE.SphereGeometry(0.128, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58);
  shell.scale(0.95, 1.05, 1.08);
  shell.translate(0, 0.125, -0.008);
  const peak = new THREE.CylinderGeometry(0.13, 0.13, 0.008, 20, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
  peak.scale(1, 1, 1.25);
  peak.translate(0, 0.142, 0.02);
  peak.rotateX(0.08);
  const grille = [];
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.TorusGeometry(0.118, 0.0045, 6, 18, Math.PI * 0.75);
    bar.rotateZ(Math.PI * 0.125);
    bar.rotateX(Math.PI / 2);
    bar.scale(0.95, 1, 1.2);
    bar.translate(0, 0.1 - i * 0.032, 0.012);
    grille.push(bar);
  }
  const vbar = new THREE.CylinderGeometry(0.004, 0.004, 0.1, 6);
  vbar.translate(0, 0.055, 0.14);
  grille.push(vbar);
  const neckGuard = new THREE.SphereGeometry(0.12, 16, 6, Math.PI * 1.1, Math.PI * 0.8, Math.PI * 0.55, Math.PI * 0.2);
  neckGuard.translate(0, 0.12, 0);
  return { shell, peak, grille, neckGuard };
}

export function capGeometries(wide = false) {
  const crown = new THREE.SphereGeometry(0.112, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  crown.scale(0.95, wide ? 0.85 : 0.9, 1.02);
  crown.translate(0, 0.165, -0.008);
  const brim = wide
    ? new THREE.CylinderGeometry(0.2, 0.2, 0.006, 28)
    : new THREE.CylinderGeometry(0.1, 0.1, 0.006, 20, 1, false, -Math.PI * 0.45, Math.PI * 0.9);
  if (!wide) brim.scale(1, 1, 1.6);
  brim.translate(0, 0.168, wide ? 0 : 0.035);
  return { crown, brim };
}

/** Cricket bat: rubber grip handle + extruded blade with spine and stickers. Pivot at handle top. */
export function createBat(stickerColor = '#0b4fc4') {
  const bat = new THREE.Group();
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.75 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.016, 0.3, 12), gripMat);
  handle.position.y = -0.15;
  // grip texture rings
  const ringGeo = new THREE.TorusGeometry(0.0172, 0.002, 4, 12);
  ringGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 10; i++) {
    const r = new THREE.Mesh(ringGeo, gripMat);
    r.position.y = -0.03 - i * 0.025;
    bat.add(r);
  }
  const shape = new THREE.Shape();
  shape.moveTo(-0.054, 0);
  shape.lineTo(0.054, 0);
  shape.quadraticCurveTo(0.054, -0.024, 0.024, -0.036);
  shape.quadraticCurveTo(0, -0.046, -0.024, -0.036);
  shape.quadraticCurveTo(-0.054, -0.024, -0.054, 0);
  const blade = new THREE.ExtrudeGeometry(shape, { depth: 0.56, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 6 });
  blade.rotateX(Math.PI / 2);
  blade.translate(0, -0.3, 0.003);
  // taper shoulder & toe
  const p = blade.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = (-y - 0.3) / 0.56;
    const shoulder = Math.min(1, 0.55 + t * 6);
    p.setX(i, p.getX(i) * shoulder);
    if (p.getZ(i) < -0.004) p.setZ(i, p.getZ(i) * (0.7 + 0.5 * Math.sin(Math.min(1, Math.max(0, t)) * Math.PI * 0.85)));
  }
  blade.computeVertexNormals();
  const willow = new THREE.MeshStandardMaterial({ color: 0xe9d3a3, roughness: 0.55 });
  const bladeMesh = new THREE.Mesh(blade, willow);

  // sticker decals (front face + back)
  const c = document.createElement('canvas');
  c.width = 128; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, 128, 512);
  g.fillStyle = stickerColor;
  g.fillRect(0, 20, 128, 120);
  g.fillRect(0, 430, 128, 50);
  g.save(); g.translate(64, 230); g.rotate(-Math.PI / 2);
  g.font = '900 italic 70px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = stickerColor; g.fillText('NPL PRO', 0, 0);
  g.restore();
  g.fillStyle = '#ffc531'; g.font = '900 46px Arial'; g.textAlign = 'center';
  g.fillText('NPL', 64, 95);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.52),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -1 }));
  decal.position.set(0, -0.58, 0.0035 + 0.0065);
  const back = decal.clone();
  back.rotation.y = Math.PI;
  back.position.z = -0.046;
  back.scale.set(0.4, 0.9, 1);
  bat.add(handle, bladeMesh, decal, back);
  bat.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  bat.userData.sweetSpot = new THREE.Vector3(0, -0.66, 0.01);
  return bat;
}

export function ballMesh(tex) {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 20, 14),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0 }),
  );
  m.castShadow = true;
  return m;
}

let blobTex;
export function blobShadow(size = 1.1) {
  if (!blobTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(0,0,0,0.55)');
    r.addColorStop(0.6, 'rgba(0,0,0,0.2)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
  );
  m.position.y = 0.012;
  m.renderOrder = 1;
  return m;
}
