import * as THREE from 'three';

/** Camera-facing fading ribbon behind the ball (tracer like TV graphics). */
export class BallTrail {
  constructor(scene, n = 26) {
    this.n = n;
    this.points = [];
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 2 * 3);
    this.alpha = new Float32Array(n * 2);
    const idx = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(1.0, 0.95, 0.85) } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor * vA, vA); }',
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.enabled = true;
  }

  clear() { this.points.length = 0; this.mesh.visible = false; }

  update(p, camera, active) {
    if (active) {
      this.points.push(p.clone());
      if (this.points.length > this.n) this.points.shift();
    } else if (this.points.length) this.points.shift();
    const pts = this.points;
    this.mesh.visible = pts.length > 2 && this.enabled;
    if (!this.mesh.visible) return;
    const camPos = camera.position;
    const side = new THREE.Vector3(), tan = new THREE.Vector3(), toCam = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      const k = Math.min(i, pts.length - 1);
      const P = pts[k];
      const Q = pts[Math.min(k + 1, pts.length - 1)];
      const R = pts[Math.max(k - 1, 0)];
      tan.subVectors(Q, R);
      if (tan.lengthSq() < 1e-8) tan.set(0, 0, 1);
      toCam.subVectors(camPos, P);
      side.crossVectors(tan, toCam).normalize();
      const f = pts.length > 1 ? k / (pts.length - 1) : 0;
      const w = 0.03 * f + 0.004;
      this.pos.set([P.x + side.x * w, P.y + side.y * w, P.z + side.z * w], i * 6);
      this.pos.set([P.x - side.x * w, P.y - side.y * w, P.z - side.z * w], i * 6 + 3);
      const a = i < pts.length ? f * f * 0.75 : 0;
      this.alpha[i * 2] = a; this.alpha[i * 2 + 1] = a;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.alpha.needsUpdate = true;
  }
}

/** Pooled GPU firework bursts for sixes and wins. */
export class Fireworks {
  constructor(scene) {
    this.bursts = [];
    this.scene = scene;
    const N = 220;
    for (let b = 0; b < 8; b++) {
      const geo = new THREE.BufferGeometry();
      const dirs = new Float32Array(N * 3);
      const seeds = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        const sp = 0.75 + Math.random() * 0.25;
        dirs.set([r * Math.cos(th) * sp, u * sp, r * Math.sin(th) * sp], i * 3);
        seeds[i] = Math.random();
      }
      geo.setAttribute('position', new THREE.BufferAttribute(dirs, 3));
      geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color() }, uOrigin: { value: new THREE.Vector3() }, uScale: { value: 1 } },
        vertexShader: `
          attribute float seed; uniform float uT; uniform vec3 uOrigin; uniform float uScale; varying float vA;
          void main(){
            float t = uT;
            vec3 p = uOrigin + position * 18.0 * (1.0 - exp(-t * 2.6)) + vec3(0.0, -4.0 * t * t, 0.0);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vA = clamp(1.0 - t / (1.6 + seed * 0.6), 0.0, 1.0) * (0.6 + 0.4 * step(0.5, fract(seed * 37.0 + t * 9.0)));
            gl_PointSize = (2.0 + seed * 3.0) * uScale * 300.0 / -mv.z;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `uniform vec3 uColor; varying float vA;
          void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c,c); if (d > 0.25) discard;
            gl_FragColor = vec4(uColor * (1.5 - d * 4.0), vA * (1.0 - d * 4.0)); }`,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      pts.visible = false;
      scene.add(pts);
      this.bursts.push({ pts, t: 0, delay: 0, active: false });
    }
  }

  show(count = 6) {
    const colors = [0xffc531, 0xff2e88, 0x19e3c4, 0x6a8cff, 0xffffff, 0xff7a18];
    this.bursts.slice(0, count).forEach((b, i) => {
      const a = Math.random() * Math.PI * 2;
      b.pts.material.uniforms.uOrigin.value.set(Math.sin(a) * 95, 55 + Math.random() * 25, Math.cos(a) * 95);
      b.pts.material.uniforms.uColor.value.setHex(colors[i % colors.length]);
      b.delay = i * 0.28 + Math.random() * 0.2;
      b.t = 0;
      b.active = true;
    });
  }

  update(dt) {
    for (const b of this.bursts) {
      if (!b.active) continue;
      if (b.delay > 0) { b.delay -= dt; continue; }
      b.t += dt;
      b.pts.visible = true;
      b.pts.material.uniforms.uT.value = b.t;
      if (b.t > 2.4) { b.active = false; b.pts.visible = false; }
    }
  }
}

/** Flat ring decal used for the pitch-map aim marker and the bounce (hawk-eye style) marker. */
export function ringMarker(color, r = 0.16) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.72, r, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }));
  const dot = new THREE.Mesh(new THREE.CircleGeometry(r * 0.25, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
  const glow = new THREE.Mesh(new THREE.CircleGeometry(r * 1.9, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
  g.add(glow, ring, dot);
  // the pitch uses polygonOffset, so push the decal further towards the camera
  g.traverse((o) => { if (o.material) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }); });
  g.position.y = 0.03;
  g.renderOrder = 2;
  g.traverse((o) => (o.renderOrder = 2));
  return g;
}
