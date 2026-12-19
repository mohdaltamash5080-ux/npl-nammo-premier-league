import * as THREE from 'three';
import { Stadium, BOUNDARY_RADIUS, PITCH_HALF } from './world/Stadium.js';
import { ballTexture } from './world/Textures.js';
import { Humanoid } from './characters/Humanoid.js';
import { Actor } from './characters/Actor.js';
import { ballMesh, blobShadow } from './characters/Body.js';
import * as C from './characters/Clips.js';
import { BallState, solveDelivery, BALL_RADIUS } from './gameplay/BallPhysics.js';
import { BatSwing } from './gameplay/BatSwing.js';
import { Fielding } from './gameplay/Fielding.js';
import { Running } from './gameplay/Running.js';
import { MatchState, TEAMS } from './gameplay/MatchState.js';
import { CameraDirector } from './camera/CameraDirector.js';
import { Replay } from './replay/Replay.js';
import { BallTrail, Fireworks, ringMarker } from './fx/Effects.js';

const D2R = Math.PI / 180;
const STRIKER_HOME = new THREE.Vector3(0.36, 0, -9.35);
const BATTER_YAW = -Math.PI / 2;
const NON_STRIKER_HOME = new THREE.Vector3(1.15, 0, 9.5);

// Extras (IPL / T20 playing conditions)
const POPPING = 8.84;          // popping crease distance from the middle of the pitch
const WIDE_LINE = 0.89;        // painted wide guideline, either side of middle stump (off side)
const LEG_WIDE = 0.6;          // passes behind the batter's legs down the leg side
const WAIST_HEIGHT = 1.0;      // full toss above waist height → no-ball
const SHOULDER_HEIGHT = 1.45;  // short ball above shoulder height counts as a bouncer
const MAX_BOUNCERS = 2;        // per over (IPL allows two)

// Running AI: seconds the ball must still be away from the stumps to risk a run
// (a run from a standing start takes ≈3.0 s; the estimate can be ~0.4 s optimistic)
const RUN_SAFE_FIRST = 3.35;   // first run
const RUN_SAFE_DEFEND = 3.7;   // after a defensive push (slower start)
const RUN_SAFE_MORE = 3.2;     // turning for a 2nd / 3rd run

export const DELIVERIES = {
  pace: { name: 'PACE', kph: [134, 149], swing: 0, turn: 0, seam: 0.35 },
  inswing: { name: 'INSWINGER', kph: [126, 141], swing: 2.1, turn: 0, seam: 0.15 },
  outswing: { name: 'OUTSWINGER', kph: [126, 141], swing: -2.1, turn: 0, seam: 0.15 },
  cutter: { name: 'OFF-CUTTER', kph: [112, 124], swing: 0, turn: 0.9, seam: 0.2 },
  offspin: { name: 'OFF-BREAK', kph: [80, 92], swing: 0.2, turn: 2.0, seam: 0.1, spin: true },
  legspin: { name: 'LEG-BREAK', kph: [76, 88], swing: -0.2, turn: -2.3, seam: 0.1, spin: true },
};

const rand = (a, b) => a + Math.random() * (b - a);
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

export class Game {
  constructor(engine, assets, hud, audio, settings) {
    this.engine = engine;
    this.scene = engine.scene;
    this.hud = hud;
    this.audio = audio;
    this.settings = settings;
    this.assets = assets;
    this.stadium = new Stadium(engine, assets);
    this.cam = new CameraDirector(engine.camera);
    this.time = 0;
    this.timeScale = 1;
    this.paused = false;
    this.phase = 'menu';
    this.ui = { loft: false, foot: 'auto', deliveryType: 'pace', side: 'over' };

    this.buildCast();
    this.buildBall();
    this.fielding = new Fielding(this, this.fielders, this.keeper, this.bowler);
    this.running = new Running({ actor: this.striker, swing: this.strikerSwing }, { actor: this.nonStriker, swing: this.nonSwing });
    const extras = [
      ...this.stadium.wickets.striker.stumps, ...this.stadium.wickets.striker.bails,
      ...this.stadium.wickets.bowler.stumps, ...this.stadium.wickets.bowler.bails,
    ];
    this.replay = new Replay(this.allActors.map((a) => a.h), this.ballMesh, extras);
    this.trail = new BallTrail(this.scene);
    this.fireworks = new Fireworks(this.scene);
    this.aimMarker = ringMarker(0x19e3c4, 0.32);
    this.aimMarker.visible = false;
    this.bounceMarker = ringMarker(0xff2e88, 0.11);
    this.bounceMarker.visible = false;
    this.scene.add(this.aimMarker, this.bounceMarker);
    this.aimTarget = new THREE.Vector3(-0.1, 0, -5.5);
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.placeForMenu();
    this.cam.set('intro');
  }

  // ------------------------------------------------------------------ setup
  buildCast() {
    const A = TEAMS.A, B = TEAMS.B;
    const glb = this.assets || {};
    const add = (role, team, name, number, idx) => {
      const h = new Humanoid({ role, kit: team.kit, name, number, glb: glb[role === 'batter' ? 'batter' : role === 'bowler' ? 'bowler' : 'fielder'], height: 0.96 + ((idx * 37) % 9) / 100 });
      this.scene.add(h.root);
      return new Actor(h);
    };
    this.striker = add('batter', A, 'RAO', 45, 0);
    this.nonStriker = add('batter', A, 'MEHTA', 18, 1);
    this.bowler = add('bowler', B, 'TIWARI', 93, 2);
    this.keeper = add('keeper', B, 'DHAR', 7, 3);
    this.umpire = add('umpire', { kit: { primary: '#7fb6e8', secondary: '#1b2a4a', trousers: 0x23232b } }, '', 0, 4);
    this.fielders = [];
    for (let i = 0; i < 9; i++) this.fielders.push(add('fielder', B, B.players[i].split(' ').pop().toUpperCase(), 10 + i * 7, i + 5));
    this.allActors = [this.striker, this.nonStriker, this.bowler, this.keeper, this.umpire, ...this.fielders];

    this.strikerSwing = new BatSwing(this.striker.h);
    this.nonSwing = new BatSwing(this.nonStriker.h);
    this.striker.postLayer = () => this.strikerSwing.update(this.dtLast || 0.016, this.time);
    this.nonStriker.postLayer = () => this.nonSwing.update(this.dtLast || 0.016, this.time);
    this.striker.preLayer = (a, pose) => this.batterTwist(pose);
    this.keeper.idleClip = C.KEEPER_CROUCH;
    this.keeper.postLayer = (a) => this.keeperHands(a);
    this.umpire.idleClip = C.UMPIRE_STAND;
  }

  buildBall() {
    this.ballMesh = ballMesh(ballTexture());
    this.scene.add(this.ballMesh);
    this.ballShadow = blobShadow(0.22);
    this.scene.add(this.ballShadow);
    this.ball = new BallState();
    this.ballMode = 'held';
    this.ballHolder = null;
  }

