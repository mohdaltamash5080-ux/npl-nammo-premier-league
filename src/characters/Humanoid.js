import * as THREE from 'three';
import {
  limbGeometry, profileGeometry, headGeometry, noseGeometry, handGeometry, thumbGeometry,
  shoeGeometry, soleGeometry, padGeometry, helmetGeometries, capGeometries, createBat, blobShadow,
} from './Body.js';
import { jerseyTexture } from '../world/Textures.js';
import { GLBFollower } from './GLBFollower.js';

const D2R = Math.PI / 180;

// Skeleton layout (metres, rest pose = standing, arms hanging, facing +Z, left = +X)
const LAYOUT = {
  pelvis: { parent: 'root', pos: [0, 0.98, 0] },
  spine: { parent: 'pelvis', pos: [0, 0.1, 0] },
  chest: { parent: 'spine', pos: [0, 0.2, 0] },
  neck: { parent: 'chest', pos: [0, 0.245, 0.0] },
  head: { parent: 'neck', pos: [0, 0.09, 0.01] },
  shoulderL: { parent: 'chest', pos: [0.195, 0.19, -0.01], order: 'ZXY' },
  elbowL: { parent: 'shoulderL', pos: [0, -0.29, 0] },
  wristL: { parent: 'elbowL', pos: [0, -0.26, 0] },
  shoulderR: { parent: 'chest', pos: [-0.195, 0.19, -0.01], order: 'ZXY' },
  elbowR: { parent: 'shoulderR', pos: [0, -0.29, 0] },
  wristR: { parent: 'elbowR', pos: [0, -0.26, 0] },
  hipL: { parent: 'pelvis', pos: [0.095, -0.06, 0], order: 'ZXY' },
  kneeL: { parent: 'hipL', pos: [0, -0.44, 0] },
  ankleL: { parent: 'kneeL', pos: [0, -0.43, 0] },
  hipR: { parent: 'pelvis', pos: [-0.095, -0.06, 0], order: 'ZXY' },
  kneeR: { parent: 'hipR', pos: [0, -0.44, 0] },
  ankleR: { parent: 'kneeR', pos: [0, -0.43, 0] },
};
export const JOINTS = Object.keys(LAYOUT);
export const UPPER_ARM = 0.29;
export const FOREARM = 0.26;

const SKIN_TONES = [0x8d5a3b, 0xa86f4c, 0xc58c63, 0x6e4430, 0xd9a07a, 0x7a4b33];

/**
 * Procedural athlete with a joint hierarchy, kit, role-specific equipment, FK pose application,
 * analytic two-bone IK for the arms and an optional GLB skin that follows the rig.
 */
export class Humanoid {
  constructor({ role = 'fielder', kit, name = 'PLAYER', number = 7, skin, height = 1, glb = null } = {}) {
    this.role = role;
    this.kit = kit;
    this.root = new THREE.Group();
    this.root.name = `${role}-${name}`;
    this.j = { root: this.root };
    for (const k of JOINTS) {
      const L = LAYOUT[k];
      const o = new THREE.Group();
      o.name = k;
      o.position.fromArray(L.pos);
      o.rotation.order = L.order || 'YXZ';
      this.j[L.parent].add(o);
      this.j[k] = o;
    }
    this.root.scale.setScalar(height);
    this.skinColor = skin ?? SKIN_TONES[(Math.random() * SKIN_TONES.length) | 0];
    this.jerseyName = name;
    this.jerseyNumber = number;
    this.materials();
    this.visual = new THREE.Group();
    this.buildBody();
    this.blob = blobShadow(1.2);
    this.root.add(this.blob);

    this.bat = null;
    this.batPivot = null;
    if (role === 'batter') this.addBat();
    this.ballHolder = new THREE.Object3D();
    this.ballHolder.position.set(0, -0.09, 0.03);
    this.j.wristR.add(this.ballHolder);

    this.ik = { L: null, R: null }; // world-space targets
    this.handAlign = { L: null, R: null };

    if (glb) {
      this.follower = new GLBFollower(glb, this);
      if (this.follower.ok) {
        this.root.add(this.follower.object);
        this.meshParts.forEach((m) => (m.visible = false));
      } else this.follower = null;
    }
  }

