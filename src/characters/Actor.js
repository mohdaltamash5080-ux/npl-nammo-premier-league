import * as THREE from 'three';
import { Animator } from './Animator.js';
import { RUN, JOG, IDLE, WALK } from './Clips.js';

/** A humanoid + animator + simple locomotion (steering, speed-matched gait selection). */
export class Actor {
  constructor(humanoid) {
    this.h = humanoid;
    this.anim = new Animator(humanoid);
    this.root = humanoid.root;
    this.yaw = 0;
    this.speed = 0;
    this.idleClip = IDLE;
    this.locoLocked = false; // when a scripted clip is playing
    this.postLayer = null;   // fn(actor, dt) for IK etc.
    this.preLayer = null;    // fn(actor, pose, dt) to edit the sampled pose
    this.anim.play(IDLE, { fade: 0 });
  }

  get pos() { return this.root.position; }

  place(x, z, yaw = this.yaw) {
    this.root.position.set(x, 0, z);
    this.yaw = yaw;
    this.root.rotation.set(0, yaw, 0);
    this.speed = 0;
  }

  face(x, z, dt, rate = 8) {
    const want = Math.atan2(x - this.pos.x, z - this.pos.z);
    let d = want - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * rate);
    this.root.rotation.y = this.yaw;
  }

  /** Steer toward target (Vector3 / {x,z}); returns true when within `arrive` metres. */
  moveTo(target, maxSpeed, dt, arrive = 0.25, accel = 9) {
    const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < arrive) {
      this.speed = Math.max(0, this.speed - accel * 1.5 * dt);
      this.gait();
      return true;
    }
    const desired = Math.min(maxSpeed, Math.sqrt(2 * accel * dist) * 0.9);
    this.speed += THREE.MathUtils.clamp(desired - this.speed, -accel * dt * 1.5, accel * dt);
    const step = Math.min(dist, this.speed * dt);
    this.pos.x += (dx / dist) * step;
    this.pos.z += (dz / dist) * step;
    this.face(target.x, target.z, dt, 10);
    this.gait();
    return false;
  }

  gait() {
    if (this.locoLocked) return;
    const s = this.speed;
    if (s > 4.2) this.anim.play(RUN, { fade: 0.18, speed: THREE.MathUtils.clamp(s / 7, 0.75, 1.25) });
    else if (s > 1.9) this.anim.play(JOG, { fade: 0.2, speed: THREE.MathUtils.clamp(s / 3.6, 0.7, 1.3) });
    else if (s > 0.3) this.anim.play(WALK, { fade: 0.25, speed: THREE.MathUtils.clamp(s / 1.4, 0.6, 1.4) });
    else this.anim.play(this.idleClip, { fade: 0.3 });
  }

  play(clip, opts) {
    this.locoLocked = true;
    this.anim.play(clip, { force: true, ...opts });
  }

  release(idle) {
    this.locoLocked = false;
    if (idle) this.idleClip = idle;
    this.gait();
  }

  update(dt) {
    this.anim.update(dt);
    if (this.preLayer) this.preLayer(this, this.anim.pose, dt);
    this.anim.apply();
    if (this.postLayer) this.postLayer(this, dt);
    this.h.update(dt);
  }
}
