import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const D2R = Math.PI / 180;
const SWEET = 0.66; // handle-top → sweet spot distance (m)

// Hand-path key poses for a straight drive in the batter's local frame (+X = towards bowler).
// h: handle-top position, phi: blade angle in the swing plane (0 = toe down, − = toe behind, + = follow-through)
const PATHS = {
  stance: { h: [0.03, 0.94, 0.27], phi: -18 },
  ready: { h: [-0.12, 1.3, 0.16], phi: -128 },
  front: [
    { t: 0, h: [-0.12, 1.3, 0.16], phi: -128 },
    { t: 0.07, h: [0.06, 1.1, 0.28], phi: -70 },
    { t: 0.14, h: [0.3, 0.9, 0.32], phi: -6 },            // contact
    { t: 0.28, h: [0.46, 1.18, 0.22], phi: 80 },
    { t: 0.45, h: [0.38, 1.5, 0.08], phi: 140 },
    { t: 0.9, h: [0.16, 1.6, -0.04], phi: 168 },
  ],
  back: [
    { t: 0, h: [-0.12, 1.3, 0.16], phi: -128 },
    { t: 0.07, h: [-0.02, 1.2, 0.32], phi: -70 },
    { t: 0.14, h: [0.12, 1.05, 0.4], phi: 0 },
    { t: 0.28, h: [0.2, 1.2, 0.18], phi: 90 },
    { t: 0.45, h: [0.06, 1.42, -0.06], phi: 150 },
    { t: 0.9, h: [-0.06, 1.5, -0.12], phi: 175 },
  ],
  defend: [
    { t: 0, h: [-0.12, 1.3, 0.16], phi: -128 },
    { t: 0.08, h: [0.1, 1.05, 0.3], phi: -50 },
    { t: 0.14, h: [0.3, 0.86, 0.32], phi: -16 },
    { t: 0.5, h: [0.3, 0.86, 0.32], phi: -14 },
    { t: 0.9, h: [0.28, 0.88, 0.32], phi: -14 },
  ],
};

function samplePath(keys, t, outH) {
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
  const u = b.t > a.t ? THREE.MathUtils.clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
  const e = u * u * (3 - 2 * u);
  outH.set(a.h[0] + (b.h[0] - a.h[0]) * e, a.h[1] + (b.h[1] - a.h[1]) * e, a.h[2] + (b.h[2] - a.h[2]) * e);
  return a.phi + (b.phi - a.phi) * e;
}

/**
 * Drives the bat pivot along a parametric swing and keeps both gloves on the handle with IK.
 * Shot direction rotates the swing plane, `tilt` lays the bat flat for pulls & cuts.
 */
