import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  grassDetailTexture, fieldTexture, pitchTexture, adBoardTexture, rng, createBigScreen,
} from './Textures.js';
import { Wickets } from './Wickets.js';

export const BOUNDARY_RADIUS = 65;
export const PITCH_HALF = 10.06;
export const POPPING_CREASE = 8.84;

/**
 * Night-match T20 stadium: field, pitch, wickets, boundary rope, LED boards, two-tier bowl with an
 * instanced animated crowd, floodlight towers, sightscreens and a giant replay screen.
 */
export class Stadium {
  constructor(engine, assets) {
    this.engine = engine;
    this.scene = engine.scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.time = 0;
    this.excitement = 0;
    this.excitementTarget = 0;

    this.buildSky();
    this.buildLights();
    this.buildField();
    this.buildPitch();
    this.wickets = {
      striker: new Wickets(-PITCH_HALF),
      bowler: new Wickets(PITCH_HALF),
    };
    this.group.add(this.wickets.striker.group, this.wickets.bowler.group);
    this.buildBoundary();
    if (assets?.stadium) {
      this.group.add(assets.stadium.scene);
    } else {
      this.buildStands();
      this.buildRoof();
    }
    this.buildSightscreens();
    this.buildFloodlights();
    this.buildBigScreen();
    this.buildCrowd();

    engine.onQualityChange(() => this.applyQuality());
    this.applyQuality();
  }

  applyQuality() {
    const q = this.engine.preset;
    this.keyLight.castShadow = q.shadows;
    this.keyLight.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    if (this.keyLight.shadow.map) { this.keyLight.shadow.map.dispose(); this.keyLight.shadow.map = null; }
    this.keyLight.shadow.radius = q.softShadows ? 3 : 1;
    this.fieldMat.userData.detail.value = q.grassDetail ? 1 : 0;
    if (this.crowd) {
      this.crowd.count = Math.min(q.crowdCount, this.crowdMax);
      this.crowdUniforms.uAnimate.value = q.crowdAnimated ? 1 : 0;
    }
    this.flareSprites?.forEach((s, i) => (s.visible = i < q.lightBanks * 2));
  }

  // ---------------------------------------------------------------- sky & lights
  buildSky() {
    const geo = new THREE.SphereGeometry(700, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vDir; uniform float uTime;
        float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          float h = clamp(vDir.y, -0.1, 1.0);
          vec3 top = vec3(0.012,0.016,0.05);
          vec3 mid = vec3(0.06,0.04,0.16);
          vec3 hor = vec3(0.32,0.16,0.28);
          vec3 col = mix(hor, mid, smoothstep(0.0, 0.18, h));
          col = mix(col, top, smoothstep(0.18, 0.75, h));
          // city glow
          col += vec3(0.35,0.18,0.08) * pow(1.0 - clamp(h*4.0,0.0,1.0), 3.0) * 0.5;
          // stars
          vec3 sp = floor(vDir * 420.0);
          float s = step(0.9975, hash(sp)) * smoothstep(0.15, 0.5, h);
          col += vec3(s) * (0.6 + 0.4 * sin(uTime*2.0 + hash(sp)*30.0));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.renderOrder = -10;
    this.group.add(this.sky);
    this.scene.fog = new THREE.Fog(0x1a1336, 220, 900);
    this.scene.background = new THREE.Color(0x05030f);
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xb8c6ff, 0x2a4a1c, 0.9);
    this.group.add(this.hemi);

    // Key "floodlight" – the only shadow caster, tightly fitted around the square.
    const key = new THREE.DirectionalLight(0xfff4e6, 2.6);
    key.position.set(-38, 60, 26);
    key.target.position.set(0, 0, -2);
    key.castShadow = true;
    const sc = key.shadow.camera;
    sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 20; sc.far = 140;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    this.keyLight = key;
    this.group.add(key, key.target);

    const fill = new THREE.DirectionalLight(0xdfe6ff, 1.1);
    fill.position.set(40, 55, -30);
    this.group.add(fill);
    const rim = new THREE.DirectionalLight(0xffe2c0, 0.7);
    rim.position.set(10, 40, 70);
    this.group.add(rim);
  }