  setTeamsFor(match) {
    const bat = match.inn.bat, bowl = match.inn.bowl;
    const inn = match.inn;
    const nm = (i, t) => t.players[i].split(' ').pop().toUpperCase();
    this.striker.h.setKit(bat.kit, nm(inn.striker, bat), 45);
    this.nonStriker.h.setKit(bat.kit, nm(inn.nonStriker, bat), 18);
    this.bowler.h.setKit(bowl.kit, nm(inn.bowlerIdx, bowl), 93);
    this.keeper.h.setKit(bowl.kit, nm(6, bowl), 7);
    this.fielders.forEach((f, i) => f.h.setKit(bowl.kit, nm(i, bowl), 10 + i * 7));
  }

  placeForMenu() {
    this.stadium.wickets.striker.reset();
    this.stadium.wickets.bowler.reset();
    this.striker.place(STRIKER_HOME.x, STRIKER_HOME.z, BATTER_YAW);
    this.striker.idleClip = C.BAT_STANCE;
    this.striker.release();
    this.strikerSwing.setMode('stance');
    this.nonStriker.place(NON_STRIKER_HOME.x, NON_STRIKER_HOME.z, Math.PI);
    this.nonSwing.setMode('carry');
    this.bowler.place(-0.6, 20, Math.PI);
    this.keeper.place(0, -12.4, 0);
    this.keeper.release();
    this.umpire.place(0.4, 11.6, Math.PI);
    this.umpire.release();
    this.fielding?.reset();
    this.ballMode = 'held';
    this.ballHolder = this.bowler;
  }

  // ------------------------------------------------------------------ modes
  start(mode, overs) {
    this.mode = mode;
    this.match = new MatchState(mode, overs);
    this.userBowling = mode === 'bowling';
    this.setTeamsFor(this.match);
    this.hud.mode({ batting: 'BATTING PRACTICE', bowling: 'BOWLING PRACTICE', match: `T20 QUICK MATCH · ${overs} OV` }[mode]);
    this.hud.scoreboard(this.match);
    this.stadium.showOnScreen(TEAMS.A.short, `${TEAMS.A.short} vs ${TEAMS.B.short}`, '#0b4fc4');
    this.paused = false;
    this.ballsThisOverType = null;
    this.nextBall(true);
  }

  quit() {
    this.hud.runButton(false, 'RUN');
    this.runBtnState = null;
    this.phase = 'menu';
    this.cam.set('menu');
    this.placeForMenu();
    this.aimMarker.visible = false;
    this.hud.hideSpeed();
  }

  nextBall(first = false) {
    const W = this.stadium.wickets;
    W.striker.reset(); W.bowler.reset();
    this.ball = new BallState();
    this.ballMode = 'held';
    this.ballHolder = this.bowler;
    this.shot = null;
    this.aiPlan = null;
    this.outcome = null;
    this.deadTimer = 0;
    this.liveTimer = 0;
    this.trail.clear();
    this.bounceMarker.visible = false;
    this.timeScale = 1;
    this.stadium.cheer(0.06, 0.1);
    this.running.reset();
    this.fielding.reset();
    this.firstBounce = null;
    this.keeperCollect = false;
    this.noBall = null;
    this.creaseCross = null;
    this.runBtnState = null;
    this.updateRunButton();
    this.contactMade = false;
    if (this.match?.inn.freeHit) this.hud.banner('FREE HIT', 'Batter can\'t be bowled or caught', { ms: 2200 });

    // batters
    this.striker.place(STRIKER_HOME.x, STRIKER_HOME.z, BATTER_YAW);
    this.striker.idleClip = C.BAT_STANCE;
    this.striker.release();
    this.striker.anim.play(C.BAT_STANCE, { fade: 0, force: true });
    this.strikerSwing.setMode('stance');
    this.strikerSwing.blend = 1;
    this.batterShift = null;
    this.nonStriker.place(NON_STRIKER_HOME.x, NON_STRIKER_HOME.z, Math.PI);
    this.nonStriker.release(C.IDLE);
    this.nonSwing.setMode('carry');

    // delivery choice
    if (this.userBowling) {
      this.delivery = { ...DELIVERIES[this.ui.deliveryType], type: this.ui.deliveryType, side: this.ui.side };
    } else {
      this.delivery = this.chooseAIDelivery();
    }
    this.setupBowler();
    this.umpire.place(this.delivery.side === 'over' ? 0.45 : -0.55, 11.7, Math.PI);
    this.umpire.release(C.UMPIRE_STAND);

    this.cam.userBowling = this.userBowling;
    this.cam.set('delivery', { cut: true });
    this.replay.start();
    this.replayRecordOffset = this.time;
    this.contactTime = null;
    this.releaseTime = null;
    this.maxDist = 0;
    this.hud.show('bat-controls', !this.userBowling);
    this.hud.show('bowl-controls', this.userBowling);
    this.hud.show('next-btn', false);
    this.hud.hideSpeed();

    if (this.userBowling) {
      this.phase = 'aim';
      this.meterRunning = false;
      this.aimMarker.visible = true;
      this.aimMarker.position.set(this.aimTarget.x, 0.03, this.aimTarget.z);
      this.hud.el.bowlBtn.textContent = 'BOWL';
      this.hud.el.bowlBtn.classList.remove('armed');
      this.updateAimHint();
    } else {
      this.phase = 'prep';
      this.prepTimer = first ? 1.6 : 1.0;
      this.aimMarker.visible = false;
    }
  }

  setupBowler() {
    const d = this.delivery;
    const spin = !!d.spin;
    this.bowlLaneX = d.side === 'over' ? -0.62 : 0.78;
    this.runupStartZ = spin ? 16.5 : 27;
    this.deliverStartZ = spin ? 12.0 : 13.4;
    this.runSpeed = spin ? 4.3 : 6.9;
    this.bowler.place(this.bowlLaneX, this.runupStartZ, Math.PI);
    this.bowler.idleClip = C.IDLE;
    this.bowler.play(C.IDLE, { fade: 0 });
    this.deliveryClip = C.deliveryClip(spin);
    this.keeper.place(0, spin ? -11.0 : -12.6, 0);
    this.keeper.idleClip = C.KEEPER_CROUCH;
    this.keeper.release();
    this.keeper.play(C.KEEPER_CROUCH, { fade: 0 });
    this.keeper.locoLocked = false;
  }

  chooseAIDelivery() {
    const inn = this.match.inn;
    const overNo = Math.floor(inn.balls / 6);
    const spinOver = this.mode === 'match' ? overNo % 2 === 1 : Math.random() < 0.3;
    let type;
    if (spinOver) type = Math.random() < 0.5 ? 'offspin' : 'legspin';
    else {
      const r = Math.random();
      type = r < 0.4 ? 'pace' : r < 0.6 ? 'inswing' : r < 0.8 ? 'outswing' : 'cutter';
    }
    const base = DELIVERIES[type];
    const r = Math.random();
    let z;
    if (base.spin) z = r < 0.15 ? -8.2 : r < 0.75 ? rand(-7.4, -5.6) : rand(-5.4, -4.2);
    else z = r < 0.1 ? rand(-9.6, -9.1) : r < 0.35 ? rand(-8.2, -6.8) : r < 0.75 ? rand(-6.6, -4.4) : r < 0.92 ? rand(-3.8, -1.8) : rand(-0.5, 1.5);
    const x = THREE.MathUtils.clamp(-0.14 + gauss() * 0.22 - (type === 'inswing' ? 0.25 : 0) + (type === 'outswing' ? 0.12 : 0) - (type === 'offspin' ? 0.2 : 0) + (type === 'legspin' ? 0.25 : 0) - (type === 'cutter' ? 0.18 : 0), -0.85, 0.6);
    const kph = rand(base.kph[0], base.kph[1]);
    return { ...base, type, target: new THREE.Vector3(x, 0, z), kph, side: Math.random() < 0.8 ? 'over' : 'round', accuracy: 1, overstep: Math.random() < 0.03 };
  }

