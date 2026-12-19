import * as THREE from 'three';
import { IDLE } from '../characters/Clips.js';

const END_Z = 8.95;
const RUN_SPEED = 6.6;
const LANE = { striker: 0.95, non: -0.95 };

/**
 * Batters running between the wickets. The AI decides to set off and to turn for more runs
 * based on when the fielding side is expected to return the ball.
 */
export class Running {
  constructor(striker, nonStriker) {
    this.s = striker;
    this.n = nonStriker;
    this.reset();
  }

  reset() {
    this.running = false;
    this.completed = 0;
    this.dir = 1;          // striker heading to +z
    this.stopRequested = false;
    this.waiting = false;
    this.turnedBack = false;
    this.finished = false;
    this.progress = 0;
    this.wantMore = false;   // player tapped RUN during a run → take another at the turn
  }

  /** Called when the ball reaches the stumps at end z (±10.06). Returns who is short of their ground. */
  runOutAt(endZ) {
    if (!this.running) return null;
    const sign = Math.sign(endZ);
    const short = (a) => a.pos.z * sign < 8.55; // bat not yet grounded behind the popping crease
    if (Math.sign(this.dir) === sign && short(this.s.actor)) return 'striker';
    if (Math.sign(-this.dir) === sign && short(this.n.actor)) return 'non';
    return null;
  }

  /** Player asks for a run: start running, or queue another run at the turn. */
  call() {
    if (!this.running && !this.finished) { this.start(); return 'start'; }
    if (this.running && !this.stopRequested) { this.wantMore = true; return 'more'; }
    return null;
  }

  stop() {
    this.running = false;
    this.finished = true;
    this.s.actor.idleClip = this.n.actor.idleClip = IDLE;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.dir = 1;
    this.s.actor.locoLocked = false;
    this.n.actor.locoLocked = false;
    this.s.swing?.setMode('carry');
    this.n.swing?.setMode('carry');
  }

  /** decide(): returns true to take another run. */
  update(dt, decide, ballDead) {
    if (!this.running) return;
    const sTarget = new THREE.Vector3(LANE.striker, 0, this.dir * END_Z);
    const nTarget = new THREE.Vector3(LANE.non, 0, -this.dir * END_Z);
    const sa = this.s.actor, na = this.n.actor;
    const sArr = sa.moveTo(sTarget, RUN_SPEED, dt, 0.35, 8);
    na.moveTo(nTarget, RUN_SPEED * 0.98, dt, 0.35, 8);

    // progress of the current run (0..1)
    this.progress = 1 - Math.abs(sTarget.z - sa.pos.z) / (2 * END_Z);
    if (ballDead && !this.stopRequested) {
      this.stopRequested = true;
      if (this.progress < 0.55) { this.dir = -this.dir; this.turnedBack = true; }
    }
    if (sArr) {
      if (!this.turnedBack) this.completed += 1;
      this.turnedBack = false;
      const more = this.wantMore;
      this.wantMore = false;
      if (!this.stopRequested && (more || decide())) this.dir = -this.dir;
      else this.stop();
    }
  }
}
