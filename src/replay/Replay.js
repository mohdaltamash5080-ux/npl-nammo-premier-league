import { Humanoid } from '../characters/Humanoid.js';

/**
 * Records the full scene state (every joint of every player, ball, stumps & bails) into a ring of
 * Float32Arrays and plays it back at any speed with interpolation for silky slow motion.
 */
export class Replay {
  constructor(actors, ballMesh, extraObjects) {
    this.actors = actors;
    this.ball = ballMesh;
    this.extras = extraObjects; // Object3Ds (stumps, bails)
    this.frameSize = 1 + 4 + actors.length * Humanoid.FRAME_SIZE + extraObjects.length * 7;
    this.maxFrames = 60 * 9;
    this.frames = [];
    this.pool = [];
    this.recording = false;
    this.playing = false;
    this.time = 0;
  }

  start() {
    this.pool.push(...this.frames);
    this.frames = [];
    this.recording = true;
    this.time = 0;
  }

  stop() { this.recording = false; }

  capture(dt) {
    if (!this.recording) return;
    this.time += dt;
    const f = this.pool.pop() || new Float32Array(this.frameSize);
    let o = 0;
    f[o++] = this.time;
    f[o++] = this.ball.position.x; f[o++] = this.ball.position.y; f[o++] = this.ball.position.z; f[o++] = this.ball.visible ? 1 : 0;
    for (const a of this.actors) o = a.writeFrame(f, o);
    for (const e of this.extras) {
      f[o++] = e.position.x; f[o++] = e.position.y; f[o++] = e.position.z;
      f[o++] = e.quaternion.x; f[o++] = e.quaternion.y; f[o++] = e.quaternion.z; f[o++] = e.quaternion.w;
    }
    this.frames.push(f);
    if (this.frames.length > this.maxFrames) this.pool.push(this.frames.shift());
  }

  get duration() { return this.frames.length ? this.frames[this.frames.length - 1][0] - this.frames[0][0] : 0; }
  get startTime() { return this.frames.length ? this.frames[0][0] : 0; }

  /** Applies the recorded state at absolute record-time t. */
  seek(t) {
    const F = this.frames;
    if (F.length < 2) return;
    let lo = 0, hi = F.length - 1;
    if (t <= F[0][0]) hi = 1;
    else if (t >= F[hi][0]) lo = hi - 1;
    else {
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (F[mid][0] <= t) lo = mid; else hi = mid;
      }
    }
    const a = F[lo], b = F[hi];
    const u = Math.min(1, Math.max(0, (t - a[0]) / Math.max(1e-6, b[0] - a[0])));
    const L = (i) => a[i] + (b[i] - a[i]) * u;
    this.ball.position.set(L(1), L(2), L(3));
    this.ball.visible = a[4] > 0.5;
    let o = 5;
    for (const act of this.actors) o = act.readFrame(a, o, b, u);
    for (const e of this.extras) {
      e.position.set(L(o), L(o + 1), L(o + 2));
      e.quaternion.set(a[o + 3], a[o + 4], a[o + 5], a[o + 6]).slerp(_q.set(b[o + 3], b[o + 4], b[o + 5], b[o + 6]), u);
      o += 7;
    }
  }

  /** Captures current live state so it can be restored after playback. */
  snapshot() {
    const f = new Float32Array(this.frameSize);
    const wasRec = this.recording;
    this.recording = true;
    const saveT = this.time;
    this.capture(0);
    const last = this.frames.pop();
    f.set(last);
    this.pool.push(last);
    this.recording = wasRec;
    this.time = saveT;
    return f;
  }

  restore(f) {
    const saved = this.frames;
    this.frames = [f, f];
    this.seek(f[0]);
    this.frames = saved;
  }
}

import { Quaternion } from 'three';
const _q = new Quaternion();