  // ------------------------------------------------------------------ user input
  onSwipe(ev, camera) {
    if (this.phase === 'replay') { this.skipReplay(); return; }
    if (this.userBowling || !['flight', 'delivery', 'runup'].includes(this.phase)) return;
    if (this.phase !== 'flight') return; // swiping before release does nothing
    // camera-relative direction
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0); right.y = 0; right.normalize();
    const fwd = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).negate(); fwd.y = 0; fwd.normalize();
    const dir = right.multiplyScalar(ev.dx).addScaledVector(fwd, -ev.dy).normalize();
    this.playShot(dir, { loft: this.ui.loft, foot: this.ui.foot });
  }

  onTap(ev) {
    if (this.phase === 'replay') { this.skipReplay(); return; }
    if (this.userBowling || this.phase !== 'flight') return;
    this.playShot(new THREE.Vector3(0, 0, 1), { defend: true, foot: this.ui.foot });
  }

  onDrag(ev, camera) {
    if (this.phase !== 'aim' || this.meterRunning) return;
    const ndc = new THREE.Vector2((ev.x / innerWidth) * 2 - 1, -(ev.y / innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, p)) return;
    if (p.z > 4 || Math.abs(p.x) > 3) return; // ignore drags far from the pitch
    this.aimTarget.set(THREE.MathUtils.clamp(p.x, -1.3, 1.3), 0, THREE.MathUtils.clamp(p.z, -9.7, 2.5));
    this.aimMarker.position.set(this.aimTarget.x, 0.03, this.aimTarget.z);
    this.updateAimHint();
  }

  updateAimHint() {
    const z = this.aimTarget.z, x = this.aimTarget.x;
    const len = z < -9.0 ? 'YORKER' : z < -7.2 ? 'FULL' : z < -4.6 ? 'GOOD LENGTH' : z < -1.5 ? 'SHORT' : 'BOUNCER';
    const line = x < -0.55 ? 'WIDE OUTSIDE OFF' : x < -0.2 ? 'OFF STUMP' : x < 0.12 ? 'STUMPS' : x < 0.45 ? 'LEG STUMP' : 'DOWN LEG';
    document.getElementById('bowl-hint').textContent = `${len} · ${line} — drag marker · tap BOWL, then stop the meter in the green`;
  }

  setDeliveryType(t) {
    this.ui.deliveryType = t;
    if (this.phase === 'aim') {
      this.delivery = { ...DELIVERIES[t], type: t, side: this.ui.side };
      this.setupBowler();
    }
  }

  setSide(side) {
    this.ui.side = side;
    if (this.phase === 'aim') { this.delivery.side = side; this.setupBowler(); }
  }

  /** BOWL button: first press starts the meter, second press locks accuracy/pace. */
  bowlPress() {
    if (this.phase !== 'aim') return;
    if (!this.meterRunning) {
      this.meterRunning = true;
      this.meterT = 0;
      this.hud.el.bowlBtn.textContent = 'STOP';
      this.hud.el.bowlBtn.classList.add('armed');
      return;
    }
    const v = this.meterValue;
    // green zone 0.38–0.56 (see CSS) → perfect
    const centre = 0.47;
    const err = Math.max(0, Math.abs(v - centre) - 0.09);
    const accuracy = THREE.MathUtils.clamp(1 - err / 0.35, 0, 1);
    const d = this.delivery;
    const kph = d.kph[0] + (d.kph[1] - d.kph[0]) * (0.35 + 0.65 * accuracy) * (v > centre ? 1 : 0.92);
    const miss = (1 - accuracy) * 0.9;
    const a = Math.random() * Math.PI * 2;
    d.target = this.aimTarget.clone().add(new THREE.Vector3(Math.cos(a) * miss * 0.6, 0, Math.sin(a) * miss));
    d.kph = kph;
    d.accuracy = accuracy;
    d.overstep = v > 0.91; // pushed too hard → front foot over the popping crease
    this.meterRunning = false;
    this.hud.el.bowlBtn.textContent = accuracy > 0.95 ? 'PERFECT' : accuracy > 0.6 ? 'GOOD' : 'LOOSE';
    this.hud.timing(accuracy > 0.95 ? 'PERFECT RELEASE' : accuracy > 0.6 ? 'GOOD RELEASE' : 'LOOSE RELEASE', accuracy > 0.95 ? 'perfect' : accuracy > 0.6 ? 'good' : 'poor');
    this.aimMarker.visible = false;
    this.hud.show('bowl-controls', false);
    this.phase = 'runup';
    this.audio.click();
  }

  toggleCamera() {
    const v = this.cam.toggleView();
    if (this.phase === 'prep' || this.phase === 'runup' || this.phase === 'delivery' || this.phase === 'flight') this.cam.set('delivery');
    return v;
  }

  // ------------------------------------------------------------------ batting
  batterTwist(pose) {
    const s = this.shot;
    if (!s || !s.twist) return;
    const t = this.striker.anim.time;
    const w = THREE.MathUtils.smoothstep(t, 0.05, 0.35);
    pose.pelvis[1] += s.twist * 0.5 * w;
    pose.chest[1] += s.twist * w;
    pose.spine[1] += s.twist * 0.4 * w;
  }

  /** Builds and plays a shot. dirW: desired world direction of the hit. */
  playShot(dirW, { defend = false, loft = false, foot = 'auto', timingNoise = 0 } = {}) {
    if (this.phase !== 'flight' || this.shot) return;
    const bs = this.ball;
    const short = (this.delivery.target.z > -4.0);
    let path = defend ? 'defend' : (foot === 'back' || (foot === 'auto' && short)) ? 'back' : 'front';
    // world → batter-local direction (batter yaw −90°)
    const sLocal = new THREE.Vector3(dirW.z, 0, -dirW.x).normalize();
    let psi = Math.atan2(sLocal.x, sLocal.z) / D2R; // 90 = straight, 0 = point, 180 = square leg
    if (psi < -90) psi += 360;
    const psiAnim = THREE.MathUtils.clamp(psi, -5, 195);
    const sAnim = new THREE.Vector3(Math.sin(psiAnim * D2R), 0, Math.cos(psiAnim * D2R));
    if (defend) sAnim.set(1, 0, 0.05).normalize();
    const behind = psi < 10 || psi > 170;
    let tilt = 0;
    if (path === 'back') tilt = (psi > 115 || psi < 60) ? 0.85 : 0.3;
    const shot = {
      path, s: sAnim, tilt,
      pathYaw: THREE.MathUtils.clamp((psiAnim - 90) * 0.55, -55, 60) * D2R,
      heightAdj: 0, phiAdj: 0,
      dirW: dirW.clone(), defend, loft: loft && !defend, behind,
    };
    // where would the sweet spot be at contact with the batter at home?
    const home = this.striker.root;
    home.updateMatrixWorld(true);
    const ssLocal = this.strikerSwing.sweetSpotAt(shot, 0.14);
    const ssWorld = ssLocal.clone().applyMatrix4(home.matrixWorld);
    const crossing = bs.predictCrossing(ssWorld.z);
    shot.zc = ssWorld.z;
    if (!crossing) {
      shot.e = 1; shot.reachMiss = true;
    } else {
      const dy = crossing.pos.y - ssWorld.y;
      if (dy > 0.55 && path === 'front' && !defend) { shot.path = 'back'; shot.tilt = 0.8; path = 'back'; }
      shot.heightAdj = THREE.MathUtils.clamp(dy * 0.85, -0.3, 0.65);
      shot.e = 0.14 - crossing.t + timingNoise;
      shot.crossing = crossing;
      const dx = crossing.pos.x - ssWorld.x;
      shot.reachMiss = Math.abs(dx) > 0.95 || crossing.pos.y > 1.95;
      const shift = THREE.MathUtils.clamp(dx, -0.62, 0.62);
      this.batterShift = { from: home.position.x, to: home.position.x + shift, t: 0, dur: Math.max(0.1, Math.min(0.22, crossing.t)) };
    }
    shot.twist = defend ? 4 : path === 'back' ? (psi > 115 ? 35 : psi < 60 ? -20 : 10) : THREE.MathUtils.clamp((psi - 90) * 0.35, -25, 30);
    const clip = defend ? C.frontFootClip(0.55) : path === 'front' ? C.frontFootClip(1, shot.loft) : C.backFootClip();
    this.striker.play(clip, { fade: 0.06 });
    this.strikerSwing.setMode('swing', shot);
    this.shot = shot;
  }

  resolveContact() {
    const s = this.shot;
    s.resolved = true;
    const e = s.e;
    const ae = Math.abs(e);
    if (s.reachMiss || ae > 0.115) {
      if (!this.userBowling) this.hud.timing(ae > 0.5 ? 'MISSED' : e < 0 ? 'TOO EARLY' : 'TOO LATE', 'poor');
      s.missed = true;
      return;
    }
    const vin = this.ball.vel.length();
    const edge = ae > 0.085 && !s.defend;
    const q = THREE.MathUtils.clamp(1 - ae / 0.085, 0, 1);
    let dir = s.dirW.clone();
    let speed, elev;
    if (edge) {
      const outside = Math.random() < 0.7;
      dir.set(outside ? rand(-0.55, -0.15) : rand(0.1, 0.4), 0, -1).normalize();
      speed = vin * rand(0.4, 0.6);
      elev = rand(-2, 14);
      this.audio.edge();
      if (!this.userBowling) this.hud.timing('EDGED!', 'poor');
      // inside edge onto the stumps
      if (!outside && Math.abs(this.ball.pos.x) < 0.2 && Math.random() < 0.45) {
        dir.set(rand(-0.15, 0.15), 0, -1).normalize();
        speed = vin * 0.35; elev = -2;
      }
    } else {
      // timing rotates the ball: late → squarer on the off side, early → leg side
      const rot = -e * 4.2;
      dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), rot).normalize();
      if (s.defend) {
        speed = rand(3, 6); elev = -6;
        dir.set(rand(-0.3, 0.3), 0, 1).normalize();
      } else if (s.loft) {
        speed = (27 + 11 * q) * (0.9 + 0.15 * Math.min(1, vin / 38));
        elev = 24 + q * 10 - (q < 0.35 ? -18 : 0);
        if (q < 0.3) speed *= 0.55; // skied
      } else {
        speed = (24 + 12 * q) * (0.9 + 0.15 * Math.min(1, vin / 38));
        elev = s.path === 'back' ? rand(0, 7) : rand(-3, 2.5); // kept down – skims along the grass
        if (q < 0.35) { speed *= 0.6; elev += 8; }
      }
      const label = ae < 0.022 ? ['PERFECT', 'perfect'] : ae < 0.05 ? ['GOOD TIMING', 'good'] : e < 0 ? ['EARLY', 'poor'] : ['LATE', 'poor'];
      if (!this.userBowling && !s.defend) this.hud.timing(label[0], label[1]);
      this.audio.bat(s.defend ? 0.35 : q);
      if (ae < 0.022 && s.loft) {
        this.timeScale = 0.35; this.slowmoTimer = 0.55;
        this.cam.shake = 0.6;
      }
    }
    const v = dir.multiplyScalar(speed * Math.cos(elev * D2R));
    v.y = speed * Math.sin(elev * D2R);
    this.ball.vel.copy(v);
    this.contactMade = true;
    this.ball.hit = true;
    this.ball.bounces = 0;
    this.ball.rolling = false;
    this.ball.swing = 0;
    this.ball.dropped = false;
    this.ball.edged = edge;
    this.contactTime = this.time;
    this.hitQuality = q;
    this.phase = 'live';
    this.liveTimer = 0;
    this.fielding.onHit(this.ball);
    this.cam.ball = this.ballMesh.position;
    this.runDecisionAt = this.time + 0.35;
    if (!edge && !s.defend) {
      this.stadium.cheer(0.35 + q * 0.4, 1.5);
    }
  }

  // ------------------------------------------------------------------ AI batter
  planAIShot() {
    // read line & length from the actual ball once released
    const b = this.ball;
    const cross = b.predictCrossing(-9.0);
    if (!cross) return;
    const bounceZ = this.delivery.target.z;
    const x = cross.pos.x, y = cross.pos.y;
    const inn = this.match.inn;
    let aggression = 0.3;
    if (inn.target != null) {
      const need = inn.target - inn.runs, left = Math.max(1, inn.overs * 6 - inn.balls);
      aggression = THREE.MathUtils.clamp(need / left / 2, 0.1, 0.95);
    }
    if (inn.freeHit || this.noBall) aggression = Math.max(aggression, 0.9); // nothing to lose
    const d = this.delivery;
    // difficulty raises timing error
    const goodLength = bounceZ > -7.0 && bounceZ < -4.4 ? 1 : 0;
    const onStumps = Math.abs(x) < 0.25 ? 1 : 0;
    const movement = Math.abs(d.swing) > 1 || Math.abs(d.turn) > 1 ? 1 : 0;
    const pace = d.kph > 140 ? 1 : 0;
    const sigma = 0.026 + 0.02 * goodLength * (0.4 + 0.6 * (d.accuracy ?? 1)) + 0.012 * onStumps + 0.014 * movement + 0.01 * pace + 0.012 * aggression;
    // leave?
    if ((x < -0.62 && Math.random() < 0.75) || y > 1.75) { this.aiPlan = { leave: true }; return; }
    let dirAngle; // world: 0 = straight (+z), negative = off side (−x)
    let loft = Math.random() < 0.12 + aggression * 0.55;
    let defend = false;
    if (bounceZ < -8.8) { dirAngle = rand(-15, 15); loft = false; }          // yorker – dig it out
    else if (bounceZ < -6.8) dirAngle = x < -0.18 ? rand(-60, -25) : x > 0.15 ? rand(20, 55) : rand(-18, 18);
    else if (bounceZ < -4.4) {
      if (Math.random() < 0.38 - aggression * 0.3) defend = true;
      dirAngle = x < -0.2 ? rand(-75, -35) : rand(10, 60);
    } else dirAngle = x < -0.3 ? rand(-105, -80) : rand(70, 115);            // cut / pull
    // aim for gaps between fielders
    dirAngle = this.findGap(dirAngle);
    const dir = new THREE.Vector3(Math.sin(dirAngle * D2R), 0, Math.cos(dirAngle * D2R));
    let err = gauss() * sigma;
    if (Math.random() < 0.06 + sigma) err += (Math.random() < 0.5 ? -1 : 1) * rand(0.06, 0.14); // a genuine mistake
    // swipe so the bat meets the ball 0.14s later (+ error)
    this.aiPlan = { swipeAt: this.time + Math.max(0.02, cross.t - 0.14), dir, loft, defend, err };
  }

  findGap(angleDeg) {
    // fielders' angles from the batter; nudge the shot into the biggest nearby gap
    const angs = this.fielders.map((f) => Math.atan2(f.pos.x - STRIKER_HOME.x, f.pos.z - STRIKER_HOME.z) / D2R);
    let best = angleDeg, bestScore = -1;
    for (let a = angleDeg - 25; a <= angleDeg + 25; a += 5) {
      const gap = Math.min(...angs.map((f) => Math.abs(((a - f + 540) % 360) - 180)));
      if (gap > bestScore) { bestScore = gap; best = a; }
    }
    return best;
  }

  // ------------------------------------------------------------------ fielding callbacks
  throwEnd() {
    // throw to the end the striker is running towards (default: keeper)
    // throw to the end where the batter has further to go
    if (this.running.running) {
      const dir = this.running.dir; // striker heading to sign(dir) end
      const sLeft = Math.abs(dir * 8.95 - this.striker.pos.z);
      const nLeft = Math.abs(-dir * 8.95 - this.nonStriker.pos.z);
      const endZ = sLeft >= nLeft ? dir : -dir;
      return new THREE.Vector3(0, 0, endZ * PITCH_HALF);
    }
    return new THREE.Vector3(0, 0, -PITCH_HALF);
  }

  onCaught(f) {
    this.ballMode = 'heldBy';
    this.ballHolder = f.actor;
    this.audio.gloves();
    f.actor.play(C.BOWLER_CELEBRATE, { fade: 0.2 });
    this.endBall({ wicket: 'caught', by: f.name, actor: f.actor });
  }

  onDropped(f) {
    this.hud.banner('DROPPED!', `${f.name} puts it down`, { ms: 1400 });
    this.audio.groan();
  }

  onGathered(f) {
    this.ballMode = 'heldBy';
    this.ballHolder = f.actor;
    this.audio.gloves();
  }

  onThrow(from, vel, end) {
    this.ballMode = 'free';
    this.ball = new BallState();
    this.ball.pos.copy(from);
    this.ball.vel.copy(vel);
    this.ball.hit = true;
    this.ball.thrown = true;
    this.ball.bounces = 1; // a throw can't be caught
    this.throwTarget = end;
  }

  keeperHands(a) {
    const b = this.ballMesh.position;
    if (!this.ballMode || this.phase === 'menu') return;
    const tracking = (this.phase === 'flight' && b.z < -6) || (this.ball.thrown && this.throwTarget?.z < 0 && b.distanceTo(a.pos) < 8);
    if (!tracking && !(this.ballMode === 'heldBy' && this.ballHolder === a)) return;
    const h = a.h;
    h.root.updateMatrixWorld(true);
    const target = this.ballMode === 'heldBy' && this.ballHolder === a
      ? new THREE.Vector3(a.pos.x, 0.9, a.pos.z + 0.45)
      : new THREE.Vector3(THREE.MathUtils.clamp(b.x, a.pos.x - 0.9, a.pos.x + 0.9), THREE.MathUtils.clamp(b.y, 0.25, 1.9), Math.max(b.z, a.pos.z + 0.35));
    const side = new THREE.Vector3(0.07, 0, 0);
    h.solveArm('L', target.clone().add(side), new THREE.Vector3(1, -1, -0.3));
    h.solveArm('R', target.clone().sub(side), new THREE.Vector3(-1, -1, -0.3));
  }

  // ------------------------------------------------------------------ end of ball
  endBall(info) {
    if (this.outcome) return;
    this.outcome = { ...info, at: this.time };
    this.phase = 'dead';
    this.deadTimer = 0;
  }

  finalizeOutcome() {
    const o = this.outcome;
    let runs = 0, boundary = 0;
    if (o.boundary) { runs = o.boundary; boundary = o.boundary; }
    else if (!o.wicket) runs = this.running.completed;
    else if (o.wicket === 'run out') runs = o.runsBefore || 0;
    const wasFreeHit = this.match.inn.freeHit;
    const wide = !this.noBall && !o.wicket && this.isWide();
    const extra = this.noBall ? 'nb' : wide ? 'wd' : null;
    const res = { runs, boundary, wicket: o.wicket || false, extra, who: o.who };
    const rec = this.match.record(res);
    this.hud.scoreboard(this.match);
    const inn = this.match.inn;
    const W = this.stadium;
    const batterPOV = !this.userBowling;
    if (o.wicket && !rec.wicket) {
      // reprieve: bowled / caught off a no-ball or a free hit
      this.hud.banner('NOT OUT!', extra === 'nb' ? 'NO BALL – FREE HIT NEXT' : 'FREE HIT', { ms: 2600 });
      W.showOnScreen('NOT OUT', extra === 'nb' ? 'NO BALL' : 'FREE HIT', '#ff7a18');
      W.cheer(1, 3);
      this.audio.cheer(0.8, 2.5);
      this.umpire.play(extra === 'nb' ? C.UMPIRE_NOBALL : C.UMPIRE_STAND, { fade: 0.2 });
    } else if (rec.wicket) {
      const how = o.wicket === 'bowled' ? 'BOWLED' : o.wicket === 'run out' ? `RUN OUT · ${o.who === 'non' ? 'NON-STRIKER' : 'STRIKER'}${runs ? ` · ${runs} RUN${runs > 1 ? 'S' : ''} COMPLETED` : ''}` : `CAUGHT · ${o.by.toUpperCase()}`;
      this.hud.banner(o.wicket === 'run out' ? 'RUN OUT!' : 'OUT!', how, { out: true, ms: 2600 });
      W.showOnScreen('WICKET', o.wicket.toUpperCase(), '#b5002a');
      W.cheer(batterPOV ? 0.5 : 1, 3);
      if (batterPOV) this.audio.groan(); else this.audio.cheer(1, 3);
      const outActor = o.wicket === 'run out' && o.who === 'non' ? this.nonStriker : this.striker;
      outActor.play(C.DEJECTED, { fade: 0.3 });
      (outActor === this.striker ? this.strikerSwing : this.nonSwing).setMode('carry');
      this.bowler.locoLocked = true;
      this.bowler.play(C.BOWLER_CELEBRATE, { fade: 0.2 });
      this.umpire.play(C.UMPIRE_OUT, { fade: 0.2 });
      const hero = o.wicket === 'caught' && o.actor ? o.actor : this.bowler;
      this.cam.set('orbit', { subject: hero.pos.clone(), orbitStart: Math.PI * 0.8 });
    } else if (boundary) {
      const tail = extra === 'nb' ? ' · + NO BALL' : wasFreeHit ? ' · FREE HIT' : '';
      this.hud.banner(boundary === 6 ? 'SIX!' : 'FOUR!', (boundary === 6 ? `${Math.round(this.maxDist || 70)} M` : 'TO THE ROPE') + tail, { ms: 2600 });
      W.showOnScreen(boundary === 6 ? 'SIX' : 'FOUR', `${inn.bat.short} ${inn.runs}/${inn.wkts}`, boundary === 6 ? '#ff2e88' : '#1a6cff');
      W.cheer(1, 4);
      this.audio.cheer(boundary === 6 ? 1 : 0.8, 3.5);
      if (boundary === 6) this.fireworks.show(8);
      this.umpire.play(boundary === 6 ? C.UMPIRE_SIX : C.UMPIRE_FOUR, { fade: 0.2 });
      this.striker.play(C.BAT_CELEBRATE, { fade: 0.3 });
      this.strikerSwing.setMode('raise');
      this.cam.set('orbit', { subject: this.striker.pos.clone(), orbitStart: Math.PI * 0.35 });
    } else if (extra === 'wd') {
      this.hud.banner('WIDE', `+${1 + runs} RUN${runs ? 'S' : ''}`, { ms: 1800 });
      W.showOnScreen('WIDE', `${inn.bat.short} ${inn.runs}/${inn.wkts}`, '#ff7a18');
      this.umpire.play(C.UMPIRE_WIDE, { fade: 0.2 });
    } else if (extra === 'nb') {
      this.hud.banner('NO BALL', `+${1 + runs} RUN${runs ? 'S' : ''} · FREE HIT NEXT`, { ms: 2000 });
      W.showOnScreen('NO BALL', 'FREE HIT NEXT', '#ff7a18');
      this.umpire.play(C.UMPIRE_NOBALL, { fade: 0.2 });
    } else if (runs > 0) {
      this.hud.banner(`${runs} RUN${runs > 1 ? 'S' : ''}`, '', { ms: 1500 });
    } else if (o.dot) {
      this.hud.timing(o.dot, 'good');
    }
    if (rec.overComplete && !rec.inningsOver) {
      setTimeout(() => { this.hud.banner('END OF OVER', `${inn.bat.short} ${inn.runs}/${inn.wkts}`, { ms: 1800 }); this.match.startOver(); this.hud.scoreboard(this.match); }, 2600);
    }
    this.inningsOver = rec.inningsOver;
    this.highlight = !!(rec.wicket || boundary);
  }

  /** Wide: not touched by the bat and passed outside the wide guideline (off) or down the leg side. */
  isWide() {
    if (this.contactMade || !this.creaseCross) return false;
    const x = this.creaseCross.x;
    return x < -(WIDE_LINE + BALL_RADIUS) || x > LEG_WIDE;
  }

  /** RUN button / R key while batting: set off, or call for another run at the turn. */
  callRun() {
    if (this.userBowling || this.phase !== 'live' || this.outcome || this.ballMode === 'heldBy' && this.fielding.state === 'caught') return;
    const r = this.running.call();
    if (r === 'start') this.hud.timing('RUN!', 'good');
    else if (r === 'more') this.hud.timing(`COME ON, ${this.running.completed + 2}!`, 'good');
    this.audio.click();
    this.updateRunButton();
  }

  updateRunButton() {
    const show = !this.userBowling && !this.paused && this.phase === 'live' && !this.outcome && !this.running.finished;
    const label = !this.running.running ? 'RUN' : this.running.wantMore ? `${this.running.completed + 2} ✓` : `${['2ND', '3RD', '4TH', '5TH'][Math.min(3, this.running.completed)]} RUN?`;
    const st = show ? label : null;
    if (st === this.runBtnState) return;
    this.runBtnState = st;
    this.hud.runButton(show, label, this.running.wantMore);
  }

  callNoBall(reason) {
    if (this.noBall) return;
    this.noBall = reason;
    const why = { overstep: 'FRONT FOOT', beamer: 'ABOVE WAIST', bouncer: '3RD BOUNCER' }[reason] || '';
    this.hud.timing(`NO BALL · ${why}`, 'poor');
    this.umpire.play(C.UMPIRE_NOBALL, { fade: 0.15 });
    this.audio.click();
  }

  playReplay() {
    if (this.replay.frames.length < 30) return false;
    this.phase = 'replay';
    this.replayT = 0;
    this.replayLive = this.replay.snapshot();
    const off = this.replayRecordOffset;
    const start = Math.max(this.replay.startTime, this.releaseTime != null ? this.releaseTime - off - 0.5 : this.replay.startTime);
    this.replayStart = start;
    this.replayEnd = Math.min(this.replay.startTime + this.replay.duration, (this.outcome.at - this.replayRecordOffset) + 0.6);
    this.replayClock = start;
    this.replayContact = this.contactTime != null ? this.contactTime - this.replayRecordOffset : start + 0.8;
    this.cam.set('replaySide', { cut: true });
    this.hud.banner('REPLAY', 'TAP TO SKIP', { ms: 1200 });
    this.hud.show('next-btn', true);
    return true;
  }

  skipReplay() {
    if (this.phase !== 'replay') return;
    this.afterReplay();
  }

  afterReplay() {
    this.phase = 'post';
    this.hud.show('next-btn', false);
    this.proceed();
  }

  proceed() {
    if (this.inningsOver && this.mode === 'match') {
      const r = this.match.endInnings();
      this.phase = 'break';
      this.onInningsEnd?.(r, this.match.finished);
      return;
    }
    this.nextBall();
  }

  continueAfterBreak() {
    if (this.match.finished) { this.onQuit?.(); return; }
    this.userBowling = !this.match.userBatting;
    this.setTeamsFor(this.match);
    this.hud.scoreboard(this.match);
    this.nextBall(true);
  }

  // ------------------------------------------------------------------ main update
  update(dtReal) {
    if (this.paused) { this.engine.render(); return; }
    let dt = Math.min(dtReal, 1 / 20) * this.timeScale;
    if (this.slowmoTimer > 0) {
      this.slowmoTimer -= dtReal;
      if (this.slowmoTimer <= 0) this.timeScale = 1;
    }
    this.dtLast = dt;
    this.time += dt;
    this.stadium.update(dt);
    this.fireworks.update(dtReal);

    if (this.phase === 'replay') {
      this.updateReplay(dtReal);
    } else {
      this.updatePhase(dt);
      if (this.phase !== 'menu') this.updateRunButton();
      for (const a of this.allActors) a.update(dt);
      this.updateBallVisual();
      if (this.phase !== 'menu') this.replay.capture(dt);
    }
    this.cam.update(dtReal);
    this.trail.update(this.ballMesh.position, this.engine.camera, this.ballMode === 'free' && this.phase !== 'replay' && !this.ball.rolling);
    this.engine.render();
  }

  updateBallVisual() {
    const m = this.ballMesh;
    if (this.ballMode === 'held' || this.ballMode === 'heldBy') {
      const holder = this.ballHolder;
      holder.h.root.updateMatrixWorld(true);
      holder.h.ballHolder.getWorldPosition(m.position);
    } else {
      m.position.copy(this.ball.pos);
      // spin the ball visually
      m.rotation.x -= this.ball.vel.z * this.dtLast * 8;
      m.rotation.z += this.ball.vel.x * this.dtLast * 8;
    }
    this.ballShadow.position.set(m.position.x, 0.013, m.position.z);
    const s = Math.max(0.3, 1 - m.position.y / 25);
    this.ballShadow.scale.setScalar(s);
    this.ballShadow.material.opacity = s;
  }

  updatePhase(dt) {
    const P = this.phase;
    if (P === 'menu') {
      this.cam.mode === 'intro' && this.cam.modeTime > 6 && this.cam.set('menu');
      this.strikerSwing.mode !== 'stance' && this.strikerSwing.setMode('stance');
      return;
    }
    if (P === 'aim') {
      if (this.meterRunning) {
        this.meterT += dt;
        this.meterValue = 0.5 - 0.5 * Math.cos(this.meterT * Math.PI * 2 * 0.85);
        this.hud.meter(this.meterValue);
      }
      const pulse = 1 + Math.sin(this.time * 6) * 0.08;
      this.aimMarker.scale.setScalar(pulse);
      this.bowler.face(this.bowlLaneX, -10, dt);
      return;
    }
    if (P === 'prep') {
      this.prepTimer -= dt;
      if (this.prepTimer <= 0) this.phase = 'runup';
      return;
    }
    if (P === 'runup') {
      const spin = !!this.delivery.spin;
      if (!this.bowler.locoLocked) this.bowler.play(spin ? C.JOG : C.BOWL_RUNUP, { fade: 0.25, speed: spin ? 1.15 : 1 });
      this.bowler.speed = Math.min(this.runSpeed, this.bowler.speed + dt * 5);
      this.bowler.pos.z -= this.bowler.speed * dt;
      this.bowler.pos.x = this.bowlLaneX;
      this.fielding.walkIn(dt);
      if (this.bowler.pos.z <= this.deliverStartZ) {
        this.phase = 'delivery';
        this.bowler.play(this.deliveryClip, { fade: 0.12 });
        this.released = false;
        this.striker.play(C.BAT_READY, { fade: 0.15 });
        this.strikerSwing.setMode('ready');
        this.keeperRiseDone = false;
      }
      return;
    }
    if (P === 'delivery' || P === 'flight' || P === 'live') {
      // bowler momentum through the crease and follow-through, drifting off the pitch
      const clip = this.deliveryClip;
      const at = this.bowler.anim.time / clip.duration;
      if (this.bowler.anim.clip === clip) {
        const v = this.runSpeed * (1 - 0.6 * Math.min(1, at));
        this.bowler.pos.z -= v * dt;
        if (at > 0.62) this.bowler.pos.x += (this.bowlLaneX < 0 ? -1 : 1) * 1.1 * dt;
        if (!this.released && at >= clip.releaseAt) this.releaseBall();
        if (this.bowler.anim.done) { this.bowler.release(C.IDLE); this.bowler.speed = 2.5; }
      } else if (this.bowler.speed > 0.1 && P !== 'live') {
        this.bowler.speed = Math.max(0, this.bowler.speed - dt * 3);
        this.bowler.pos.z -= this.bowler.speed * dt;
        this.bowler.gait();
      }
    }
    if (P === 'flight') this.updateFlight(dt);
    if (P === 'live') this.updateLive(dt);
    if (P === 'dead') this.updateDead(dt);

    // batter footwork shift during a shot
    if (this.batterShift) {
      const s = this.batterShift;
      s.t += dt;
      const u = THREE.MathUtils.smoothstep(s.t / s.dur, 0, 1);
      if (!this.running.running) this.striker.pos.x = s.from + (s.to - s.from) * u;
    }
    // non-striker backs up
    if (P === 'delivery' || P === 'flight') {
      if (!this.running.running) this.nonStriker.moveTo(new THREE.Vector3(NON_STRIKER_HOME.x, 0, NON_STRIKER_HOME.z - 1.6), 1.6, dt, 0.1, 3);
    }
    if (this.running.running && this.phase !== 'dead') {
      const auto = this.userBowling || this.settings.running !== 'manual';
      this.running.update(dt, () => auto && this.fielding.estimateReturn() > RUN_SAFE_MORE, false);
    }
  }

  releaseBall() {
    this.released = true;
    this.releaseTime = this.time;
    const from = new THREE.Vector3();
    this.bowler.h.root.updateMatrixWorld(true);
    this.bowler.h.ballHolder.getWorldPosition(from);
    from.y = Math.max(from.y, 1.9);
    const d = this.delivery;
    const speed = d.kph / 3.6;
    const b = solveDelivery(from, d.target, speed, d.swing);
    b.turn = d.turn * rand(0.75, 1.15);
    b.seam = (Math.random() - 0.5) * 2 * d.seam;
    this.ball = b;
    this.ballMode = 'free';
    this.phase = 'flight';
    this.hud.speed(d.kph, d.name);
    if (d.overstep) this.callNoBall('overstep');
    if (this.userBowling) this.planAIShot();
    this.cam.set('delivery');
  }

  updateFlight(dt) {
    const events = [];
    const prevZ = this.ball.pos.z;
    this.prevBallPos = (this.prevBallPos || new THREE.Vector3()).copy(this.ball.pos);
    this.ball.step(dt, events);
    // the ball reaches the striker's popping crease: judge line (wides), beamers and bouncers
    if (!this.creaseCross && !this.ball.hit && prevZ > -POPPING && this.ball.pos.z <= -POPPING) {
      const c = { x: this.ball.pos.x, y: this.ball.pos.y, bounced: this.ball.bounces > 0 };
      this.creaseCross = c;
      if (!c.bounced && c.y > WAIST_HEIGHT) this.callNoBall('beamer');
      else if (c.bounced && c.y > SHOULDER_HEIGHT) {
        const inn = this.match.inn;
        inn.bouncers = (inn.bouncers || 0) + 1;
        if (inn.bouncers > MAX_BOUNCERS) this.callNoBall('bouncer');
      }
    }
    for (const e of events) {
      if (e.type === 'bounce') {
        this.audio.bounce();
        if (e.first) {
          this.firstBounce = e.pos.clone();
          this.bounceMarker.position.set(e.pos.x, 0.03, e.pos.z);
          this.bounceMarker.visible = true;
          this.bounceMarker.userData.t = 0;
        }
      }
    }
    // AI batter swipe
    if (this.aiPlan && !this.aiPlan.leave && !this.shot && this.time >= this.aiPlan.swipeAt) {
      this.playShot(this.aiPlan.dir, { loft: this.aiPlan.loft, defend: this.aiPlan.defend, timingNoise: 0 });
      if (this.shot && this.shot.crossing) this.shot.e = this.aiPlan.err; // AI intent (frame-rate independent)
    }
    const p = this.ball.pos;
    if (this.shot && !this.shot.resolved && p.z <= this.shot.zc) {
      this.resolveContact();
      if (this.phase === 'live') return;
    }
    // stumps (swept along this frame's path so fast balls can't tunnel through)
    const W = this.stadium.wickets.striker;
    if (W.sweptHit(this.prevBallPos, p)) {
      W.break(this.ball.vel);
      this.audio.stumps();
      this.ball.vel.multiplyScalar(0.35);
      this.endBall({ wicket: 'bowled' });
      return;
    }
    // keeper
    const k = this.keeper;
    if (!this.keeperRiseDone && p.z < -4) {
      this.keeperRiseDone = true;
      k.play(C.KEEPER_RISE, { fade: 0.12 });
    }
    if (p.z <= k.pos.z + 0.4) {
      this.ballMode = 'heldBy';
      this.ballHolder = k;
      this.audio.gloves();
      const missed = this.shot?.missed;
      const left = !this.shot;
      this.endBall({ dot: left ? 'LEFT ALONE' : missed ? 'BEATEN!' : 'DOT BALL' });
      return;
    }
    if (this.ball.stopped || this.ball.flightTime > 4) this.endBall({ dot: 'DOT BALL' });
  }

  updateLive(dt) {
    this.liveTimer += dt;
    if (this.ballMode === 'free') {
      const events = [];
      this.prevLivePos = (this.prevLivePos || new THREE.Vector3()).copy(this.ball.pos);
      this.ball.step(dt, events);
      for (const e of events) if (e.type === 'bounce' && e.first) this.audio.bounce();
      const p = this.ball.pos;
      const r = Math.hypot(p.x, p.z);
      this.maxDist = Math.max(this.maxDist || 0, Math.hypot(p.x - STRIKER_HOME.x, p.z - STRIKER_HOME.z));
      // follow camera
      if (this.cam.mode !== 'follow' && this.liveTimer > 0.05) {
        const v = this.ball.vel;
        const fd = new THREE.Vector3(v.x, 0, v.z);
        this.cam.set('follow', { ball: this.ballMesh.position, followDir: fd.lengthSq() > 1 ? fd.normalize() : null });
      }
      // boundary
      if (!this.ball.thrown && r >= BOUNDARY_RADIUS && !this.outcome) {
        const six = this.ball.bounces === 0;
        this.endBall({ boundary: six ? 6 : 4 });
      }
      // ball reaches the advertising boards
      if (r > 68.6 && p.y < 1.0) {
        const n = new THREE.Vector3(p.x, 0, p.z).normalize();
        const vn = this.ball.vel.dot(n);
        if (vn > 0) this.ball.vel.addScaledVector(n, -vn * 1.3).multiplyScalar(0.3);
      }
      if (r > 75) { this.ball.vel.set(0, 0, 0); this.ball.stopped = true; }
      // stumps can still be hit by a deflection (played on)
      const W = this.stadium.wickets.striker;
      if (this.ball.edged && !this.ball.thrown && W.sweptHit(this.prevLivePos, p) && this.liveTimer < 0.6) {
        W.break(this.ball.vel);
        this.audio.stumps();
        this.endBall({ wicket: 'bowled' });
        return;
      }
      // throw arriving
      if (this.ball.thrown && this.throwTarget) {
        const d = Math.hypot(p.x - this.throwTarget.x, p.z - this.throwTarget.z);
        if ((d < 1.6 && p.y < 2.6) || this.fielding.throwElapsed > 3.5) {
          this.audio.gloves();
          const catcher = this.throwTarget.z < 0 ? this.keeper : this.bowler;
          this.ballMode = 'heldBy';
          this.ballHolder = catcher;
          const who = d < 1.6 ? this.running.runOutAt(this.throwTarget.z) : null;
          if (who) {
            const W = this.throwTarget.z < 0 ? this.stadium.wickets.striker : this.stadium.wickets.bowler;
            W.break(this.ball.vel.clone().setLength(6));
            this.audio.stumps();
            const runs = this.running.completed;
            this.running.stop();
            this.endBall({ wicket: 'run out', who, runsBefore: runs, actor: catcher });
          } else this.endBall({});
        }
      }
    }
    if (!this.outcome || this.outcome.boundary) {
      this.fielding.update(dt, this.ballMesh.position, this.ball, this);
    }
    // running decision
    const autoRun = this.userBowling || this.settings.running !== 'manual';
    if (autoRun && !this.running.running && !this.running.finished && this.time >= this.runDecisionAt && !this.outcome) {
      const eta = this.fielding.estimateReturn();
      if (eta > (this.shot?.defend ? RUN_SAFE_DEFEND : RUN_SAFE_FIRST)) this.running.start();
      else this.runDecisionAt = this.time + 0.15;
    }
    // keeper and bowler get over the stumps to take the return
    if (!this.outcome) {
      if (this.fielding.chaser !== this.fielding.keeper) {
        this.keeper.locoLocked = false;
        this.keeper.moveTo({ x: 0.15, z: -10.75 }, 5, dt, 0.2);
        this.keeper.face(this.ballMesh.position.x, this.ballMesh.position.z, dt, 6);
      }
      if (this.fielding.chaser !== this.fielding.bowlerF && !this.bowler.locoLocked) {
        this.bowler.moveTo({ x: -0.3, z: 10.7 }, 6, dt, 0.2);
        if (this.bowler.speed < 0.5) this.bowler.face(this.ballMesh.position.x, this.ballMesh.position.z, dt, 6);
      }
    }
    this.updateRunButton();
    if (this.liveTimer > 14) this.endBall({});
  }

  updateDead(dt) {
    this.deadTimer += dt;
    // let batters finish the run in progress
    if (this.running.running) {
      this.running.update(dt, () => false, true);
    }
    if (this.outcome.boundary || !this.outcome.wicket) {
      if (this.ballMode === 'free') {
        this.ball.step(dt, []);
      }
      if (this.outcome.boundary) this.fielding.update(dt, this.ballMesh.position, this.ball, this);
    }
    if (!this.outcome.final && (!this.running.running || this.deadTimer > 3)) {
      this.outcome.final = true;
      this.finalizeOutcome();
      this.bounceMarker.visible = false;
    }
    if (this.outcome.final) {
      this.outcome.wait = (this.outcome.wait || 0) + dt;
      const hold = this.highlight ? 2.4 : 1.4;
      if (this.outcome.wait > hold && !this.outcome.done) {
        this.outcome.done = true;
        this.replay.stop();
        if (this.highlight && this.settings.replays === 'auto' && this.playReplay()) return;
        this.proceed();
      }
    }
  }

  updateReplay(dtReal) {
    const near = Math.abs(this.replayClock - this.replayContact) < 0.45;
    const speed = near ? 0.28 : 0.75;
    this.replayClock += dtReal * speed;
    this.replay.seek(this.replayClock);
    // shot list: side-on through contact, then track the ball
    if (this.cam.mode === 'replaySide' && this.replayClock > this.replayContact + 0.45) {
      this.cam.set(this.outcome?.wicket === 'bowled' ? 'replayBehind' : 'replayTrack', { ball: this.ballMesh.position });
    }
    if (this.replayClock >= this.replayEnd) this.afterReplay();
  }
}
