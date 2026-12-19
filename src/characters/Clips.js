// Hand-authored animation library (degrees). Local frame: +Z chest forward, +X character's left.
// Signs: hip/shoulder X− swings limb forward, knee X+ flexes, elbow X− flexes, spine X+ bends forward,
// Y+ yaws left, left hip/shoulder Z+ abducts outward (right side uses Z−).

const NEUTRAL = {
  shoulderL: [4, 0, 7], shoulderR: [4, 0, -7], elbowL: [-12, 0, 0], elbowR: [-12, 0, 0],
  pelvisPos: [0, 0.98, 0],
};

const P = (o, base = NEUTRAL) => ({ ...base, ...o });

/** Mirror a pose left↔right (used for run cycles). */
export function mirror(p) {
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    let nk = k;
    if (k.endsWith('L')) nk = k.slice(0, -1) + 'R';
    else if (k.endsWith('R')) nk = k.slice(0, -1) + 'L';
    out[nk] = k === 'pelvisPos' ? [-v[0], v[1], v[2]] : [v[0], -v[1], -v[2]];
  }
  return out;
}

// ------------------------------------------------------------------ locomotion
const RUN_A = P({
  pelvis: [6, 8, 0], spine: [10, -6, 0], chest: [4, -8, 0], neck: [-6, 6, 0], head: [-8, 6, 0],
  hipL: [-50, 0, 2], kneeL: [22, 0, 0], ankleL: [-6, 0, 0],
  hipR: [22, 0, -2], kneeR: [75, 0, 0], ankleR: [28, 0, 0],
  shoulderL: [38, 0, 10], elbowL: [-70, 0, 0], shoulderR: [-48, 0, -10], elbowR: [-95, 0, 0],
  pelvisPos: [0, 0.94, 0],
});
const RUN_B = P({
  pelvis: [6, 0, 0], spine: [10, 0, 0], chest: [4, 0, 0], neck: [-6, 0, 0], head: [-8, 0, 0],
  hipL: [-8, 0, 2], kneeL: [28, 0, 0], ankleL: [-10, 0, 0],
  hipR: [-42, 0, -2], kneeR: [105, 0, 0], ankleR: [20, 0, 0],
  shoulderL: [6, 0, 10], elbowL: [-80, 0, 0], shoulderR: [-8, 0, -10], elbowR: [-85, 0, 0],
  pelvisPos: [0, 1.0, 0],
});
export const RUN = {
  duration: 0.64, loop: true,
  keys: [{ t: 0, p: RUN_A }, { t: 0.16, p: RUN_B }, { t: 0.32, p: mirror(RUN_A) }, { t: 0.48, p: mirror(RUN_B) }],
};

const JOG_A = P({
  ...RUN_A, hipL: [-32, 0, 2], kneeL: [18, 0, 0], hipR: [14, 0, -2], kneeR: [50, 0, 0],
  shoulderL: [22, 0, 10], shoulderR: [-28, 0, -10], spine: [6, -4, 0], pelvisPos: [0, 0.95, 0],
});
const JOG_B = P({ ...RUN_B, hipR: [-28, 0, -2], kneeR: [70, 0, 0], shoulderL: [4, 0, 10], shoulderR: [-6, 0, -10], spine: [6, 0, 0], pelvisPos: [0, 0.985, 0] });
export const JOG = {
  duration: 0.8, loop: true,
  keys: [{ t: 0, p: JOG_A }, { t: 0.2, p: JOG_B }, { t: 0.4, p: mirror(JOG_A) }, { t: 0.6, p: mirror(JOG_B) }],
};

export const IDLE = {
  duration: 3.2, loop: true,
  keys: [
    { t: 0, p: P({ spine: [2, 0, 0], chest: [1, 0, 0], hipL: [0, 0, 3], hipR: [0, 0, -3], head: [2, 0, 0] }) },
    { t: 1.6, p: P({ spine: [3.5, 2, 0], chest: [2, 0, 0], hipL: [0, 0, 3], hipR: [0, 0, -3], head: [0, -4, 0], shoulderL: [2, 0, 8], shoulderR: [2, 0, -8] }) },
  ],
};

