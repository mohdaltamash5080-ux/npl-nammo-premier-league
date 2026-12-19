import * as THREE from 'three';

export const STUMP_HEIGHT = 0.711;
export const STUMP_SPACING = 0.1143;
const STUMP_RADIUS = 0.018;

/** A set of LED stumps + zing bails. Flashes and scatters when hit. */
export class Wickets {
  constructor(z, teamColor = 0x0b4fc4) {
    this.z = z;
    this.group = new THREE.Group();
    this.group.position.set(0, 0, z);

    const stumpGeo = new THREE.CylinderGeometry(STUMP_RADIUS, STUMP_RADIUS, STUMP_HEIGHT, 14);
    stumpGeo.translate(0, STUMP_HEIGHT / 2, 0);
    // pointed spike into the ground is hidden – just a tapered base
    this.stumpMat = new THREE.MeshPhysicalMaterial({ color: 0xf5f5f0, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const bandMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.4 });
    const bandGeo = new THREE.CylinderGeometry(STUMP_RADIUS * 1.02, STUMP_RADIUS * 1.02, 0.16, 14);
    bandGeo.translate(0, 0.33, 0);

    this.stumps = [];
    for (let i = -1; i <= 1; i++) {
      const s = new THREE.Group();
      const m = new THREE.Mesh(stumpGeo, this.stumpMat);
      m.castShadow = true;
      const b = new THREE.Mesh(bandGeo, bandMat);
      s.add(m, b);
      s.position.set(i * STUMP_SPACING, 0, 0);
      s.userData.home = s.position.clone();
      this.group.add(s);
      this.stumps.push(s);
    }

    this.bailMat = new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0x000000, roughness: 0.3 });
    const bailGeo = new THREE.CapsuleGeometry(0.009, 0.1, 4, 8);
    bailGeo.rotateZ(Math.PI / 2);
    this.bails = [];
    for (const x of [-STUMP_SPACING / 2, STUMP_SPACING / 2]) {
      const b = new THREE.Mesh(bailGeo, this.bailMat);
      b.position.set(x, STUMP_HEIGHT + 0.012, 0);
      b.userData.home = b.position.clone();
      b.castShadow = true;
      this.group.add(b);
      this.bails.push(b);
    }
    this.light = new THREE.PointLight(0xff2a2a, 0, 3, 2);
    this.light.position.set(0, STUMP_HEIGHT + 0.1, 0);
    this.group.add(this.light);

    this.broken = false;
    this.flashT = 0;
    this.debris = [];
  }

  /** Axis-aligned test: does a sphere (ball) at world pos p intersect the stumps? */
  hitTest(p, radius = 0.036) {
    if (this.broken) return false;
    const dz = Math.abs(p.z - this.z);
    if (dz > STUMP_RADIUS + radius) return false;
    if (p.y > STUMP_HEIGHT + 0.03 + radius || p.y < 0) return false;
    return Math.abs(p.x) < STUMP_SPACING + STUMP_RADIUS + radius;
  }

  /**
   * Swept test along the ball's path this frame (p0 → p1). A fast ball moves ~0.6 m per frame,
   * further than the stumps are deep, so a point test alone lets it tunnel through.
   */
  sweptHit(p0, p1, radius = 0.036) {
    if (this.broken) return false;
    if (this.hitTest(p1, radius)) return true;
    const z = this.z;
    if ((p0.z - z) * (p1.z - z) > 0) return false; // didn't cross the stumps' plane
    const f = (p0.z - z) / ((p0.z - p1.z) || 1e-6);
    const x = p0.x + (p1.x - p0.x) * f, y = p0.y + (p1.y - p0.y) * f;
    return y >= 0 && y <= STUMP_HEIGHT + 0.03 + radius && Math.abs(x) < STUMP_SPACING + STUMP_RADIUS + radius;
  }

  break(ballVel) {
    if (this.broken) return;
    this.broken = true;
    this.flashT = 2.2;
    const v = ballVel.clone();
    this.debris = [...this.stumps, ...this.bails].map((o, i) => {
      const isBail = i >= 3;
      return {
        o,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 2 + v.x * 0.15,
          isBail ? 3 + Math.random() * 2.5 : 0.6 + Math.random(),
          v.z * (isBail ? 0.18 : 0.08) + (Math.random() - 0.5)),
        spin: new THREE.Vector3(Math.random() * 12, Math.random() * 6, Math.random() * 12).multiplyScalar(isBail ? 1.5 : 0.5),
        isBail,
        // stumps tilt over around their base
        tilt: isBail ? 0 : (0.6 + Math.random() * 0.6) * Math.sign(v.z || -1),
      };
    });
  }

  update(dt, time) {
    if (this.flashT > 0) {
      this.flashT -= dt;
      const on = Math.floor(time * 10) % 2 === 0 && this.flashT > 0;
      this.bailMat.emissive.setHex(on ? 0xff1010 : 0x300000);
      this.bailMat.emissiveIntensity = on ? 4 : 1;
      this.stumpMat.emissive.setHex(on ? 0x550000 : 0x000000);
      this.light.intensity = on ? 3 : 0;
    }
    if (!this.broken) return;
    for (const d of this.debris) {
      if (d.isBail) {
        d.vel.y -= 9.81 * dt;
        d.o.position.addScaledVector(d.vel, dt);
        d.o.rotation.x += d.spin.x * dt;
        d.o.rotation.z += d.spin.z * dt;
        if (d.o.position.y < 0.01) {
          d.o.position.y = 0.01;
          d.vel.multiplyScalar(0.4); d.vel.y = Math.abs(d.vel.y) * 0.3;
          d.spin.multiplyScalar(0.5);
        }
      } else {
        // pivot about base: rotate around x and slide a bit
        const target = d.tilt;
        d.o.rotation.x += (target - d.o.rotation.x) * Math.min(1, dt * 6);
        d.o.rotation.z += d.vel.x * 0.4 * dt;
        d.vel.multiplyScalar(0.95);
      }
    }
  }

  reset() {
    this.broken = false;
    this.flashT = 0;
    this.bailMat.emissive.setHex(0);
    this.stumpMat.emissive.setHex(0);
    this.light.intensity = 0;
    for (const o of [...this.stumps, ...this.bails]) {
      o.position.copy(o.userData.home);
      o.rotation.set(0, 0, 0);
    }
  }
}