export class BatSwing {
  constructor(humanoid) {
    this.h = humanoid;
    this.mode = 'stance';
    this.t = 0;
    this.blend = 1;
    this.from = { h: new THREE.Vector3(...PATHS.stance.h), phi: PATHS.stance.phi, s: new THREE.Vector3(1, 0, 0), tilt: 0 };
    this.cur = { h: new THREE.Vector3(...PATHS.stance.h), phi: PATHS.stance.phi, s: new THREE.Vector3(1, 0, 0), tilt: 0 };
    this.shot = null;
    this.tap = 0;
    this.d = new THREE.Vector3(0, -1, 0);
    this.f = new THREE.Vector3(1, 0, 0);
    this.carryOffset = new THREE.Matrix4().compose(
      new THREE.Vector3(0, -0.06, 0.02),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.4, 0, 0)),
      new THREE.Vector3(1, 1, 1),
    );
  }

  setMode(mode, shot = null) {
    this.from.h.copy(this.cur.h);
    this.from.phi = this.cur.phi;
    this.from.s.copy(this.cur.s);
    this.from.tilt = this.cur.tilt;
    this.mode = mode;
    this.shot = shot;
    this.t = 0;
    this.blend = mode === 'swing' ? 1 : 0;
  }

  /** Local-space sweet spot at time `t` of a shot (used to line the batter up with the ball). */
  sweetSpotAt(shot, t) {
    const st = this.evalShot(shot, t, new THREE.Vector3());
    return this.computeD(st.phi, st.s, st.tilt, new THREE.Vector3()).multiplyScalar(SWEET).add(st.h);
  }

  evalShot(shot, t, outH) {
    const keys = PATHS[shot.path];
    let phi = samplePath(keys, t, outH);
    // rotate path towards the shot direction (partial – the body turns as well)
    const a = shot.pathYaw;
    const x = outH.x, z = outH.z;
    const cx = 0.0, cz = 0.12;
    outH.x = cx + (x - cx) * Math.cos(a) + (z - cz) * Math.sin(a);
    outH.z = cz - (x - cx) * Math.sin(a) + (z - cz) * Math.cos(a);
    outH.y += shot.heightAdj * Math.exp(-Math.pow((t - 0.14) / 0.1, 2));
    phi += shot.phiAdj * Math.exp(-Math.pow((t - 0.14) / 0.1, 2));
    return { h: outH, phi, s: shot.s, tilt: shot.tilt * Math.exp(-Math.pow((t - 0.14) / 0.16, 2)) };
  }

  computeD(phi, s, tilt, out) {
    const h = _h.crossVectors(UP, s);
    if (h.x < 0) h.negate();
    h.normalize();
    const p = phi * D2R;
    const w = Math.pow(Math.cos(p / 2), 2);
    const a1 = _a1.set(0, -1, 0).lerp(h, tilt * w).normalize();
    // swing plane spanned by a1 (toe at contact) and s (shot direction)
    const sPerp = _sp.copy(s).addScaledVector(a1, -s.dot(a1)).normalize();
    return out.copy(a1).multiplyScalar(Math.cos(p)).addScaledVector(sPerp, Math.sin(p)).normalize();
  }

  update(dt, time) {
    const H = this.h;
    if (!H.batPivot) return;
    this.t += dt;
    const c = this.cur;
    if (this.mode === 'carry' || this.mode === 'raise') {
      // bat held in the bottom hand while running / celebrating
      H.root.updateMatrixWorld(true);
      const w = H.j.wristR.matrixWorld;
      _m.multiplyMatrices(w, this.carryOffset);
      _inv.copy(H.root.matrixWorld).invert();
      _m.premultiply(_inv);
      _m.decompose(H.batPivot.position, H.batPivot.quaternion, _s);
      if (this.mode === 'raise') H.batPivot.quaternion.multiply(_qFlip);
      H.batPivot.scale.set(1, 1, 1);
      return;
    }

    let target;
    if (this.mode === 'stance') {
      this.tap = Math.sin(time * 2.2) * 0.5 + 0.5;
      target = { h: _t.set(...PATHS.stance.h), phi: PATHS.stance.phi - this.tap * 10, s: _s1.set(1, 0, 0), tilt: 0 };
      target.h.y += this.tap * 0.03;
    } else if (this.mode === 'ready') {
      target = { h: _t.set(...PATHS.ready.h), phi: PATHS.ready.phi, s: _s1.set(1, 0, 0), tilt: 0 };
    } else if (this.mode === 'swing') {
      target = this.evalShot(this.shot, this.t, _t);
    }
    if (target) {
      if (this.blend < 1) {
        this.blend = Math.min(1, this.blend + dt / (this.mode === 'ready' ? 0.28 : 0.35));
        const e = this.blend * this.blend * (3 - 2 * this.blend);
        c.h.lerpVectors(this.from.h, target.h, e);
        c.phi = this.from.phi + (target.phi - this.from.phi) * e;
        c.s.lerpVectors(this.from.s, target.s, e).normalize();
        c.tilt = this.from.tilt + (target.tilt - this.from.tilt) * e;
      } else {
        c.h.copy(target.h); c.phi = target.phi; c.s.copy(target.s); c.tilt = target.tilt;
      }
    }
    this.applyBat();
  }

  applyBat() {
    const H = this.h, c = this.cur;
    const d = this.computeD(c.phi, c.s, c.tilt, this.d);
    let f = this.f.copy(c.s).addScaledVector(d, -c.s.dot(d));
    if (f.lengthSq() < 1e-4) f.set(0, 0, 1).addScaledVector(d, -d.z);
    f.normalize();
    const y = _y.copy(d).negate();
    const x = _x.crossVectors(y, f).normalize();
    _m.makeBasis(x, y, f);
    H.batPivot.position.copy(c.h);
    H.batPivot.quaternion.setFromRotationMatrix(_m);

    // IK: top hand (left) at the top of the handle, bottom hand just below
    H.root.updateMatrixWorld(true);
    const rq = H.root.getWorldQuaternion(_q);
    const top = _p1.copy(c.h).addScaledVector(d, 0.045).applyMatrix4(H.root.matrixWorld);
    const bot = _p2.copy(c.h).addScaledVector(d, 0.16).applyMatrix4(H.root.matrixWorld);
    const poleL = _pl.set(0.9, -0.4, 0.4).applyQuaternion(rq);
    const poleR = _pr.set(-0.5, -1, 0.3).applyQuaternion(rq);
    H.solveArm('L', top, poleL);
    H.solveArm('R', bot, poleR);
    const dW = _dw.copy(d).applyQuaternion(rq);
    const fW = _fw.copy(f).applyQuaternion(rq);
    H.alignHand('L', dW, _tmp.copy(fW).negate());
    H.alignHand('R', dW, fW);
  }

  sweetSpotWorld(out) {
    return out.copy(this.cur.h).addScaledVector(this.d, SWEET).applyMatrix4(this.h.root.matrixWorld);
  }
}

const _h = new THREE.Vector3(), _a1 = new THREE.Vector3(), _sp = new THREE.Vector3(), _t = new THREE.Vector3(), _s1 = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _pl = new THREE.Vector3(), _pr = new THREE.Vector3();
const _dw = new THREE.Vector3(), _fw = new THREE.Vector3(), _tmp = new THREE.Vector3(), _s = new THREE.Vector3();
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _q = new THREE.Quaternion();
const _qFlip = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