export const FIELD_READY = {
  duration: 1.6, loop: true,
  keys: [
    { t: 0, p: P({ spine: [28, 0, 0], neck: [-14, 0, 0], head: [-14, 0, 0], hipL: [-30, 0, 10], hipR: [-30, 0, -10], kneeL: [45, 0, 0], kneeR: [45, 0, 0], ankleL: [-15, 0, 0], ankleR: [-15, 0, 0], shoulderL: [-28, 0, 14], shoulderR: [-28, 0, -14], elbowL: [-38, 0, 0], elbowR: [-38, 0, 0], pelvisPos: [0, 0.86, -0.06] }) },
    { t: 0.8, p: P({ spine: [30, 0, 0], neck: [-15, 0, 0], head: [-15, 0, 0], hipL: [-32, 0, 10], hipR: [-32, 0, -10], kneeL: [50, 0, 0], kneeR: [50, 0, 0], ankleL: [-18, 0, 0], ankleR: [-18, 0, 0], shoulderL: [-30, 0, 14], shoulderR: [-30, 0, -14], elbowL: [-40, 0, 0], elbowR: [-40, 0, 0], pelvisPos: [0, 0.85, -0.06] }) },
  ],
};

export const PICKUP = {
  duration: 0.55, loop: false,
  keys: [
    { t: 0, p: P({ spine: [20, 0, 0] }) },
    { t: 0.22, p: P({ spine: [62, 0, 0], neck: [-25, 0, 0], head: [-15, 0, 0], hipL: [-55, 0, 10], kneeL: [70, 0, 0], ankleL: [-15, 0, 0], hipR: [-5, 0, -8], kneeR: [55, 0, 0], ankleR: [30, 0, 0], shoulderR: [-70, 0, -10], elbowR: [-10, 0, 0], shoulderL: [-30, 0, 12], pelvisPos: [0, 0.72, -0.05] }) },
    { t: 0.55, p: P({ spine: [20, -20, 0], chest: [0, -15, 0], shoulderR: [30, 0, -30], elbowR: [-60, 0, 0], pelvisPos: [0, 0.93, 0] }) },
  ],
};

export const THROW = {
  duration: 0.62, loop: false, releaseAt: 0.34,
  keys: [
    { t: 0, p: P({ spine: [10, -40, 0], chest: [0, -30, 0], shoulderR: [40, 0, -60], elbowR: [-80, 0, 0], shoulderL: [-70, 0, 30], hipL: [-25, 0, 6], kneeL: [15, 0, 0], hipR: [10, 0, -6], kneeR: [20, 0, 0] }) },
    { t: 0.2, p: P({ spine: [0, -50, 0], chest: [-8, -40, 0], shoulderR: [130, 0, -70], elbowR: [-90, 0, 0], shoulderL: [-90, 0, 20], hipL: [-35, 0, 6], kneeL: [10, 0, 0], hipR: [15, 0, -6], kneeR: [25, 0, 0] }) },
    { t: 0.34, p: P({ spine: [20, 15, 0], chest: [10, 25, 0], shoulderR: [235, 0, -20], elbowR: [-20, 0, 0], shoulderL: [20, 0, 20], hipL: [-30, 0, 6], kneeL: [20, 0, 0], hipR: [20, 0, -6], kneeR: [30, 0, 0] }) },
    { t: 0.62, p: P({ spine: [30, 25, 0], chest: [10, 20, 0], shoulderR: [300, 0, 10], elbowR: [-30, 0, 0], shoulderL: [30, 0, 15], hipL: [-25, 0, 6], kneeL: [25, 0, 0], hipR: [-10, 0, -6], kneeR: [50, 0, 0] }) },
  ],
};

