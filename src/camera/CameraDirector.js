import * as THREE from 'three';

/**
 * Broadcast-style camera work: long-lens end-on view for deliveries, an alternative behind-the-
 * batter view, a high wide tracking shot after contact, orbiting celebration shots, a stadium
 * flyover intro and scripted replay angles. All moves are critically damped for a TV feel.
 */
export class CameraDirector {
  constructor(camera) {
    this.cam = camera;
    this.mode = 'intro';
    this.pos = new THREE.Vector3(0, 26, 62);
    this.look = new THREE.Vector3(0, 0, 0);
    this.fov = 40;
    this.tPos = this.pos.clone();
    this.tLook = this.look.clone();
    this.tFov = 40;
    this.stiff = 3;
    this.time = 0;
    this.view = 'broadcast'; // or 'batter'
    this.subject = null;
    this.ball = null;
    this.shake = 0;
  }

  set(mode, opts = {}) {
    this.mode = mode;
    this.followDir = opts.followDir || null;
    this.modeTime = 0;
    Object.assign(this, opts);
    if (opts.cut) {
      this.update(0, true);
      this.pos.copy(this.tPos); this.look.copy(this.tLook); this.fov = this.tFov;
    }
  }

  toggleView() {
    this.view = this.view === 'broadcast' ? 'batter' : 'broadcast';
    return this.view;
  }

  deliveryRig(userBowling) {
    if (userBowling) {
      // bowler's-end view looking down the pitch so line & length are easy to set
      this.tPos.set(0.0, 9.5, 25);
      this.tLook.set(0, 0.0, -5.0);
      this.tFov = 25;
      return;
    }
    if (this.view === 'batter') {
      this.tPos.set(0.35, 2.35, -16.8);
      this.tLook.set(0.0, 1.1, 6);
      this.tFov = 38;
    } else {
      this.tPos.set(0, 6.6, 42);
      this.tLook.set(0, 0.85, -8.2);
      this.tFov = 8.6;
    }
  }

  update(dt, instant = false) {
    this.time += dt;
    this.modeTime = (this.modeTime || 0) + dt;
    const m = this.mode;
    let stiff = 4;
    if (m === 'intro') {
      const t = Math.min(1, this.modeTime / 6);
      const a = -0.8 + t * 2.2;
      const r = 62 - t * 26;
      this.tPos.set(Math.sin(a) * r, 26 - t * 18, Math.cos(a) * r);
      this.tLook.set(0, 2, 0);
      this.tFov = 38;
      stiff = 2.2;
    } else if (m === 'menu') {
      const a = this.time * 0.05;
      this.tPos.set(Math.sin(a) * 34, 7 + Math.sin(this.time * 0.1) * 1.5, Math.cos(a) * 34);
      this.tLook.set(0, 1.5, 0);
      this.tFov = 36;
      stiff = 1.5;
    } else if (m === 'delivery') {
      this.deliveryRig(this.userBowling);
      stiff = 3.5;
    } else if (m === 'follow' && this.ball) {
      // high camera behind the striker's end, looking out along the line of the shot
      const b = this.ball;
      if (!this.followDir) this.followDir = new THREE.Vector3(b.x, 0, b.z + 9.2).normalize();
      const d = this.followDir;
      const dist = Math.hypot(b.x, b.z + 9.2);
      this.tPos.set(-d.x * 30, 20 + Math.min(10, dist * 0.08), -9.2 - d.z * 30);
      this.tLook.set(b.x * 0.9, Math.min(b.y, 14) * 0.6, b.z * 0.9 - 0.9);
      const dd = this.tPos.distanceTo(this.tLook);
      this.tFov = THREE.MathUtils.clamp(2 * Math.atan((16 + dist * 0.3) / (2 * dd)) * 180 / Math.PI, 22, 50);
      stiff = 2.6;
    } else if (m === 'boundaryCam' && this.ball) {
      // low camera near the rope looking back at the ball coming in
      const b = this.ball;
      const dir = new THREE.Vector3(b.x, 0, b.z).normalize();
      this.tPos.copy(dir).multiplyScalar(58).setY(2.2);
      this.tPos.x += dir.z * 12; this.tPos.z -= dir.x * 12;
      this.tLook.set(b.x, Math.max(1, b.y), b.z);
      this.tFov = 34;
      stiff = 5;
    } else if (m === 'orbit' && this.subject) {
      const s = this.subject;
      const a = this.orbitStart + this.modeTime * 0.35;
      this.tPos.set(s.x + Math.sin(a) * 5.2, 1.7 + Math.sin(this.modeTime * 0.6) * 0.2, s.z + Math.cos(a) * 5.2);
      this.tLook.set(s.x, 1.25, s.z);
      this.tFov = 34;
      stiff = 3;
    } else if (m === 'replaySide') {
      this.tPos.set(8.5, 1.3, -8.8);
      this.tLook.set(0.1, 0.9, -9.1);
      this.tFov = 26;
      stiff = 8;
    } else if (m === 'replayBehind') {
      this.tPos.set(-0.4, 1.9, -15.2);
      this.tLook.set(0, 1.2, 4);
      this.tFov = 32;
      stiff = 8;
    } else if (m === 'replayTrack' && this.ball) {
      const b = this.ball;
      this.tPos.set(b.x * 0.4 + 4, 3 + b.y * 0.3, b.z * 0.4 - 16);
      this.tLook.set(b.x, b.y, b.z);
      this.tFov = 30;
      stiff = 4;
    } else if (m === 'aimClose') {
      this.tPos.set(0, 9, 22);
      this.tLook.set(0, 0, -4);
      this.tFov = 26;
    }

    if (instant) return;
    const k = 1 - Math.exp(-stiff * dt);
    this.pos.lerp(this.tPos, k);
    this.look.lerp(this.tLook, Math.min(1, k * 1.4));
    this.fov += (this.tFov - this.fov) * k;
    this.apply();
  }

  apply() {
    this.cam.position.copy(this.pos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - 0.016);
      this.cam.position.x += (Math.random() - 0.5) * this.shake * 0.2;
      this.cam.position.y += (Math.random() - 0.5) * this.shake * 0.2;
    }
    this.cam.lookAt(this.look);
    if (Math.abs(this.cam.fov - this.fov) > 0.01) {
      this.cam.fov = this.fov;
      this.cam.updateProjectionMatrix();
    }
  }
}