  materials() {
    const k = this.kit;
    this.mats = {
      skin: new THREE.MeshPhysicalMaterial({ color: this.skinColor, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffd0b0), sheenRoughness: 0.6 }),
      shirt: new THREE.MeshStandardMaterial({ color: 0xffffff, map: jerseyTexture(k.primary, k.secondary, this.jerseyNumber, this.jerseyName), roughness: 0.72 }),
      sleeve: new THREE.MeshStandardMaterial({ color: k.primary, roughness: 0.72 }),
      trousers: new THREE.MeshStandardMaterial({ color: k.trousers, roughness: 0.78 }),
      white: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6 }),
      shoe: new THREE.MeshStandardMaterial({ color: k.shoe ?? 0xf5f5f5, roughness: 0.45 }),
      sole: new THREE.MeshStandardMaterial({ color: k.secondary, roughness: 0.6 }),
      hair: new THREE.MeshStandardMaterial({ color: 0x15100c, roughness: 0.9 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x0e0e12, roughness: 0.4 }),
      helmet: new THREE.MeshPhysicalMaterial({ color: k.helmet ?? k.primary, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }),
      grille: new THREE.MeshStandardMaterial({ color: 0xb8bcc6, metalness: 0.9, roughness: 0.3 }),
      cap: new THREE.MeshStandardMaterial({ color: k.cap ?? k.primary, roughness: 0.8 }),
      glove: new THREE.MeshStandardMaterial({ color: 0xf8f8f8, roughness: 0.65 }),
      gloveAccent: new THREE.MeshStandardMaterial({ color: k.secondary, roughness: 0.6 }),
    };
  }

  add(joint, geo, mat, { pos, rot, cast = true } = {}) {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.fromArray(pos);
    if (rot) m.rotation.fromArray(rot);
    m.castShadow = cast;
    m.receiveShadow = true;
    this.j[joint].add(m);
    this.meshParts.push(m);
    return m;
  }

  buildBody() {
    this.meshParts = [];
    const M = this.mats;
    const role = this.role;
    const umpire = role === 'umpire';
    const longSleeve = umpire;

    // pelvis / hips (trousers)
    this.add('pelvis', profileGeometry([[0.001, -0.14], [0.12, -0.13], [0.155, -0.08], [0.16, 0], [0.148, 0.07], [0.135, 0.11], [0.001, 0.12]], 1.12, 0.78), M.trousers);
    // belt line
    this.add('pelvis', new THREE.TorusGeometry(0.145, 0.012, 6, 24).rotateX(Math.PI / 2).scale(1.12, 1, 0.78), M.dark, { pos: [0, 0.085, 0] });
    // abdomen
    this.add('spine', profileGeometry([[0.001, -0.02], [0.138, -0.02], [0.142, 0.08], [0.152, 0.18], [0.001, 0.22]], 1.1, 0.74, 24, 0), M.sleeve);
    // chest & shoulders (V taper)
    this.add('chest', profileGeometry([[0.001, -0.06], [0.15, -0.06], [0.168, 0.04], [0.178, 0.13], [0.165, 0.2], [0.12, 0.245], [0.06, 0.262], [0.001, 0.265]], 1.2, 0.68, 28), M.shirt);
    // deltoids
    for (const s of [1, -1]) {
      this.add('chest', new THREE.SphereGeometry(0.068, 14, 10).scale(1, 0.9, 1.05), M.sleeve, { pos: [s * 0.19, 0.185, -0.01] });
    }
    // neck & head
    this.add('neck', limbGeometry(0.1, 0.05, 0.056, { segs: 12, rings: 4 }).rotateX(Math.PI).translate(0, 0, 0), M.skin, { pos: [0, 0.0, 0] });
    this.add('head', headGeometry(), M.skin);
    this.add('head', noseGeometry(), M.skin, { pos: [0, 0.1, 0.102] });
    for (const s of [1, -1]) {
      this.add('head', new THREE.SphereGeometry(0.022, 8, 6).scale(0.5, 1, 0.8), M.skin, { pos: [s * 0.088, 0.11, -0.005] });
      this.add('head', new THREE.SphereGeometry(0.011, 8, 6), M.dark, { pos: [s * 0.032, 0.132, 0.088], cast: false });
      // brows
      this.add('head', new THREE.BoxGeometry(0.03, 0.006, 0.01), M.hair, { pos: [s * 0.033, 0.152, 0.094], rot: [0, 0, s * -0.12], cast: false });
    }
    // mouth
    this.add('head', new THREE.BoxGeometry(0.034, 0.005, 0.01), new THREE.MeshStandardMaterial({ color: 0x5a2a22 }), { pos: [0, 0.062, 0.096], cast: false });

    // headwear by role
    if (role === 'batter') {
      const h = helmetGeometries();
      this.add('head', h.shell, M.helmet);
      this.add('head', h.peak, M.helmet);
      this.add('head', h.neckGuard, M.dark);
      h.grille.forEach((g) => this.add('head', g, M.grille, { cast: false }));
      // badge
      this.add('head', new THREE.CircleGeometry(0.025, 16), new THREE.MeshStandardMaterial({ color: 0xffc531, metalness: 0.6, roughness: 0.3 }), { pos: [0, 0.2, 0.128], rot: [-0.25, 0, 0], cast: false });
    } else if (role === 'umpire') {
      const c = capGeometries(true);
      this.add('head', c.crown, new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.9 }));
      this.add('head', c.brim, new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.9 }));
    } else {
      // hair + cap / sunhat for keeper
      this.add('head', new THREE.SphereGeometry(0.106, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(0.92, 1, 1.02), M.hair, { pos: [0, 0.135, -0.012] });
      const c = capGeometries(false);
      this.add('head', c.crown, M.cap);
      this.add('head', c.brim, M.cap);
    }

    // arms
    for (const s of ['L', 'R']) {
      const sign = s === 'L' ? 1 : -1;
      this.add(`shoulder${s}`, limbGeometry(UPPER_ARM, 0.052, 0.04, { bulge: 0.008, bulgeAt: 0.55, sz: 0.95 }), M.skin);
      // sleeve
      this.add(`shoulder${s}`, limbGeometry(longSleeve ? UPPER_ARM : 0.15, 0.06, 0.05, { segs: 14, rings: 5 }), longSleeve ? M.shirt : M.sleeve);
      this.add(`elbow${s}`, limbGeometry(FOREARM, 0.04, 0.027, { bulge: 0.008, bulgeAt: 0.75, sx: 1.05, sz: 0.85 }), longSleeve ? M.shirt : M.skin);
      const gloved = role === 'batter' || role === 'keeper';
      this.add(`wrist${s}`, handGeometry(gloved), gloved ? M.glove : M.skin);
      this.add(`wrist${s}`, thumbGeometry(gloved).scale(sign, 1, 1), gloved ? M.gloveAccent : M.skin);
      if (gloved) this.add(`wrist${s}`, new THREE.CylinderGeometry(0.045, 0.05, 0.05, 12), M.gloveAccent, { pos: [0, 0.0, 0] });
    }

    // legs
    for (const s of ['L', 'R']) {
      this.add(`hip${s}`, limbGeometry(0.44, 0.088, 0.055, { bulge: 0.012, bulgeAt: 0.7, sz: 0.95 }), M.trousers);
      this.add(`knee${s}`, limbGeometry(0.43, 0.056, 0.036, { bulge: 0.016, bulgeAt: 0.72 }), M.trousers);
      this.add(`ankle${s}`, shoeGeometry(), M.shoe);
      this.add(`ankle${s}`, soleGeometry(), M.sole, { cast: false });
      if (role === 'batter' || role === 'keeper') {
        const [shell, knee] = padGeometry();
        this.add(`knee${s}`, shell, M.white);
        this.add(`knee${s}`, knee, M.white);
        // straps
        for (const y of [-0.1, -0.3]) {
          this.add(`knee${s}`, new THREE.TorusGeometry(0.062, 0.008, 4, 16).rotateX(Math.PI / 2), M.dark, { pos: [0, y, -0.005], cast: false });
        }
      }
    }
    if (role === 'umpire') {
      // umpire coat
      this.add('spine', profileGeometry([[0.001, -0.2], [0.17, -0.2], [0.16, 0.05], [0.16, 0.2], [0.001, 0.22]], 1.12, 0.78), new THREE.MeshStandardMaterial({ color: 0x7fb6e8, roughness: 0.8 }));
    }
  }

  /** Re-skin for the other team (used when innings change). */
  setKit(kit, name = '', number = 7) {
    this.kit = kit;
    const M = this.mats;
    M.shirt.map?.dispose();
    M.shirt.map = jerseyTexture(kit.primary, kit.secondary, number, name);
    M.shirt.needsUpdate = true;
    M.sleeve.color.set(kit.primary);
    M.trousers.color.set(kit.trousers);
    M.sole.color.set(kit.secondary);
    M.gloveAccent.color.set(kit.secondary);
    M.helmet.color.set(kit.helmet ?? kit.primary);
    M.cap.color.set(kit.cap ?? kit.primary);
  }

  addBat() {
    this.bat = createBat(this.kit.batSticker || '#0b4fc4');
    this.batPivot = new THREE.Group();
    this.batPivot.add(this.bat);
    this.root.add(this.batPivot);
  }

  // ---------------------------------------------------------------- pose
  /** Pose values: joint → [x,y,z] degrees; `pelvisPos` → [x,y,z] metres (absolute local). */
  applyPose(p) {
    for (const k of JOINTS) {
      const v = p[k];
      const jj = this.j[k];
      if (v) jj.rotation.set(v[0] * D2R, v[1] * D2R, v[2] * D2R);
      else jj.rotation.set(0, 0, 0);
    }
    const pp = p.pelvisPos;
    if (pp) this.j.pelvis.position.set(pp[0], pp[1], pp[2]);
    else this.j.pelvis.position.set(0, 0.98, 0);
  }

  /**
   * Analytic two-bone IK. Places the hand of `side` at world `target`, elbow pointing towards
   * `poleWorld` (a world-space direction).
   */
  solveArm(side, target, poleWorld) {
    const S = this.j[`shoulder${side}`];
    const E = this.j[`elbow${side}`];
    const parent = S.parent;
    parent.updateMatrixWorld(true);
    const inv = _m.copy(parent.matrixWorld).invert();
    const t = _v1.copy(target).applyMatrix4(inv);
    const parentQ = parent.getWorldQuaternion(_q1);
    const pole = _v2.copy(poleWorld).applyQuaternion(_q2.copy(parentQ).invert()).normalize();
    const sc = this.root.scale.x;
    const L1 = UPPER_ARM, L2 = FOREARM;
    const v = _v3.copy(t).sub(S.position);
    let d = v.length() / 1; // parent space has same scale as local joints (scale lives on root)
    d = Math.min(Math.max(d, Math.abs(L1 - L2) + 1e-3), L1 + L2 - 1e-3);
    const vn = v.normalize();
    const cosA = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d);
    const A = Math.acos(THREE.MathUtils.clamp(cosA, -1, 1));
    const cosB = (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2);
    const bend = Math.PI - Math.acos(THREE.MathUtils.clamp(cosB, -1, 1));
    let n = _v4.crossVectors(vn, pole);
    if (n.lengthSq() < 1e-6) n.set(1, 0, 0);
    n.normalize();
    const u = _v5.copy(vn).applyAxisAngle(n, A); // upper-arm direction
    const elbowPos = _v6.copy(S.position).addScaledVector(u, L1);
    const w = _v7.copy(S.position).addScaledVector(vn, d).sub(elbowPos).normalize(); // forearm dir
    const Y = _v8.copy(u).negate();
    let Z = _v9.copy(w).addScaledVector(u, -w.dot(u));
    if (Z.lengthSq() < 1e-6) Z.copy(n).cross(u);
    Z.normalize();
    const X = _v10.crossVectors(Y, Z).normalize();
    _m2.makeBasis(X, Y, Z);
    S.quaternion.setFromRotationMatrix(_m2);
    E.rotation.set(-bend, 0, 0);
    void sc;
  }

  /** Orient a wrist so the hand's -Y follows `dirWorld` (e.g. along the bat handle). */
  alignHand(side, dirWorld, palmWorld) {
    const W = this.j[`wrist${side}`];
    W.parent.updateMatrixWorld(true);
    const pq = W.parent.getWorldQuaternion(_q1).invert();
    const d = _v1.copy(dirWorld).applyQuaternion(pq).normalize().negate(); // local +Y
    const pz = _v2.copy(palmWorld).applyQuaternion(pq);
    pz.addScaledVector(d, -pz.dot(d)).normalize();
    const x = _v3.crossVectors(d, pz).normalize();
    _m2.makeBasis(x, d, pz);
    W.quaternion.setFromRotationMatrix(_m2);
  }

  setVisible(v) { this.root.visible = v; }

  update(dt) {
    if (this.follower) {
      this.root.updateMatrixWorld(true);
      this.follower.update(dt);
    }
  }

  // ---------------------------------------------------------------- replay serialisation
  static get FRAME_SIZE() { return 7 + JOINTS.length * 4 + 3 + 7; }

  writeFrame(arr, off) {
    const r = this.root;
    arr[off++] = r.position.x; arr[off++] = r.position.y; arr[off++] = r.position.z;
    arr[off++] = r.quaternion.x; arr[off++] = r.quaternion.y; arr[off++] = r.quaternion.z; arr[off++] = r.quaternion.w;
    for (const k of JOINTS) {
      const q = this.j[k].quaternion;
      arr[off++] = q.x; arr[off++] = q.y; arr[off++] = q.z; arr[off++] = q.w;
    }
    const pp = this.j.pelvis.position;
    arr[off++] = pp.x; arr[off++] = pp.y; arr[off++] = pp.z;
    const b = this.batPivot;
    if (b) {
      arr[off++] = b.position.x; arr[off++] = b.position.y; arr[off++] = b.position.z;
      arr[off++] = b.quaternion.x; arr[off++] = b.quaternion.y; arr[off++] = b.quaternion.z; arr[off++] = b.quaternion.w;
    } else off += 7;
    return off;
  }

  readFrame(a, off, b2, t) {
    // a/b2: arrays, interpolate between frames with factor t
    const lerp = (i) => a[i] + (b2[i] - a[i]) * t;
    const r = this.root;
    r.position.set(lerp(off), lerp(off + 1), lerp(off + 2));
    _qa.set(a[off + 3], a[off + 4], a[off + 5], a[off + 6]);
    _qb.set(b2[off + 3], b2[off + 4], b2[off + 5], b2[off + 6]);
    r.quaternion.slerpQuaternions(_qa, _qb, t);
    off += 7;
    for (const k of JOINTS) {
      _qa.set(a[off], a[off + 1], a[off + 2], a[off + 3]);
      _qb.set(b2[off], b2[off + 1], b2[off + 2], b2[off + 3]);
      this.j[k].quaternion.slerpQuaternions(_qa, _qb, t);
      off += 4;
    }
    this.j.pelvis.position.set(lerp(off), lerp(off + 1), lerp(off + 2));
    off += 3;
    if (this.batPivot) {
      this.batPivot.position.set(lerp(off), lerp(off + 1), lerp(off + 2));
      _qa.set(a[off + 3], a[off + 4], a[off + 5], a[off + 6]);
      _qb.set(b2[off + 3], b2[off + 4], b2[off + 5], b2[off + 6]);
      this.batPivot.quaternion.slerpQuaternions(_qa, _qb, t);
    }
    off += 7;
    return off;
  }
}

const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3();
const _v6 = new THREE.Vector3(), _v7 = new THREE.Vector3(), _v8 = new THREE.Vector3(), _v9 = new THREE.Vector3(), _v10 = new THREE.Vector3();