export const CATCH_READY = {
  duration: 1, loop: true,
  keys: [{ t: 0, p: P({ spine: [12, 0, 0], head: [-25, 0, 0], neck: [-10, 0, 0], shoulderL: [-75, 0, 10], shoulderR: [-75, 0, -10], elbowL: [-50, 0, 0], elbowR: [-50, 0, 0], hipL: [-15, 0, 6], hipR: [-15, 0, -6], kneeL: [22, 0, 0], kneeR: [22, 0, 0], ankleL: [-7, 0, 0], ankleR: [-7, 0, 0], pelvisPos: [0, 0.94, 0] }) }],
};

// ------------------------------------------------------------------ batting (right-handed)
// Batter local frame: +X points down the pitch at the bowler, +Z (chest) faces the off side.
export const BAT_STANCE_POSE = P({
  pelvis: [0, 12, 0], spine: [16, 6, 0], chest: [8, 4, 0], neck: [-6, 32, 0], head: [-16, 38, 6],
  hipL: [-16, 0, 13], kneeL: [28, 0, 0], ankleL: [-12, 0, -6],
  hipR: [-16, 0, -9], kneeR: [28, 0, 0], ankleR: [-12, 0, 6],
  pelvisPos: [0.0, 0.9, -0.02],
}, {});
export const BAT_STANCE = {
  duration: 2.4, loop: true,
  keys: [
    { t: 0, p: BAT_STANCE_POSE },
    { t: 1.2, p: P({ ...BAT_STANCE_POSE, spine: [17, 6, 0], kneeL: [30, 0, 0], kneeR: [30, 0, 0], pelvisPos: [0, 0.895, -0.02] }, {}) },
  ],
};

export const BAT_READY_POSE = P({
  ...BAT_STANCE_POSE, pelvis: [0, 10, 0], spine: [18, 4, 0], chest: [6, 0, 0],
  hipL: [-18, 0, 12], kneeL: [32, 0, 0], hipR: [-18, 0, -12], kneeR: [32, 0, 0],
  head: [-18, 40, 4], pelvisPos: [-0.04, 0.88, 0.0],
}, {});
export const BAT_READY = { duration: 0.3, loop: false, keys: [{ t: 0, p: BAT_STANCE_POSE }, { t: 0.3, p: BAT_READY_POSE }] };

// Front-foot stroke (drive / defence / loft). Contact at 0.14s.
export function frontFootClip(strideScale = 1, loft = false) {
  const s = strideScale;
  return {
    duration: 0.9, loop: false, contact: 0.14,
    keys: [
      { t: 0, p: BAT_READY_POSE },
      { t: 0.14, p: P({ pelvis: [6, 4, -6], spine: [24, -2, -14 * s], chest: [8, 4, -6], neck: [-4, 28, 0], head: [-22, 30, 4],
        hipL: [-12 - 10 * s, 0, 14 + 22 * s], kneeL: [26 + 22 * s, 0, 0], ankleL: [-16, 0, -10],
        hipR: [-6, 0, -12 - 10 * s], kneeR: [22, 0, 0], ankleR: [6, 0, 10], pelvisPos: [0.08 + 0.18 * s, 0.86 - 0.05 * s, 0.02] }, {}) },
      { t: 0.42, p: P({ pelvis: [4, 16, -4], spine: [loft ? 2 : 14, 14, -10 * s], chest: [loft ? -10 : 2, 22, -2], neck: [-2, 18, 0], head: [-10, 22, 0],
        hipL: [-12 - 10 * s, 0, 14 + 22 * s], kneeL: [24 + 18 * s, 0, 0], ankleL: [-14, 0, -10],
        hipR: [-2, 0, -12 - 10 * s], kneeR: [34, 0, 0], ankleR: [30, 0, 10], pelvisPos: [0.1 + 0.2 * s, 0.87 - 0.04 * s, 0.03] }, {}) },
      { t: 0.9, p: P({ pelvis: [4, 18, -4], spine: [loft ? 4 : 12, 16, -8 * s], chest: [loft ? -6 : 2, 22, 0], neck: [-2, 16, 0], head: [-8, 20, 0],
        hipL: [-12 - 10 * s, 0, 14 + 22 * s], kneeL: [22 + 16 * s, 0, 0], ankleL: [-12, 0, -10],
        hipR: [0, 0, -12 - 10 * s], kneeR: [36, 0, 0], ankleR: [34, 0, 10], pelvisPos: [0.1 + 0.2 * s, 0.875 - 0.04 * s, 0.03] }, {}) },
    ],
  };
}

