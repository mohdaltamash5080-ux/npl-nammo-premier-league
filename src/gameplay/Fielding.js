import * as THREE from 'three';
import { BOUNDARY_RADIUS } from '../world/Stadium.js';
import { FIELD_READY, PICKUP, THROW, CATCH_READY, IDLE } from '../characters/Clips.js';

// Standard T20 field for a right-hander (world: batter at z≈-9.3 facing +z, off side = −x).
export const FIELD_POSITIONS = [
  { name: 'Point', x: -23, z: -9 },
  { name: 'Cover', x: -24, z: 5 },
  { name: 'Mid-off', x: -11, z: 24 },
  { name: 'Mid-on', x: 12, z: 24 },
  { name: 'Mid-wicket', x: 25, z: 3 },
  { name: 'Square leg', x: 24, z: -12 },
  { name: 'Fine leg', x: 17, z: -54 },
  { name: 'Third man', x: -19, z: -54 },
  { name: 'Long-on', x: 40, z: 44 },
];

const FIELDER_SPEED = 6.6;
const FIELDER_ACCEL = 6;
function timeToCover(d, vmax, a = FIELDER_ACCEL) {
  const dAcc = (vmax * vmax) / (2 * a);
  return d <= dAcc ? Math.sqrt((2 * d) / a) : vmax / a + (d - dAcc) / vmax;
}
const PICKUP_TIME = 0.5;       // bend, gather and set before the throw
const RETURN_OVERHEAD = PICKUP_TIME + 0.34 + 0.15; // pickup + throw wind-up + transfer

/**
 * Fielding AI: predicts the ball, assigns the fielder who can intercept first, runs them to it,
 * resolves catches (with realistic drop chances), gathers, and throws to the right end.
 */
export class Fielding {
  constructor(game, fielders, keeper, bowler) {
    this.g = game;
    this.fielders = fielders.map((actor, i) => ({ actor, home: new THREE.Vector3(FIELD_POSITIONS[i].x, 0, FIELD_POSITIONS[i].z), name: FIELD_POSITIONS[i].name, speed: FIELDER_SPEED, react: 0.28 }));
    this.keeper = { actor: keeper, home: new THREE.Vector3(0, 0, -12.4), name: 'Keeper', speed: 5.5, react: 0.12, isKeeper: true };
    this.bowlerF = { actor: bowler, home: null, name: 'Bowler', speed: 6, react: 0.4, isBowler: true };
    this.state = 'idle';
    this.chaser = null;
    this.backup = null;
    this.holder = null;
    this.handTarget = new THREE.Vector3();
    for (const f of this.fielders) {
      f.actor.postLayer = (a) => this.handsLayer(f, a);
    }
  }

  get all() { return [...this.fielders, this.keeper, this.bowlerF]; }

  reset() {
    this.state = 'idle';
    this.chaser = this.backup = this.holder = null;
    this.catchFlag = null;
    for (const f of this.fielders) {
      f.actor.place(f.home.x, f.home.z);
      f.actor.face(0, -9, 1, 1);
      f.actor.idleClip = FIELD_READY;
      f.actor.release();
      f.actor.anim.time = Math.random() * 2;
      f.reach = false;
    }
  }

  /** Fielders walk in a few steps as the bowler runs in. */
  walkIn(dt) {
    for (const f of this.fielders) {
      const toBat = new THREE.Vector3(0 - f.home.x, 0, -9 - f.home.z).normalize();
      const t = f.home.clone().addScaledVector(toBat, 2.2);
      f.actor.moveTo(t, 1.3, dt, 0.15, 2);
      f.actor.face(0, -9, dt, 3);
    }
  }