  // ---------------------------------------------------------------- field
  buildField() {
    const q = this.engine.preset;
    const aniso = this.engine.renderer.capabilities.getMaxAnisotropy();
    const macro = fieldTexture(q.fieldTexSize, Math.min(aniso, 16));
    const detail = grassDetailTexture(Math.min(aniso, 16));
    const detailUniform = { value: 1 };

    const mat = new THREE.MeshStandardMaterial({ map: macro, roughness: 0.92, metalness: 0, color: 0xd8ffd0 });
    mat.userData.detail = detailUniform;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.detailMap = { value: detail };
      shader.uniforms.detailOn = detailUniform;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D detailMap; uniform float detailOn;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 dA = texture2D(detailMap, vMapUv * 160.0).rgb;
          vec3 dB = texture2D(detailMap, vMapUv * 41.0 + 0.37).rgb;
          diffuseColor.rgb *= mix(vec3(1.0), (dA * 0.65 + dB * 0.35) * 1.9, detailOn);`);
    };
    this.fieldMat = mat;
    const geo = new THREE.CircleGeometry(80, 96);
    geo.rotateX(-Math.PI / 2);
    // map world xz [-80,80] → uv
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 80) / 160, 1 - (pos.getZ(i) + 80) / 160);
    const field = new THREE.Mesh(geo, mat);
    field.receiveShadow = true;
    this.group.add(field);
    this.field = field;

    // apron between rope and stands
    const apron = new THREE.Mesh(
      new THREE.RingGeometry(79.5, 140, 96, 1).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x1d3a18, roughness: 1 }),
    );
    apron.position.y = -0.02;
    this.group.add(apron);
  }

  buildPitch() {
    const aniso = this.engine.renderer.capabilities.getMaxAnisotropy();
    const tex = pitchTexture(Math.min(16, aniso));
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 });
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 24).rotateX(-Math.PI / 2), mat);
    pitch.position.y = 0.006;
    pitch.receiveShadow = true;
    this.group.add(pitch);
    this.pitch = pitch;

    // adjacent practice strips on the square (slightly different shade)
    const stripMat = new THREE.MeshStandardMaterial({ color: 0x7d8a4a, roughness: 0.95, transparent: true, opacity: 0.35, depthWrite: false });
    for (const x of [-3.4, 3.4, -6.6, 6.6]) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 22).rotateX(-Math.PI / 2), stripMat);
      s.position.set(x, 0.004, 0);
      s.receiveShadow = true;
      this.group.add(s);
    }
  }

  // ---------------------------------------------------------------- boundary & boards
  buildBoundary() {
    const rope = new THREE.Mesh(
      new THREE.TorusGeometry(BOUNDARY_RADIUS, 0.12, 8, 220).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xff2e88, roughness: 0.5, emissive: 0x330011 }),
    );
    rope.position.y = 0.1;
    this.group.add(rope);

    // LED boards, a ring of curved panels just outside the rope
    const segs = 24;
    this.adMats = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const tex = adBoardTexture(i % 4);
      tex.repeat.x = -1; // seen from inside the ring
      const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.6 });
      this.adMats.push(mat);
      const geo = new THREE.CylinderGeometry(69, 69, 0.95, 12, 1, true, a0 + 0.004, a1 - a0 - 0.008);
      const m = new THREE.Mesh(geo, mat);
      m.material.side = THREE.BackSide;
      m.position.y = 0.48;
      this.group.add(m);
    }
  }

  // ---------------------------------------------------------------- stands
  buildStands() {
    const prof = [];
    prof.push(new THREE.Vector2(71.5, -0.1), new THREE.Vector2(71.5, 2.6), new THREE.Vector2(73.5, 2.6));
    this.rows = [];
    let r = 73.5, y = 2.6;
    for (let i = 0; i < 24; i++) {
      prof.push(new THREE.Vector2(r, y + 0.48), new THREE.Vector2(r + 0.9, y + 0.48));
      this.rows.push({ r: r + 0.45, y: y + 0.48 });
      r += 0.9; y += 0.48;
    }
    // balcony fascia + upper tier
    prof.push(new THREE.Vector2(r, y + 1.0), new THREE.Vector2(r + 1.6, y + 1.0), new THREE.Vector2(r + 1.6, y + 3.6));
    r += 1.6; y += 3.6;
    this.fasciaY = y - 1.3; this.fasciaR = r - 1.6;
    for (let i = 0; i < 22; i++) {
      prof.push(new THREE.Vector2(r, y + 0.6), new THREE.Vector2(r + 0.95, y + 0.6));
      this.rows.push({ r: r + 0.47, y: y + 0.6 });
      r += 0.95; y += 0.6;
    }
    prof.push(new THREE.Vector2(r, y + 3), new THREE.Vector2(r + 1, y + 3), new THREE.Vector2(r + 1, -0.1));
    this.standTop = { r, y: y + 3 };

    // seat-band texture
    const c = document.createElement('canvas');
    c.width = 8; c.height = 512;
    const g = c.getContext('2d');
    for (let i = 0; i < 64; i++) {
      g.fillStyle = i % 2 ? '#2b2050' : (i % 8 < 4 ? '#103a9e' : '#a8860a');
      g.fillRect(0, i * 8, 8, 8);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.LatheGeometry(prof, 160);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide });
    const stands = new THREE.Mesh(geo, mat);
    stands.receiveShadow = false;
    this.group.add(stands);

    // glowing fascia ring (LED ribbon between tiers)
    const ribbonTex = adBoardTexture(2);
    ribbonTex.repeat.set(-8, 1);
    const ribbon = new THREE.Mesh(
      new THREE.CylinderGeometry(this.fasciaR + 0.05, this.fasciaR + 0.05, 1.6, 160, 1, true),
      new THREE.MeshStandardMaterial({ map: ribbonTex, emissiveMap: ribbonTex, emissive: 0xffffff, emissiveIntensity: 1.2, side: THREE.BackSide }),
    );
    ribbon.position.y = this.fasciaY;
    this.group.add(ribbon);
    this.ribbonTex = ribbonTex;
  }

  buildRoof() {
    const t = this.standTop || { r: 118, y: 35 };
    const prof = [
      new THREE.Vector2(t.r + 1, t.y),
      new THREE.Vector2(t.r - 26, t.y + 5),
      new THREE.Vector2(t.r - 26, t.y + 5.8),
      new THREE.Vector2(t.r + 1, t.y + 1.2),
    ];
    const roof = new THREE.Mesh(
      new THREE.LatheGeometry(prof, 120),
      new THREE.MeshStandardMaterial({ color: 0xd9dbe8, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }),
    );
    this.group.add(roof);
    // underside light strip
    const strip = new THREE.Mesh(
      new THREE.TorusGeometry(t.r - 25.5, 0.25, 6, 160).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff2cc }),
    );
    strip.position.y = t.y + 4.9;
    this.group.add(strip);
  }

  buildSightscreens() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x11121a, roughness: 0.9 });
    for (const z of [-71, 71]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(22, 8, 0.6), mat);
      s.position.set(0, 4, z);
      this.group.add(s);
    }
  }

  buildFloodlights() {
    const n = 8;
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x8890a0, metalness: 0.7, roughness: 0.4 });
    // lamp-grid texture
    const c = document.createElement('canvas');
    c.width = 256; c.height = 160;
    const g = c.getContext('2d');
    g.fillStyle = '#1a1a22'; g.fillRect(0, 0, 256, 160);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) {
      const gr = g.createRadialGradient(16 + x * 32, 16 + y * 32, 1, 16 + x * 32, 16 + y * 32, 14);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#fff1c4'); gr.addColorStop(1, '#5a5030');
      g.fillStyle = gr;
      g.beginPath(); g.arc(16 + x * 32, 16 + y * 32, 13, 0, Math.PI * 2); g.fill();
    }
    const lampTex = new THREE.CanvasTexture(c);
    lampTex.colorSpace = THREE.SRGBColorSpace;
    const lampMat = new THREE.MeshStandardMaterial({ map: lampTex, emissiveMap: lampTex, emissive: 0xffffff, emissiveIntensity: 3.5 });

    // flare sprite
    const fc = document.createElement('canvas');
    fc.width = fc.height = 128;
    const fg = fc.getContext('2d');
    const fr = fg.createRadialGradient(64, 64, 0, 64, 64, 64);
    fr.addColorStop(0, 'rgba(255,250,235,1)');
    fr.addColorStop(0.15, 'rgba(255,240,200,0.6)');
    fr.addColorStop(0.5, 'rgba(255,220,160,0.12)');
    fr.addColorStop(1, 'rgba(255,220,160,0)');
    fg.fillStyle = fr; fg.fillRect(0, 0, 128, 128);
    const flareTex = new THREE.CanvasTexture(fc);
    flareTex.colorSpace = THREE.SRGBColorSpace;
    this.flareSprites = [];

    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.PI / n;
      const R = 128;
      const x = Math.sin(a) * R, z = Math.cos(a) * R;
      const h = 62;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, h, 10), poleMat);
      pole.position.set(x, h / 2, z);
      this.group.add(pole);
      const head = new THREE.Group();
      head.position.set(x, h + 3, z);
      head.lookAt(0, 0, 0);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(16, 10, 0.8), poleMat);
      const lamps = new THREE.Mesh(new THREE.PlaneGeometry(15, 9.2), lampMat);
      lamps.position.z = 0.45;
      head.add(frame, lamps);
      this.group.add(head);
      for (let k = -1; k <= 1; k += 2) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
        s.scale.set(34, 34, 1);
        const off = new THREE.Vector3(k * 4, 0, 2).applyQuaternion(head.quaternion);
        s.position.copy(head.position).add(off);
        this.group.add(s);
        this.flareSprites.push(s);
      }
    }
  }

  buildBigScreen() {
    this.bigScreen = createBigScreen();
    const mat = new THREE.MeshBasicMaterial({ map: this.bigScreen.texture, toneMapped: false, fog: false });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(34, 17), mat);
    const a = Math.PI * 0.78;
    const R = 112;
    screen.position.set(Math.sin(a) * R, 46, Math.cos(a) * R);
    screen.lookAt(0, 20, 0);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(36, 19, 1.2), new THREE.MeshStandardMaterial({ color: 0x111118, metalness: 0.5, roughness: 0.5 }));
    frame.position.copy(screen.position);
    frame.quaternion.copy(screen.quaternion);
    frame.translateZ(-0.7);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(2, 40, 2), frame.material);
    leg.position.set(screen.position.x * 1.03, 20, screen.position.z * 1.03);
    this.group.add(screen, frame, leg);
    this.showOnScreen('NPL', 'NAMMO PREMIER LEAGUE', '#6a2cd8');
  }

  showOnScreen(main, sub = '', color = '#3b1d8f') {
    const { ctx: g, canvas: c, texture } = this.bigScreen;
    const gr = g.createLinearGradient(0, 0, c.width, c.height);
    gr.addColorStop(0, color); gr.addColorStop(1, '#0a0520');
    g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffc531';
    g.font = `900 italic ${main.length > 6 ? 150 : 220}px Arial`;
    g.fillText(main, c.width / 2, c.height * 0.45);
    g.fillStyle = '#ffffff';
    g.font = '800 64px Arial';
    g.fillText(sub, c.width / 2, c.height * 0.82);
    texture.needsUpdate = true;
  }

  // ---------------------------------------------------------------- crowd
  buildCrowd() {
    if (!this.rows) return;
    const body = new THREE.CylinderGeometry(0.2, 0.25, 0.62, 6, 1);
    body.translate(0, 0.31, 0);
    const head = new THREE.SphereGeometry(0.12, 7, 5);
    head.translate(0, 0.76, 0);
    const armL = new THREE.CylinderGeometry(0.05, 0.05, 0.5, 4);
    armL.translate(0.24, 0.45, 0);
    const armR = armL.clone(); armR.translate(-0.48, 0, 0);
    const geo = mergeGeometries([body, head, armL, armR]);

    this.crowdUniforms = { uTime: { value: 0 }, uExcite: { value: 0 }, uAnimate: { value: 1 } };
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.crowdUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uExcite; uniform float uAnimate;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = fract(float(gl_InstanceID) * 0.6180339) * 6.2831;
          float jump = max(0.0, sin(uTime * (7.0 + fract(ph) * 3.0) + ph)) * uExcite * 0.45;
          float sway = sin(uTime * 1.3 + ph) * 0.03;
          // raise the arms when excited
          float arm = step(0.2, abs(position.x)) * step(0.3, position.y) * uExcite * 0.35 * (0.5 + 0.5*sin(uTime*9.0+ph));
          transformed.y += (jump + sway + arm) * uAnimate;`);
    };
    const MAX = 20000;
    this.crowdMax = MAX;
    const mesh = new THREE.InstancedMesh(geo, mat, MAX);
    const r = rng(99);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const col = new THREE.Color();
    const palette = [0x0b4fc4, 0x0b4fc4, 0x1a6cff, 0xf4c20d, 0xf4c20d, 0xffd84a, 0xff2e88, 0xffffff, 0x2b2b35, 0xe05a1a, 0x6a2cd8];
    const occupied = new Set();
    let i = 0, tries = 0;
    while (i < MAX && tries < MAX * 4) {
      tries++;
      const row = (r() * this.rows.length) | 0;
      const ang = r() * Math.PI * 2;
      // leave the sight-screen blocks empty
      const da = Math.min(Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))), Math.abs(Math.atan2(Math.sin(ang - Math.PI), Math.cos(ang - Math.PI))));
      if (da < 0.14) continue;
      const { r: rr, y } = this.rows[row];
      const seatsInRow = Math.floor((Math.PI * 2 * rr) / 0.62);
      const seat = Math.floor((ang / (Math.PI * 2)) * seatsInRow);
      const key = row * 100000 + seat;
      if (occupied.has(key)) continue;
      occupied.add(key);
      const a = ((seat + 0.5) / seatsInRow) * Math.PI * 2;
      p.set(Math.sin(a) * rr, y, Math.cos(a) * rr);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a + Math.PI);
      const sc = 0.9 + r() * 0.25;
      s.set(sc, sc * (0.92 + r() * 0.2), sc);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      col.setHex(palette[(r() * palette.length) | 0]).multiplyScalar(0.55 + r() * 0.45);
      mesh.setColorAt(i, col);
      i++;
    }
    this.crowdMax = i;
    mesh.count = i;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    this.crowd = mesh;
    this.group.add(mesh);
  }

  cheer(amount = 1, duration = 3) {
    this.excitementTarget = amount;
    this.cheerTimer = duration;
  }

  update(dt) {
    this.time += dt;
    this.sky.material.uniforms.uTime.value = this.time;
    if (this.cheerTimer > 0) { this.cheerTimer -= dt; if (this.cheerTimer <= 0) this.excitementTarget = 0.08; }
    this.excitement += (this.excitementTarget - this.excitement) * Math.min(1, dt * 3);
    if (this.crowdUniforms) {
      this.crowdUniforms.uTime.value = this.time;
      this.crowdUniforms.uExcite.value = this.excitement;
    }
    // scrolling LED boards
    const scroll = this.time * 0.02;
    for (const m of this.adMats) m.map.offset.x = scroll;
    if (this.ribbonTex) this.ribbonTex.offset.x = -scroll * 0.5;
    this.wickets.striker.update(dt, this.time);
    this.wickets.bowler.update(dt, this.time);
  }
}
