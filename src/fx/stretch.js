import * as THREE from 'three';
import { DIM } from '../game/rig.js';
import { Tubes } from '../util/tube.js';

// A neck and two arms that can stretch far from the body and snap back. The
// powers say where the head and hands should go, and this draws the long limbs
// in between. Only a look: hits are worked out in src/game/mystery.js.

const inkMat = new THREE.MeshBasicMaterial({ color: '#141418' });
const HEAD_REST = new THREE.Vector3(0, DIM.head + DIM.neck * 0.7, 0);
const OUT = 0.06, BACK = 0.14; // seconds to leave the body and to snap back
const POINTS = 22;
const BALL = 6, FIST = 0.085; // points in a fist, and its radius

const limb = () => ({ on: false, far: 0, at: new THREE.Vector3(), arch: 0, pitch: 0 });
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _inv = new THREE.Matrix4();

export class Stretch {
  constructor() {
    this.neck = limb();
    this.hands = { l: limb(), r: limb() };
    this.tubes = new Tubes(3, POINTS, 8);
    this.pts = new Float32Array(3 * POINTS * 3);
    this.object = new THREE.Mesh(this.tubes.geometry, inkMat);
    this.object.castShadow = true;
    this.object.frustumCulled = false;
    this.object.renderOrder = 20;
    this.object.visible = false;
  }

  // Send the head to a spot in the world. arch is how high the neck bows on the
  // way there, and pitch turns the face down.
  headTo(at, arch = 0, pitch = 0) {
    this.neck.on = true;
    this.neck.at.copy(at); this.neck.arch = arch; this.neck.pitch = pitch;
  }

  handTo(side, at) { this.hands[side].on = true; this.hands[side].at.copy(at); this.hands[side].arch = 0.35; }

  release() { for (const l of [this.neck, this.hands.l, this.hands.r]) l.on = false; }

  get out() { return this.neck.far > 0 || this.hands.l.far > 0 || this.hands.r.far > 0; }

  update(rig, dt) {
    for (const l of [this.neck, this.hands.l, this.hands.r]) l.far = Math.min(1, Math.max(0, l.far + (l.on ? dt / OUT : -dt / BACK)));
    this.object.visible = this.out;
    for (const side of ['l', 'r']) rig.arms[side].sh.visible = this.hands[side].far === 0;
    if (this.neck.far === 0) { rig.head.position.copy(HEAD_REST); rig.head.rotation.x = 0; }
    if (!this.out) return;

    const { headPivot, head, root } = rig;
    root.updateMatrixWorld(true);
    const end = headPivot.localToWorld(_b.copy(HEAD_REST)).lerp(this.neck.at, this.neck.far);
    this.draw(0, headPivot.getWorldPosition(_a), end, this.neck, DIM.limbR * 1.05, 0);
    if (this.neck.far > 0) {
      head.position.copy(end).applyMatrix4(_inv.copy(headPivot.matrixWorld).invert());
      head.rotation.x = this.neck.pitch * this.neck.far;
    }
    ['l', 'r'].forEach((side, i) => {
      const { sh, hand } = rig.arms[side], h = this.hands[side];
      this.draw(i + 1, sh.getWorldPosition(_a), hand.getWorldPosition(_b).lerp(h.at, h.far), h, DIM.limbR * 0.8, 1);
    });
    this.tubes.commit();
  }

  // One limb as a smooth curve from a to b. A hand ends in a round fist, which
  // takes the last few points.
  draw(k, a, b, l, r, fist) {
    const up = l.arch * l.far, long = a.distanceTo(b) || 1, ball = POINTS - 1 - BALL, width = [];
    for (let j = 0; j < POINTS; j++) {
      let t = j / (POINTS - 1), w = j === 0 || j === POINTS - 1 ? 0.05 : 1;
      if (fist) {
        const neck = Math.max(0, 1 - 2 * FIST / long), q = (j - ball) / BALL;
        t = q < 0 ? (j / ball) * neck : neck + (1 - neck) * (1 - Math.cos(Math.PI * q)) / 2;
        if (q >= 0) w = Math.max(q < 0.5 ? 1 : 0, Math.sin(Math.PI * q) * FIST / r);
      }
      width.push(l.far > 0 ? r * w : 0);
      const o = (k * POINTS + j) * 3;
      this.pts[o] = a.x + (b.x - a.x) * t;
      this.pts[o + 1] = a.y + (b.y - a.y) * t + up * 3 * t * (1 - t);
      this.pts[o + 2] = a.z + (b.z - a.z) * t;
    }
    this.tubes.shape(k, this.pts, k * POINTS * 3, (t) => width[Math.round(t * (POINTS - 1))]);
  }
}