  /** Called the instant the ball leaves the bat. */
  onHit(ballState) {
    this.state = 'chase';
    const samples = ballState.predict(8, 1 / 30);
    this.samples = samples;
    let best = null;
    const candidates = this.all.filter((f) => f.actor.root.visible);
    for (const f of candidates) {
      const p0 = f.actor.pos;
      for (const s of samples) {
        if (Math.hypot(s.pos.x, s.pos.z) > BOUNDARY_RADIUS - 0.6) break;
        const catchable = !s.bounced && s.y < 2.5 && s.y > 0.15;
        const stoppable = s.bounced && s.y < 1.1;
        if (!catchable && !stoppable) continue;
        if (f.isKeeper && s.pos.z > p0.z + 4) continue; // keeper only takes balls coming back towards him
        const d = Math.hypot(s.pos.x - p0.x, s.pos.z - p0.z) - (f.isKeeper ? 1.4 : 1.1);
        // fielders must react, then accelerate (≈6 m/s²) – a firm shot into a gap beats them
        const tNeed = d <= 0 ? 0 : f.react + timeToCover(d, f.speed);
        if (tNeed <= s.t) {
          if (!best || s.t < best.t) best = { f, t: s.t, pos: s.pos.clone(), catchable, slack: s.t - tNeed };
          break;
        }
      }
    }
    if (!best) {
      // nobody gets there before the rope – nearest fielder chases the line anyway
      const last = samples.find((s) => Math.hypot(s.pos.x, s.pos.z) > BOUNDARY_RADIUS - 1) || samples[samples.length - 1];
      let nearest = null, nd = 1e9;
      for (const f of this.fielders) {
        const d = f.actor.pos.distanceTo(last.pos);
        if (d < nd) { nd = d; nearest = f; }
      }
      best = { f: nearest, t: last.t, pos: last.pos.clone().setY(0), catchable: false, slack: -1, hopeless: true };
    }
    this.chaser = best.f;
    this.plan = best;
    this.chaser.actor.release();
    this.catchFlag = best.catchable ? best : null;
    this.interceptTime = best.t;
    this.elapsed = 0;
    // backup fielder
    let bd = 1e9;
    this.backup = null;
    for (const f of this.fielders) {
      if (f === this.chaser) continue;
      const d = f.actor.pos.distanceTo(best.pos);
      if (d < bd) { bd = d; this.backup = f; }
    }
  }

  /** Estimated seconds until the ball is back at the stumps (used by the running AI). */
  estimateReturn() {
    if (this.state === 'thrown') return this.throwETA - this.throwElapsed;
    if (this.state === 'held') return 0.8;
    if (this.state === 'gather') return Math.max(0.3, RETURN_OVERHEAD - this.gatherT) + this.throwDistance() / 22;
    if (this.state === 'chase' && this.plan) {
      const remaining = Math.max(0, this.plan.t - this.elapsed);
      const extra = this.plan.hopeless ? 4 : 0;
      return remaining + RETURN_OVERHEAD + this.throwDistance() / 22 + extra;
    }
    return 0;
  }

  throwDistance() {
    const p = this.chaser ? this.chaser.actor.pos : new THREE.Vector3();
    return Math.min(p.distanceTo(_keeperEnd), p.distanceTo(_bowlerEnd));
  }

  handsLayer(f, actor) {
    // reach for the ball with both hands when it is close (catches / stops)
    if (!f.reach) return;
    const b = this.g.ballMesh.position;
    const d = actor.pos.distanceTo(b);
    if (d > 4) return;
    const h = actor.h;
    h.root.updateMatrixWorld(true);
    const side = new THREE.Vector3(0.09, 0, 0).applyQuaternion(h.root.quaternion);
    const pole = new THREE.Vector3(0, -1, 0);
    h.solveArm('L', b.clone().add(side), pole.clone().addScaledVector(side, 6));
    h.solveArm('R', b.clone().sub(side), pole.clone().addScaledVector(side, -6));
  }