// Back-foot stroke (pull / cut / punch / glance)
export function backFootClip() {
  return {
    duration: 0.9, loop: false, contact: 0.14,
    keys: [
      { t: 0, p: BAT_READY_POSE },
      { t: 0.14, p: P({ pelvis: [2, 24, 0], spine: [10, 14, 6], chest: [0, 14, 0], neck: [-6, 18, 0], head: [-12, 24, 0],
        hipL: [-6, 0, 18], kneeL: [16, 0, 0], ankleL: [-6, 0, -8],
        hipR: [-10, 0, -6], kneeR: [24, 0, 0], ankleR: [-10, 0, 4], pelvisPos: [-0.14, 0.92, 0.06] }, {}) },
      { t: 0.45, p: P({ pelvis: [2, 44, 0], spine: [8, 26, 4], chest: [0, 26, 0], neck: [-4, 8, 0], head: [-8, 10, 0],
        hipL: [-4, 0, 20], kneeL: [14, 0, 0], ankleL: [10, 0, -8],
        hipR: [-10, 0, -6], kneeR: [24, 0, 0], ankleR: [-10, 0, 4], pelvisPos: [-0.14, 0.93, 0.06] }, {}) },
      { t: 0.9, p: P({ pelvis: [2, 48, 0], spine: [8, 28, 4], chest: [0, 26, 0], neck: [-4, 6, 0], head: [-8, 8, 0],
        hipL: [-4, 0, 20], kneeL: [14, 0, 0], ankleL: [12, 0, -8],
        hipR: [-10, 0, -6], kneeR: [24, 0, 0], ankleR: [-10, 0, 4], pelvisPos: [-0.14, 0.935, 0.06] }, {}) },
    ],
  };
}

export const BAT_CELEBRATE = {
  duration: 1.6, loop: true,
  keys: [
    { t: 0, p: P({ spine: [-4, 0, 0], neck: [-14, 0, 0], head: [-10, 0, 0], shoulderR: [-170, 0, -15], elbowR: [-10, 0, 0], shoulderL: [-150, 0, 30], elbowL: [-30, 0, 0], hipL: [-10, 0, 6], hipR: [5, 0, -6], kneeL: [10, 0, 0], kneeR: [10, 0, 0] }) },
    { t: 0.8, p: P({ spine: [-8, 0, 0], neck: [-18, 0, 0], head: [-12, 0, 0], shoulderR: [-178, 0, -10], elbowR: [-5, 0, 0], shoulderL: [-160, 0, 40], elbowL: [-20, 0, 0], hipL: [-10, 0, 6], hipR: [5, 0, -6], kneeL: [12, 0, 0], kneeR: [12, 0, 0], pelvisPos: [0, 0.99, 0] }) },
  ],
};

export const DEJECTED = {
  duration: 2, loop: true,
  keys: [
    { t: 0, p: P({ spine: [14, 0, 0], neck: [20, 0, 0], head: [22, 0, 0], shoulderL: [0, 0, 6], shoulderR: [-10, 0, -6], elbowR: [-30, 0, 0] }) },
    { t: 1, p: P({ spine: [16, 0, 0], neck: [22, 0, 0], head: [24, -6, 0], shoulderL: [0, 0, 6], shoulderR: [-10, 0, -6], elbowR: [-30, 0, 0] }) },
  ],
};

