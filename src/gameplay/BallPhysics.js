import * as THREE from 'three';

export const BALL_RADIUS = 0.036;
const G = 9.81;
// 0.5·ρ·Cd·A / m  (ρ=1.2, Cd≈0.45, r=0.036 m, m=0.16 kg)
const DRAG_K = 0.5 * 1.2 * 0.45 * Math.PI * BALL_RADIUS * BALL_RADIUS / 0.16;
const STEP = 1 / 240;

export function onPitch(x, z) { return Math.abs(x) < 1.55 && Math.abs(z) < 11.5; }

/**
 * Cricket-ball flight model: gravity, quadratic drag, conventional swing (lateral acceleration
 * that grows through the flight), seam deviation and spin turn on the bounce, surface-dependent
 * restitution/friction, then rolling resistance on the outfield.
 */
export class BallState {
  constructor() {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.swing = 0;       // lateral accel (m/s²) before first bounce
    this.turn = 0;        // lateral Δv applied on first bounce
    this.seam = 0;        // extra random Δv on first bounce
    this.topspin = 0;     // forward skid factor
    this.bounces = 0;
    this.flightTime = 0;
    this.rolling = false;
    this.stopped = false;
    this.hit = false;     // has been struck by the bat
  }

  copy(o) {
    this.pos.copy(o.pos); this.vel.copy(o.vel);
    this.swing = o.swing; this.turn = o.turn; this.seam = o.seam; this.topspin = o.topspin;
    this.bounces = o.bounces; this.flightTime = o.flightTime; this.rolling = o.rolling; this.stopped = o.stopped; this.hit = o.hit;
    return this;
  }

  clone() { return new BallState().copy(this); }

  /** Integrates `dt` seconds. Returns an array of events ({type:'bounce', pos}) */
  step(dt, events) {
    let t = dt;
    while (t > 1e-6) {
      const h = Math.min(STEP, t);
      t -= h;
      this.substep(h, events);
      if (this.stopped) break;
    }
  }

  substep(h, events) {
    const p = this.pos, v = this.vel;
    this.flightTime += h;
    if (this.rolling) {
      const sp = Math.hypot(v.x, v.z);
      const decel = 1.1 + sp * 0.03; // fast, well-mown T20 outfield
      if (sp <= decel * h) { v.set(0, 0, 0); this.stopped = true; return; }
      const k = (sp - decel * h) / sp;
      v.x *= k; v.z *= k;
      p.x += v.x * h; p.z += v.z * h;
      p.y = BALL_RADIUS;
      return;
    }
    const speed = v.length();
    // drag
    const dk = DRAG_K * speed;
    v.x -= v.x * dk * h; v.y -= v.y * dk * h; v.z -= v.z * dk * h;
    // gravity
    v.y -= G * h;
    // swing before pitching (late swing: grows with flight time)
    if (this.bounces === 0 && !this.hit && this.swing) {
      v.x += this.swing * Math.min(1, 0.35 + this.flightTime * 1.6) * h;
    }
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;

    if (p.y <= BALL_RADIUS) {
      p.y = BALL_RADIUS;
      const pitchSurface = onPitch(p.x, p.z);
      const vin = -v.y;
      const e = pitchSurface ? 0.6 : 0.42;
      // skidding impacts keep most of their pace; steep ones (skiers) lose more on the grass
      const steep = Math.min(1, vin / Math.max(1, Math.hypot(v.x, v.z)));
      const friction = pitchSurface ? (this.hit ? 0.8 : 0.9 - this.topspin * 0.05) : 0.94 - 0.3 * steep;
      v.y = vin * e;
      v.x *= friction; v.z *= friction;
      if (this.bounces === 0 && !this.hit) {
        v.x += this.turn + this.seam;
        // spinners grip and slow, pacers skid
        const grip = Math.abs(this.turn) > 0.5 ? 0.86 : 1.0;
        v.z *= grip;
      }
      this.bounces++;
      events?.push({ type: 'bounce', pos: p.clone(), first: this.bounces === 1 });
      if (v.y < 0.9) { v.y = 0; this.rolling = true; }
    }
  }

  /** Predicts the trajectory: returns array of {t, pos, bounced} samples every `dt`. */
  predict(duration = 6, dt = 1 / 30) {
    const s = this.clone();
    const out = [];
    let t = 0;
    while (t < duration && !s.stopped) {
      out.push({ t, pos: s.pos.clone(), bounced: s.bounces > 0, y: s.pos.y });
      s.step(dt, null);
      t += dt;
    }
    out.push({ t, pos: s.pos.clone(), bounced: s.bounces > 0, y: s.pos.y, stopped: true });
    return out;
  }

  /** Time & state when the ball first crosses plane z = zPlane moving towards -z. */
  predictCrossing(zPlane, maxT = 3) {
    const s = this.clone();
    let t = 0;
    const h = 1 / 480;
    let prev = s.pos.clone();
    while (t < maxT) {
      s.step(h, null);
      t += h;
      if (s.pos.z <= zPlane && prev.z > zPlane) {
        const f = (prev.z - zPlane) / (prev.z - s.pos.z);
        const p = prev.clone().lerp(s.pos, f);
        return { t: t - h * (1 - f), pos: p, vel: s.vel.clone(), bounced: s.bounces > 0 };
      }
      if (s.stopped) break;
      prev.copy(s.pos);
    }
    return null;
  }
}

/**
 * Solves the launch velocity so a delivery released at `from` at `speed` (m/s) pitches at
 * `target` (x,z), accounting for drag and swing. Landing distance is monotonic in the launch
 * angle, so the vertical component is found by bisection (it can't diverge), then the aim line is
 * corrected for swing; a few outer passes converge to millimetres.
 */
export function solveDelivery(from, target, speed, swing) {
  const make = (vy, aimX) => {
    const vh = Math.sqrt(Math.max(1, speed * speed - vy * vy));
    const d = new THREE.Vector3(aimX - from.x, 0, target.z - from.z).normalize();
    const b = new BallState();
    b.pos.copy(from);
    b.vel.set(d.x * vh, vy, d.z * vh);
    b.swing = swing;
    return b;
  };
  const land = (b) => {
    const s = b.clone();
    let tt = 0;
    while (s.bounces === 0 && tt < 5) { s.substep(1 / 480, null); tt += 1 / 480; }
    return { ex: s.pos.x - target.x, ez: s.pos.z - target.z }; // ez > 0: landed short (ball travels −z)
  };
  let aimX = target.x;
  let vy = 0;
  for (let pass = 0; pass < 5; pass++) {
    // bisection on vy: steep down lands short (ez > 0), lofted lands long (ez < 0)
    let lo = -speed * 0.55, hi = speed * 0.6;
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) / 2;
      if (land(make(mid, aimX)).ez > 0) lo = mid; else hi = mid;
      if (hi - lo < 1e-4) break;
    }
    vy = (lo + hi) / 2;
    const r = land(make(vy, aimX));
    if (Math.abs(r.ex) < 0.005 && Math.abs(r.ez) < 0.01) break;
    // lateral error scales with how far down the pitch the aim point is
    aimX -= r.ex;
  }
  return make(vy, aimX);
}