  update(dt, ball, ballState, game) {
    this.elapsed += dt;
    const ch = this.chaser;
    if (this.state === 'chase' && ch) {
      const a = ch.actor;
      const target = this.plan.pos;
      // track the live ball once it is rolling slowly (deflections, drops)
      const live = ballState.rolling || ballState.bounces > 0 ? ballState.pos : target;
      const go = (ballState.rolling && ballState.vel.length() < 8) ? live : target;
      const arrived = a.moveTo(go, ch.speed, dt, 0.4);
      if (arrived) a.face(ball.x, ball.z, dt, 6);
      const near = Math.hypot(ball.x - a.pos.x, ball.z - a.pos.z);
      ch.reach = near < 4 && ball.y < 3;
      if (ch.reach && !a.locoLocked && arrived && !ballState.bounces) a.play(CATCH_READY, { fade: 0.15 });
      if (near < (ch.isKeeper ? 1.5 : 1.25) && ball.y < 2.6) {
        if (!ballState.bounces && ballState.hit && !ballState.dropped) {
          // catch attempt
          const speed = ballState.vel.length();
          let p = 0.93 - Math.max(0, speed - 22) * 0.015 - (arrived ? 0 : 0.2) - (ch.isKeeper ? 0.05 : 0);
          if (ball.y > 2.2 || ball.y < 0.35) p -= 0.2;
          if (Math.random() < p) {
            this.state = 'caught';
            this.holder = ch;
            ch.reach = false;
            game.onCaught(ch);
            return;
          }
          ballState.dropped = true;
          ballState.vel.multiplyScalar(-0.25).add(new THREE.Vector3((Math.random() - 0.5) * 4, 2, (Math.random() - 0.5) * 4));
          game.onDropped(ch);
          return;
        }
        if (ballState.vel.length() < 26 || near < 0.9) this.gather(ch, game);
      }
    }
    if (this.state === 'gather') {
      const a = this.holder.actor;
      this.gatherT += dt;
      if (this.gatherT > PICKUP_TIME && !this.throwStarted) {
        this.throwStarted = true;
        const end = game.throwEnd();
        a.face(end.x, end.z, 1, 1);
        a.play(THROW, { fade: 0.1 });
      }
      if (this.throwStarted) {
        const end = game.throwEnd();
        a.face(end.x, end.z, dt, 10);
        if (a.anim.time >= THROW.releaseAt) this.throwBall(game, end);
      }
    }
    if (this.state === 'thrown') {
      this.throwElapsed += dt;
      const a = this.holder.actor;
      if (this.throwElapsed > 0.45 && a.locoLocked) a.release(IDLE);
    }

    // backup runs part of the way
    if (this.backup && this.state !== 'idle') {
      const b = this.backup.actor;
      const tgt = this.plan.pos.clone().lerp(b.pos, 0.55);
      b.moveTo(tgt, 5.5, dt, 1);
    }
    // everyone else watches the ball
    for (const f of this.fielders) {
      if (f === this.chaser || f === this.backup) continue;
      if (f.actor.speed > 0.2) f.actor.moveTo(f.actor.pos, 1, dt);
      f.actor.face(ball.x, ball.z, dt, 3);
    }
  }

  gather(f, game) {
    this.state = 'gather';
    this.holder = f;
    this.gatherT = 0;
    this.throwStarted = false;
    f.reach = false;
    f.actor.speed = 0;
    f.actor.play(PICKUP, { fade: 0.1 });
    game.onGathered(f);
  }

  throwBall(game, end) {
    this.state = 'thrown';
    this.throwElapsed = 0;
    const from = new THREE.Vector3();
    this.holder.actor.h.ballHolder.getWorldPosition(from);
    const to = end.clone().setY(1.0);
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    const vh = THREE.MathUtils.clamp(dist * 0.7 + 10, 13, 26); // realistic flat return
    const t = dist / vh * 1.04;
    const vy = (to.y - from.y + 0.5 * 9.81 * t * t) / t;
    const dir = new THREE.Vector3(to.x - from.x, 0, to.z - from.z).normalize();
    this.throwETA = t;
    game.onThrow(from, new THREE.Vector3(dir.x * vh, vy, dir.z * vh), end);
  }
}

const _keeperEnd = new THREE.Vector3(0, 0, -10.06);
const _bowlerEnd = new THREE.Vector3(0, 0, 10.06);