// ------------------------------------------------------------------ bowling (right-arm)
const RUNUP_BALL = { shoulderR: [-38, 0, -6], elbowR: [-110, 0, 0] };
export const BOWL_RUNUP = {
  duration: 0.66, loop: true,
  keys: RUN.keys.map((k) => ({ t: k.t * (0.66 / 0.64), p: { ...k.p, ...RUNUP_BALL, shoulderR: [k.p.shoulderR[0] * 0.25 - 38, 0, -6] } })),
};

/** Pace/spin delivery stride. `releaseAt` is the fraction of duration when the ball leaves the hand. */
export function deliveryClip(spin = false) {
  const leap = spin ? 0.4 : 1;
  const D = spin ? 1.25 : 1.15;
  const T = (x) => x * D;
  return {
    duration: D, loop: false, releaseAt: 0.62,
    keys: [
      { t: 0, p: P({ ...RUN_A, ...RUNUP_BALL }) },
      // bound / gather – side on, front arm up
      { t: T(0.24), p: P({ pelvis: [0, -60, 0], spine: [-4, -25, 0], chest: [-6, -10, 0], neck: [0, 55, 0], head: [-6, 25, 0],
        hipL: [-55, 0, 6], kneeL: [85, 0, 0], ankleL: [20, 0, 0], hipR: [-30 * leap, 0, -4], kneeR: [60 * leap, 0, 0], ankleR: [30, 0, 0],
        shoulderL: [-165, 0, 15], elbowL: [-10, 0, 0], shoulderR: [-30, 0, -8], elbowR: [-100, 0, 0], pelvisPos: [0, 1.0 + 0.18 * leap, 0] }) },
      // back foot lands
      { t: T(0.44), p: P({ pelvis: [0, -75, 0], spine: [-12, -20, 0], chest: [-10, -10, 0], neck: [0, 65, 0], head: [0, 25, 0],
        hipL: [-62, 0, 6], kneeL: [55, 0, 0], ankleL: [10, 0, 0], hipR: [-8, 0, -4], kneeR: [30, 0, 0], ankleR: [-10, 0, 0],
        shoulderL: [-175, 0, 10], elbowL: [-5, 0, 0], shoulderR: [70, 0, -10], elbowR: [-30, 0, 0], pelvisPos: [0, 0.94, 0] }) },
      // front foot braced
      { t: T(0.56), p: P({ pelvis: [0, -55, 0], spine: [-10, -18, 0], chest: [-8, -12, 0], neck: [0, 55, 0], head: [0, 20, 0],
        hipL: [-35, 0, 4], kneeL: [10, 0, 0], ankleL: [-15, 0, 0], hipR: [30, 0, -4], kneeR: [35, 0, 0], ankleR: [25, 0, 0],
        shoulderL: [-110, 0, 25], elbowL: [-20, 0, 0], shoulderR: [150, 0, -8], elbowR: [-6, 0, 0], pelvisPos: [0, 0.92, 0] }) },
      // release – arm vertical, chest whips through
      { t: T(0.62), p: P({ pelvis: [0, -20, 0], spine: [18, -6, 0], chest: [10, 0, 0], neck: [0, 18, 0], head: [-6, 6, 0],
        hipL: [-38, 0, 4], kneeL: [8, 0, 0], ankleL: [-15, 0, 0], hipR: [32, 0, -4], kneeR: [40, 0, 0], ankleR: [35, 0, 0],
        shoulderL: [-30, 0, 25], elbowL: [-50, 0, 0], shoulderR: [196, 0, -4], elbowR: [0, 0, 0], pelvisPos: [0, 0.91, 0] }) },
      // follow-through
      { t: T(0.78), p: P({ pelvis: [10, 20, 0], spine: [45, 15, 0], chest: [10, 15, 0], neck: [-25, 0, 0], head: [-15, 0, 0],
        hipL: [-45, 0, 4], kneeL: [30, 0, 0], ankleL: [-10, 0, 0], hipR: [-20, 0, -4], kneeR: [75, 0, 0], ankleR: [30, 0, 0],
        shoulderL: [40, 0, 30], elbowL: [-40, 0, 0], shoulderR: [300, 0, 30], elbowR: [-20, 0, 0], pelvisPos: [0, 0.86, 0] }) },
      { t: D, p: P({ ...mirror(JOG_A), spine: [18, 5, 0], shoulderR: [360 + -20, 0, -10], elbowR: [-60, 0, 0] }) },
    ],
  };
}

