import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Lets a rigged GLB character (Mixamo / Ready Player Me / any humanoid with standard bone names)
 * replace the procedural body. Every frame the GLB bones are rotated so each bone segment points
 * the same way as the procedural rig's matching segment ("direction retargeting"). This keeps all
 * gameplay timing, IK and bat contact on the procedural rig while the player sees the detailed mesh.
 */
const BONE_ALIASES = {
  pelvis: ['Hips', 'hips', 'pelvis', 'Pelvis'],
  spine: ['Spine', 'spine', 'Spine01', 'spine_01'],
  chest: ['Spine2', 'Spine1', 'chest', 'Chest', 'spine_03', 'UpperChest'],
  neck: ['Neck', 'neck', 'neck_01'],
  head: ['Head', 'head'],
  shoulderL: ['LeftArm', 'upperarm_l', 'LeftUpperArm', 'UpperArm.L'],
  elbowL: ['LeftForeArm', 'lowerarm_l', 'LeftLowerArm', 'Forearm.L'],
  wristL: ['LeftHand', 'hand_l', 'Hand.L'],
  shoulderR: ['RightArm', 'upperarm_r', 'RightUpperArm', 'UpperArm.R'],
  elbowR: ['RightForeArm', 'lowerarm_r', 'RightLowerArm', 'Forearm.R'],
  wristR: ['RightHand', 'hand_r', 'Hand.R'],
  hipL: ['LeftUpLeg', 'thigh_l', 'LeftUpperLeg', 'Thigh.L'],
  kneeL: ['LeftLeg', 'calf_l', 'LeftLowerLeg', 'Shin.L'],
  ankleL: ['LeftFoot', 'foot_l', 'Foot.L'],
  hipR: ['RightUpLeg', 'thigh_r', 'RightUpperLeg', 'Thigh.R'],
  kneeR: ['RightLeg', 'calf_r', 'RightLowerLeg', 'Shin.R'],
  ankleR: ['RightFoot', 'foot_r', 'Foot.R'],
};

// joint → the joint (or local offset) its bone points at
const CHAIN = [
  ['pelvis', 'chest'], ['spine', 'chest'], ['chest', 'neck'], ['neck', 'head'], ['head', [0, 0.2, 0]],
  ['shoulderL', 'elbowL'], ['elbowL', 'wristL'], ['wristL', [0, -0.12, 0]],
  ['shoulderR', 'elbowR'], ['elbowR', 'wristR'], ['wristR', [0, -0.12, 0]],
  ['hipL', 'kneeL'], ['kneeL', 'ankleL'], ['ankleL', [0, -0.04, 0.16]],
  ['hipR', 'kneeR'], ['kneeR', 'ankleR'], ['ankleR', [0, -0.04, 0.16]],
];

function findBone(root, names) {
  let found = null;
  root.traverse((o) => {
    if (found || !o.isBone) return;
    const n = o.name.replace(/^mixamorig[:_]?/i, '').replace(/^.*[:|]/, '');
    if (names.includes(n)) found = o;
  });
  return found;
}

export class GLBFollower {
  constructor(gltf, humanoid) {
    this.h = humanoid;
    this.object = skeletonClone(gltf.scene);
    this.bones = {};
    for (const [k, names] of Object.entries(BONE_ALIASES)) this.bones[k] = findBone(this.object, names);
    this.ok = !!(this.bones.pelvis && this.bones.shoulderL && this.bones.hipL && this.bones.head);
    if (!this.ok) {
      console.warn('[GLBFollower] could not map skeleton – using procedural body');
      return;
    }
    // normalise height to ~1.83 m
    const box = new THREE.Box3().setFromObject(this.object);
    const h = box.max.y - box.min.y || 1;
    this.object.scale.multiplyScalar(1.83 / h);
    this.object.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });

    // optional mocap clips inside the character file
    this.mixer = gltf.animations?.length ? new THREE.AnimationMixer(this.object) : null;
    this.clips = Object.fromEntries((gltf.animations || []).map((c) => [c.name.toLowerCase(), c]));
    this.override = null;
  }

  /** Play a baked clip (e.g. "celebrate") instead of following the procedural rig. */
  playOverride(name) {
    const clip = this.clips?.[name.toLowerCase()];
    if (!clip || !this.mixer) return false;
    this.mixer.stopAllAction();
    this.mixer.clipAction(clip).reset().fadeIn(0.2).play();
    this.override = name;
    return true;
  }

  stopOverride() {
    if (!this.override) return;
    this.mixer.stopAllAction();
    this.override = null;
  }

  update(dt) {
    if (this.override) { this.mixer.update(dt); return; }
    const J = this.h.j;
    this.object.updateMatrixWorld(true);
    // hips position follows the procedural pelvis
    const hips = this.bones.pelvis;
    const pelvisW = J.pelvis.getWorldPosition(_a);
    hips.parent.worldToLocal(pelvisW);
    hips.position.copy(pelvisW);
    hips.updateMatrixWorld(true);

    for (const [k, target] of CHAIN) {
      const bone = this.bones[k];
      if (!bone) continue;
      const from = J[k].getWorldPosition(_a);
      const to = Array.isArray(target)
        ? _b.fromArray(target).applyMatrix4(J[k].matrixWorld)
        : J[target].getWorldPosition(_b);
      const want = _c.subVectors(to, from).normalize();
      const child = bone.children.find((c) => c.isBone);
      if (!child) continue;
      const bw = bone.getWorldPosition(_d);
      const cw = child.getWorldPosition(_e);
      const have = cw.sub(bw).normalize();
      const delta = _q.setFromUnitVectors(have, want);
      const worldQ = bone.getWorldQuaternion(_q2);
      worldQ.premultiply(delta);
      const parentQ = bone.parent.getWorldQuaternion(_q3);
      bone.quaternion.copy(parentQ.invert().multiply(worldQ));
      bone.updateMatrixWorld(true);
    }
  }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
