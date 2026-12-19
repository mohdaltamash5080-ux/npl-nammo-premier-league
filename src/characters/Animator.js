import { JOINTS } from './Humanoid.js';

/**
 * Keyframe animation for the procedural rig.
 * A clip is { duration, loop, keys: [{ t, p: { joint: [x,y,z]deg, pelvisPos: [x,y,z] } }] }.
 * Sampling uses Catmull-Rom splines per channel (smooth, no stops at keys) and clips crossfade.
 */
export const CHANNELS = [...JOINTS, 'pelvisPos'];
const REST_PELVIS = [0, 0.98, 0];

function zero(ch) { return ch === 'pelvisPos' ? REST_PELVIS : [0, 0, 0]; }

export function normalizeClip(clip) {
  if (clip._norm) return clip;
  const used = new Set();
  clip.keys.forEach((k) => Object.keys(k.p).forEach((c) => used.add(c)));
  const base = clip.base || {};
  clip.channels = [...used];
  clip.keys.forEach((k) => {
    for (const c of CHANNELS) if (!k.p[c]) k.p[c] = base[c] || zero(c);
  });
  clip.channels = CHANNELS;
  clip._norm = true;
  return clip;
}

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function sampleClip(clip, time, out) {
  const keys = clip.keys;
  const n = keys.length;
  let t = time;
  if (clip.loop) t = ((t % clip.duration) + clip.duration) % clip.duration;
  else t = Math.min(Math.max(t, 0), clip.duration);
  let i = 0;
  while (i < n - 1 && keys[i + 1].t <= t) i++;
  const k1 = keys[i];
  const k2 = i < n - 1 ? keys[i + 1] : (clip.loop ? keys[0] : keys[i]);
  const t1 = k1.t;
  const t2 = i < n - 1 ? k2.t : (clip.loop ? clip.duration : k1.t + 1e-3);
  const u = t2 > t1 ? (t - t1) / (t2 - t1) : 0;
  const k0 = i > 0 ? keys[i - 1] : (clip.loop ? keys[n - 1] : k1);
  const k3 = i < n - 2 ? keys[i + 2] : (clip.loop ? keys[(i + 2) % n] : k2);
  const ease = u;
  for (const c of CHANNELS) {
    const a = k0.p[c], b = k1.p[c], cc = k2.p[c], d = k3.p[c];
    const o = out[c] || (out[c] = [0, 0, 0]);
    o[0] = catmull(a[0], b[0], cc[0], d[0], ease);
    o[1] = catmull(a[1], b[1], cc[1], d[1], ease);
    o[2] = catmull(a[2], b[2], cc[2], d[2], ease);
  }
  return out;
}

export class Animator {
  constructor(humanoid) {
    this.h = humanoid;
    this.clip = null;
    this.time = 0;
    this.speed = 1;
    this.pose = {};
    this.prevPose = null;
    this.blend = 1;
    this.blendDur = 0.2;
    this.events = [];
  }

  play(clip, { fade = 0.2, speed = 1, time = 0, force = false } = {}) {
    normalizeClip(clip);
    if (this.clip === clip && !force) { this.speed = speed; return; }
    if (this.clip && fade > 0) {
      this.prevPose = {};
      for (const c of CHANNELS) this.prevPose[c] = [...(this.pose[c] || zero(c))];
      this.blend = 0;
      this.blendDur = fade;
    } else {
      this.prevPose = null;
      this.blend = 1;
    }
    this.clip = clip;
    this.time = time;
    this.speed = speed;
  }

  get progress() { return this.clip ? this.time / this.clip.duration : 0; }
  get done() { return this.clip && !this.clip.loop && this.time >= this.clip.duration; }

  /** Advance & produce the pose (not yet applied – callers may add procedural layers). */
  update(dt) {
    if (!this.clip) return this.pose;
    this.time += dt * this.speed;
    sampleClip(this.clip, this.time, this.pose);
    if (this.prevPose && this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendDur);
      const w = this.blend * this.blend * (3 - 2 * this.blend);
      for (const c of CHANNELS) {
        const a = this.prevPose[c], b = this.pose[c];
        if (c === 'pelvisPos') {
          for (let i = 0; i < 3; i++) b[i] = a[i] + (b[i] - a[i]) * w;
        } else {
          // shortest-arc blending so e.g. a 340° bowling arm blends forward, not backwards
          for (let i = 0; i < 3; i++) {
            let d = b[i] - a[i];
            d = ((d + 180) % 360 + 360) % 360 - 180;
            b[i] = a[i] + d * w;
          }
        }
      }
    }
    return this.pose;
  }

  apply() { this.h.applyPose(this.pose); }
}