export const BOWLER_CELEBRATE = {
  duration: 0.9, loop: true,
  keys: [
    { t: 0, p: P({ spine: [-6, 0, 0], neck: [-20, 0, 0], shoulderL: [-160, 0, 30], shoulderR: [-160, 0, -30], elbowL: [-10, 0, 0], elbowR: [-10, 0, 0], hipL: [-20, 0, 8], kneeL: [30, 0, 0], hipR: [10, 0, -8], kneeR: [20, 0, 0], pelvisPos: [0, 0.98, 0] }) },
    { t: 0.45, p: P({ spine: [-10, 0, 0], neck: [-26, 0, 0], shoulderL: [-175, 0, 20], shoulderR: [-175, 0, -20], elbowL: [-4, 0, 0], elbowR: [-4, 0, 0], hipL: [-30, 0, 8], kneeL: [55, 0, 0], hipR: [-30, 0, -8], kneeR: [55, 0, 0], ankleL: [30, 0, 0], ankleR: [30, 0, 0], pelvisPos: [0, 1.18, 0] }) },
  ],
};

// ------------------------------------------------------------------ keeper & umpire
export const KEEPER_CROUCH = {
  duration: 2, loop: true,
  keys: [
    { t: 0, p: P({ spine: [36, 0, 0], neck: [-22, 0, 0], head: [-18, 0, 0], hipL: [-96, 0, 22], hipR: [-96, 0, -22], kneeL: [128, 0, 0], kneeR: [128, 0, 0], ankleL: [-30, 0, 0], ankleR: [-30, 0, 0], shoulderL: [-55, 0, 8], shoulderR: [-55, 0, -8], elbowL: [-35, 0, 0], elbowR: [-35, 0, 0], pelvisPos: [0, 0.42, -0.08] }) },
    { t: 1, p: P({ spine: [38, 0, 0], neck: [-24, 0, 0], head: [-18, 0, 0], hipL: [-98, 0, 22], hipR: [-98, 0, -22], kneeL: [132, 0, 0], kneeR: [132, 0, 0], ankleL: [-32, 0, 0], ankleR: [-32, 0, 0], shoulderL: [-55, 0, 8], shoulderR: [-55, 0, -8], elbowL: [-35, 0, 0], elbowR: [-35, 0, 0], pelvisPos: [0, 0.41, -0.08] }) },
  ],
};
export const KEEPER_RISE = {
  duration: 0.4, loop: false,
  keys: [
    { t: 0, p: KEEPER_CROUCH.keys[0].p },
    { t: 0.4, p: P({ spine: [28, 0, 0], neck: [-16, 0, 0], head: [-14, 0, 0], hipL: [-50, 0, 18], hipR: [-50, 0, -18], kneeL: [75, 0, 0], kneeR: [75, 0, 0], ankleL: [-25, 0, 0], ankleR: [-25, 0, 0], shoulderL: [-70, 0, 8], shoulderR: [-70, 0, -8], elbowL: [-30, 0, 0], elbowR: [-30, 0, 0], pelvisPos: [0, 0.72, -0.05] }) },
  ],
};

export const UMPIRE_STAND = {
  duration: 3, loop: true,
  keys: [
    { t: 0, p: P({ spine: [6, 0, 0], shoulderL: [-22, 0, -6], shoulderR: [-22, 0, 6], elbowL: [-75, 0, 0], elbowR: [-75, 0, 0], hipL: [0, 0, 4], hipR: [0, 0, -4] }) },
    { t: 1.5, p: P({ spine: [7, 0, 0], shoulderL: [-22, 0, -6], shoulderR: [-22, 0, 6], elbowL: [-76, 0, 0], elbowR: [-76, 0, 0], hipL: [0, 0, 4], hipR: [0, 0, -4], head: [0, 5, 0] }) },
  ],
};
export const UMPIRE_SIX = {
  duration: 1.2, loop: true,
  keys: [
    { t: 0, p: P({ shoulderL: [-178, 0, 10], shoulderR: [-178, 0, -10], elbowL: [0, 0, 0], elbowR: [0, 0, 0] }) },
    { t: 0.6, p: P({ shoulderL: [-176, 0, 12], shoulderR: [-176, 0, -12], elbowL: [-2, 0, 0], elbowR: [-2, 0, 0], spine: [-2, 0, 0] }) },
  ],
};
export const UMPIRE_FOUR = {
  duration: 0.8, loop: true,
  keys: [
    { t: 0, p: P({ shoulderR: [-60, 0, -75], elbowR: [-5, 0, 0], spine: [0, 10, 0] }) },
    { t: 0.4, p: P({ shoulderR: [30, 0, -80], elbowR: [-5, 0, 0], spine: [0, 10, 0] }) },
  ],
};
export const UMPIRE_OUT = {
  duration: 2, loop: true,
  keys: [
    { t: 0, p: P({ shoulderR: [-155, 0, -5], elbowR: [-15, 0, 0], neck: [-6, 0, 0] }) },
    { t: 1, p: P({ shoulderR: [-158, 0, -5], elbowR: [-12, 0, 0], neck: [-6, 0, 0] }) },
  ],
};

export const WALK = {
  duration: 1.1, loop: true,
  keys: [
    { t: 0, p: P({ hipL: [-22, 0, 3], kneeL: [5, 0, 0], hipR: [14, 0, -3], kneeR: [18, 0, 0], ankleR: [10, 0, 0], shoulderL: [14, 0, 8], shoulderR: [-14, 0, -8], spine: [3, 0, 0], pelvisPos: [0, 0.96, 0] }) },
    { t: 0.275, p: P({ hipL: [-4, 0, 3], kneeL: [10, 0, 0], hipR: [-18, 0, -3], kneeR: [45, 0, 0], spine: [3, 0, 0], pelvisPos: [0, 0.985, 0] }) },
    { t: 0.55, p: P({ hipR: [-22, 0, -3], kneeR: [5, 0, 0], hipL: [14, 0, 3], kneeL: [18, 0, 0], ankleL: [10, 0, 0], shoulderR: [14, 0, -8], shoulderL: [-14, 0, 8], spine: [3, 0, 0], pelvisPos: [0, 0.96, 0] }) },
    { t: 0.825, p: P({ hipR: [-4, 0, -3], kneeR: [10, 0, 0], hipL: [-18, 0, 3], kneeL: [45, 0, 0], spine: [3, 0, 0], pelvisPos: [0, 0.985, 0] }) },
  ],
};

export const UMPIRE_WIDE = {
  duration: 2, loop: true,
  keys: [
    { t: 0, p: P({ shoulderL: [0, 0, 88], shoulderR: [0, 0, -88], elbowL: [0, 0, 0], elbowR: [0, 0, 0] }) },
    { t: 1, p: P({ shoulderL: [0, 0, 90], shoulderR: [0, 0, -90], elbowL: [-2, 0, 0], elbowR: [-2, 0, 0], spine: [2, 0, 0] }) },
  ],
};
export const UMPIRE_NOBALL = {
  duration: 2, loop: true,
  keys: [
    { t: 0, p: P({ shoulderR: [0, 0, -88], elbowR: [0, 0, 0], spine: [0, -6, 0] }) },
    { t: 1, p: P({ shoulderR: [0, 0, -90], elbowR: [-3, 0, 0], spine: [0, -6, 0] }) },
  ],
};
