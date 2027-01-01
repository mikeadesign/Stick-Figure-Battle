import * as THREE from 'three';
import { Tubes } from '../util/tube.js';

// A stick figure built as a joint hierarchy. Limbs are capsules that hang
// along -Y from their joint, so a pose is just a set of joint angles.
//
// Facing is +Z. Positive "fwd" swings a limb forward. Left side is +X.

export const DIM = {
  hipH: 0.9,     // pelvis height when standing
  torso: 0.6,
  neck: 0.1,
  head: 0.3,     // head radius
  upperArm: 0.36,
  foreArm: 0.34,
  thigh: 0.45,
  shin: 0.45,
  limbR: 0.062,
};

export const INK = new THREE.Color('#17171c');

// Ink lines are flat black like a marker drawing. Heads get a soft two tone
// shade so they keep a little volume without reading as plastic balls.
const inkMat = new THREE.MeshBasicMaterial({ color: '#141418' });
const headMat = new THREE.ShaderMaterial({
  uniforms: { uBase: { value: new THREE.Color('#f3efe4') }, uShade: { value: new THREE.Color('#d9d3c4') } },
  vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 uBase, uShade; varying vec3 vN;
    void main(){
      // fixed light from the upper left of the screen, two soft tones like a marker drawing
      float l = dot(normalize(vN), normalize(vec3(-0.45, 0.55, 0.7)));
      vec3 c = mix(uShade, uBase, smoothstep(-0.15, 0.1, l));
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`,
});
const outlineMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

function capsule(len, r = DIM.limbR) {
  const g = new THREE.CapsuleGeometry(r, len, 6, 10);
  g.translate(0, -len / 2, 0);
  return g;
}

export const POSE_KEYS = [
  'bodyPitch', 'bodyRoll', 'bodyYaw', 'hipY',
  'lean', 'twist', 'side', 'headPitch', 'headRoll',
  'lsF', 'lsO', 'le', 'rsF', 'rsO', 're',
  'lhF', 'lhO', 'lk', 'rhF', 'rhO', 'rk',
  'squash',
];

export function neutralPose() {
  const p = {};
  for (const k of POSE_KEYS) p[k] = 0;
  p.squash = 1;
  return p;
}

const _knee = new THREE.Vector3(), _ankle = new THREE.Vector3();

// The joints of a stick figure with nothing drawn on them.
function makeJoints({ upperArm, foreArm, thigh, shin }, hipH) {
  const group = (parent, x, y) => { const g = new THREE.Group(); g.position.set(x, y, 0); if (parent) parent.add(g); return g; };
  const root = group(null, 0, 0);          // placed at the feet, yaw = facing
  const body = group(root, 0, hipH); // pivot at pelvis, used for flips
  const spine = group(body, 0, 0);
  const arms = {}, legs = {};
  for (const [side, sx] of [['l', 1], ['r', -1]]) {
    const sh = group(spine, sx * 0.03, DIM.torso - 0.06);
    const el = group(sh, 0, -upperArm);
    arms[side] = { sh, el, hand: group(el, 0, -foreArm) };
    const hp = group(body, sx * 0.06, 0);
    const kn = group(hp, 0, -thigh);
    legs[side] = { hp, kn, foot: group(kn, 0, -shin) };
  }
  return { root, body, spine, arms, legs, hipH, tmp: new THREE.Vector3(), tmp2: new THREE.Vector3() };
}

function poseJoints(j, p) {
  j.body.position.y = j.hipH + p.hipY;
  j.body.rotation.set(p.bodyPitch, p.bodyYaw, p.bodyRoll, 'YXZ');
  j.spine.rotation.set(p.lean, p.twist, p.side, 'YXZ');
  j.spine.scale.set(1, p.squash, 1);
  const A = j.arms, L = j.legs;
  A.l.sh.rotation.set(-p.lsF, 0, p.lsO, 'XZY');
  A.l.el.rotation.set(-p.le, 0, 0);
  A.r.sh.rotation.set(-p.rsF, 0, -p.rsO, 'XZY');
  A.r.el.rotation.set(-p.re, 0, 0);
  L.l.hp.rotation.set(-p.lhF, 0, p.lhO, 'XZY');
  L.l.kn.rotation.set(p.lk, 0, 0);
  L.r.hp.rotation.set(-p.rhF, 0, -p.rhO, 'XZY');
  L.r.kn.rotation.set(p.rk, 0, 0);
  // keep feet roughly flat
  L.l.foot.rotation.x = -(-p.lhF + p.lk) * 0.7;
  L.r.foot.rotation.x = -(-p.rhF + p.rk) * 0.7;
}

// Lower the body so the lowest foot rests on the ground.
function plantJoints(j, amount) {
  j.root.updateMatrixWorld(true);
  const a = j.legs.l.foot.getWorldPosition(j.tmp).y;
  const b = j.legs.r.foot.getWorldPosition(j.tmp2).y;
  const c = (Math.min(a, b) - j.root.position.y) / j.root.scale.y - DIM.limbR * 1.1;
  j.body.position.y -= c * amount;
}

// A fighter has two sets of joints. Everything you see hangs on the drawn set,
// and a fighter can change how it looks with `legLength`, `hoseLegs`,
// `hoseBack`, and `drawPose`. Hits are measured on the plain set, which none of those
// touch, so a new look never changes a hitbox. Only `armReach` and `legReach`,
// like Bomby's long arms, lengthen both.
export class StickRig {
  constructor(def) {
    this.def = def;
    const legLength = def.legLength || 1;
    const arm = def.armReach || 1, leg = def.legReach || 1;
    const limbs = { upperArm: DIM.upperArm * arm, foreArm: DIM.foreArm * arm, thigh: DIM.thigh * leg, shin: DIM.shin * leg };
    this.plain = makeJoints(limbs, DIM.hipH);
    this.drawn = makeJoints({ ...limbs, thigh: limbs.thigh * legLength, shin: limbs.shin * legLength }, DIM.hipH * legLength);
    this.parts = { torso: null, arms: [], legs: [] }; // the drawn pieces, for a look to reshape
    Object.assign(this, { root: this.drawn.root, body: this.drawn.body, spine: this.drawn.spine, arms: this.drawn.arms, legs: this.drawn.legs });
    this.root.scale.setScalar(def.scale || 1);
    // things that trail behind in world space: the scarf, a cape, a chain
    this.cloth = new THREE.Group();
    this.trails = [];

    const limbR = DIM.limbR * (def.thin ? 0.82 : 1);
    const mk = (geo, mat = inkMat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m; };

    // Spine
    if (def.hoseBack) {
      // a back that can round over, for curling into a ball
      this.back = new Tubes(1, 10, 10);
      this.backPts = new Float32Array(10 * 3);
      const torso = mk(this.back.geometry);
      torso.frustumCulled = false;
      this.spine.add(torso);
    } else {
      const torso = mk(capsule(DIM.torso, limbR * 1.08));
      torso.rotation.x = Math.PI; // point up
      this.spine.add(torso);
      this.parts.torso = torso;
    }

    // Head
    this.headPivot = new THREE.Group();
    this.headPivot.position.y = DIM.torso + DIM.neck * 0.3;
    this.spine.add(this.headPivot);
    const neck = mk(capsule(DIM.neck + 0.05, limbR));
    neck.rotation.x = Math.PI;
    this.headPivot.add(neck);
    this.head = new THREE.Group();
    this.head.position.y = DIM.head + DIM.neck * 0.7;
    this.headPivot.add(this.head);
    const headGeo = new THREE.SphereGeometry(DIM.head, 32, 24);
    const headMesh = new THREE.Mesh(headGeo, headMat);
    headMesh.castShadow = true;
    this.head.add(headMesh);
    this.headMesh = headMesh;
    const outline = new THREE.Mesh(headGeo, outlineMat);
    outline.scale.setScalar(1.13);
    this.headOutline = outline;
    this.head.add(outline);
    this.buildFace();

    // Arms come off the upper torso, legs off the pelvis.
    for (const side of ['l', 'r']) {
      const { sh, el, hand } = this.arms[side];
      const upper = mk(capsule(DIM.upperArm, limbR)), fore = mk(capsule(DIM.foreArm, limbR));
      sh.add(upper); el.add(fore);
      this.parts.arms.push(upper, fore);
      hand.add(mk(new THREE.SphereGeometry(limbR * 1.32, 12, 10)));
    }
    if (def.hoseLegs) {
      // both legs as soft tubes that curve through the knee
      this.hose = new Tubes(2, 12, 8);
      this.hosePts = new Float32Array(2 * 12 * 3);
      const mesh = mk(this.hose.geometry);
      mesh.frustumCulled = false;
      this.body.add(mesh);
    }
    for (const side of ['l', 'r']) {
      const { hp, kn, foot } = this.legs[side];
      if (!this.hose) {
        const thigh = mk(capsule(DIM.thigh * legLength, limbR)), shin = mk(capsule(DIM.shin * legLength, limbR));
        hp.add(thigh); kn.add(shin);
        this.parts.legs.push(thigh, shin);
      }
      const fg = new THREE.CapsuleGeometry(limbR * 1.1, 0.12, 4, 8);
      fg.rotateX(Math.PI / 2);
      fg.translate(0, 0, 0.06);
      foot.add(mk(fg));
    }

    this.scarf = new Scarf(def.color, def.scarfColor2 || def.color);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.032, 8, 20), this.scarf.mat);
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(1, 1, 1.7);
    collar.position.y = 0.02;
    collar.castShadow = true;
    this.headPivot.add(collar);
    this.cloth.add(this.scarf.mesh);
    this.pose = neutralPose();
  }

  // Anything with an `object` to draw and an update(rig, dt, terrain) that runs
  // after the body is posed.
  addTrail(trail) {
    this.trails.push(trail);
    this.cloth.add(trail.object);
    return trail;
  }

  updateTrails(dt, terrain) {
    for (const t of this.trails) t.update(this, dt, terrain);
  }

  buildFace() {
    // the face turns toward the camera a little so it stays readable
    this.face = new THREE.Group();
    this.head.add(this.face);
    const eyeGeo = new THREE.SphereGeometry(0.045, 12, 10);
    eyeGeo.scale(0.8, 1.25, 0.5);
    this.eyes = [];
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(eyeGeo, inkMat);
      e.position.set(sx * 0.1, 0.03, DIM.head * 0.93);
      e.lookAt(e.position.clone().multiplyScalar(2));
      this.face.add(e);
      this.eyes.push(e);
    }
    // "X X" eyes for when a fighter is knocked out or stunned
    const xGeo = new THREE.BoxGeometry(0.11, 0.024, 0.02);
    this.xEyes = new THREE.Group();
    for (const sx of [-1, 1]) {
      for (const r of [0.785, -0.785]) {
        const b = new THREE.Mesh(xGeo, inkMat);
        b.position.set(sx * 0.1, 0.03, DIM.head * 0.97);
        b.rotation.z = r;
        this.xEyes.add(b);
      }
    }
    this.xEyes.visible = false;
    this.face.add(this.xEyes);
    // brows give the face attitude without a mouth
    const browGeo = new THREE.BoxGeometry(0.1, 0.022, 0.02);
    this.brows = [];
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(browGeo, inkMat);
      b.position.set(sx * 0.1, 0.12, DIM.head * 0.9);
      b.rotation.z = sx * 0.22;
      this.face.add(b);
      this.brows.push(b);
    }
  }

  // The human player's head gets a thick outline in their team color
  markAsPlayer(color) {
    this.headOutline.material = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    this.headOutline.scale.setScalar(1.24);
    // a thin ink line outside the color keeps the drawn look
    const ink = new THREE.Mesh(this.headOutline.geometry, outlineMat);
    ink.scale.setScalar(1.31);
    this.head.add(ink);
  }

  setExpression(kind) {
    const ko = kind === 'ko' || kind === 'dizzy';
    this.xEyes.visible = ko;
    for (const e of this.eyes) e.visible = !ko;
    const angry = kind === 'angry';
    const scared = kind === 'scared';
    this.brows.forEach((b, i) => {
      const sx = i === 0 ? -1 : 1;
      b.visible = !ko;
      b.rotation.z = sx * (angry ? 0.5 : scared ? -0.42 : 0.2);
      b.position.y = scared ? 0.15 : 0.12;
    });
    for (const e of this.eyes) e.scale.setScalar(scared ? 1.25 : 1);
  }

  applyPose(p) {
    this.pose = p;
    poseJoints(this.plain, p);
    const look = this.def.drawPose ? this.def.drawPose({ ...p }, this) : p;
    poseJoints(this.drawn, look);
    this.headPivot.rotation.set(look.headPitch, 0, look.headRoll);
    if (this.hose) this.bendLegs();
    if (this.back) this.curlBack(look.curl || 0);
  }

  // Round the back over by `curl`, 0 to 1, bringing the head down in front.
  curlBack(curl) {
    const { backPts: pts, headPivot, body } = this, n = this.back.points;
    const y = DIM.torso + DIM.neck * 0.3 - 0.26 * curl, z = 0.34 * curl;
    headPivot.position.set(0, y, z);
    for (const a of [this.arms.l, this.arms.r]) { a.sh.position.y = DIM.torso - 0.06 - 0.16 * curl; a.sh.position.z = 0.06 * curl; }
    for (let j = 0; j < n; j++) {
      const t = j / (n - 1), u = 1 - t, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      pts[j * 3] = 0;
      pts[j * 3 + 1] = y * (0.33 * b + 0.67 * c + d) + 0.34 * curl * c;
      pts[j * 3 + 2] = z * d - 0.42 * curl * b - 0.34 * curl * c;
    }
    this.back.shape(0, pts, 0, () => DIM.limbR * 1.08);
    this.back.commit();
    // a ball turns around its middle, not around the hips
    const middle = _knee.set(0, 0.22, 0.3).multiplyScalar(curl);
    const turned = _ankle.copy(middle).applyEuler(body.rotation);
    body.position.x = middle.x - turned.x;
    body.position.y += middle.y - turned.y;
    body.position.z = middle.z - turned.z;
  }

  // Draw each leg as one smooth curve from hip to foot, pulled toward the knee
  // and bowed outward a little.
  bendLegs() {
    const pts = this.hosePts, n = this.hose.points;
    ['l', 'r'].forEach((side, k) => {
      const { hp, kn, foot } = this.legs[side], bow = side === 'l' ? 0.16 : -0.16;
      const knee = _knee.copy(kn.position).applyEuler(hp.rotation).add(hp.position);
      const ankle = _ankle.copy(foot.position).applyEuler(kn.rotation).add(kn.position).applyEuler(hp.rotation).add(hp.position);
      knee.x += bow;
      for (let j = 0; j < n; j++) {
        const t = j / (n - 1), u = 1 - t, a = u * u * u, b = 3 * u * t, c = t * t * t, o = (k * n + j) * 3;
        pts[o] = hp.position.x * a + knee.x * b + ankle.x * c;
        pts[o + 1] = hp.position.y * a + knee.y * b + ankle.y * c;
        pts[o + 2] = hp.position.z * a + knee.z * b + ankle.z * c;
      }
      // thicker toward the foot, like the drawing
      this.hose.shape(k, pts, k * n * 3, (t) => DIM.limbR * (0.85 + 0.5 * t) * Math.min(1, 0.3 + t * 8)); // rounded off at the hip
    });
    this.hose.commit();
  }

  worldOf(obj, out = new THREE.Vector3()) {
    return obj.getWorldPosition(out);
  }

  // Where a hand or foot counts for hits, from the plain joints.
  hitPoint(limb, side, out = new THREE.Vector3()) {
    this.followRoot();
    const j = this.plain;
    return (limb === 'hand' ? j.arms[side].hand : j.legs[side].foot).getWorldPosition(out);
  }

  followRoot() {
    const { root } = this.plain;
    root.position.copy(this.root.position);
    root.rotation.copy(this.root.rotation);
    root.scale.copy(this.root.scale);
  }

  // Raise the whole body, for flips that would clip the ground.
  lift(y) {
    this.plain.body.position.y += y;
    this.body.position.y += y;
  }

  plantFeet(amount = 1) {
    this.followRoot();
    plantJoints(this.plain, amount);
    plantJoints(this.drawn, amount);
  }
}

// A ribbon tied at the neck that trails behind the fighter. Verlet points,
// rendered as a flat strip that always faces the camera a little.
export class Scarf {
  constructor(color, color2) {
    this.N = 9;
    this.seg = 0.13;
    this.pts = [];
    this.prev = [];
    for (let i = 0; i < this.N; i++) { this.pts.push(new THREE.Vector3()); this.prev.push(new THREE.Vector3()); }
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.N * 2 * 3);
    const uv = new Float32Array(this.N * 2 * 2);
    const idx = [];
    for (let i = 0; i < this.N; i++) {
      uv[i * 4] = 0; uv[i * 4 + 1] = i / (this.N - 1); uv[i * 4 + 2] = 1; uv[i * 4 + 3] = i / (this.N - 1);
      if (i < this.N - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.geo = geo;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uC2 = { value: new THREE.Color(color2) };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uC2;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float stripe = step(0.5, fract(vUv.y * 3.0 + 0.25));
          diffuseColor.rgb = mix(diffuseColor.rgb, uC2, stripe * 0.6);
          diffuseColor.rgb *= 0.85 + 0.15 * smoothstep(0.0, 0.5, abs(vUv.x - 0.5) * -1.0 + 0.5);`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
          };
    mat.defines = { USE_UV: '' };
    this.mat = mat;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.initialized = false;
    this.width = 0.085;
  }

  reset(anchor) {
    for (let i = 0; i < this.N; i++) {
      this.pts[i].copy(anchor).add(new THREE.Vector3(0, -i * 0.05, -i * this.seg));
      this.prev[i].copy(this.pts[i]);
    }
    this.initialized = true;
  }

  update(anchor, back, dt, windStrength = 1) {
    if (!this.initialized) this.reset(anchor);
    const g = -6.5 * dt * dt;
    const t = performance.now() * 0.001;
    for (let i = 1; i < this.N; i++) {
      const p = this.pts[i], q = this.prev[i];
      const vx = (p.x - q.x) * 0.92, vy = (p.y - q.y) * 0.92, vz = (p.z - q.z) * 0.92;
      q.copy(p);
      const flutter = Math.sin(t * 9 + i * 0.9) * 0.6 * dt * dt * windStrength * (i / this.N);
      p.x += vx + flutter * 4; p.y += vy + g; p.z += vz + flutter * 3;
    }
    this.pts[0].copy(anchor);
    // second anchor point a little behind the neck so the knot stays put
    for (let it = 0; it < 4; it++) {
      this.pts[1].lerp(anchor.clone().addScaledVector(back, this.seg), 0.5);
      for (let i = 0; i < this.N - 1; i++) {
        const a = this.pts[i], b = this.pts[i + 1];
        const d = b.clone().sub(a);
        const len = d.length() || 1e-5;
        const diff = (len - this.seg) / len;
        if (i === 0) b.addScaledVector(d, -diff);
        else { a.addScaledVector(d, diff * 0.5); b.addScaledVector(d, -diff * 0.5); }
      }
    }
    // if the chain ever stretches (teleports, respawns) snap it back
    if (this.pts[this.N - 1].distanceTo(anchor) > this.seg * this.N * 1.6) { this.reset(anchor); }
    // build the strip: width perpendicular to segment and roughly horizontal
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3();
    for (let i = 0; i < this.N; i++) {
      const a = this.pts[Math.max(0, i - 1)], b = this.pts[Math.min(this.N - 1, i + 1)];
      const dir = b.clone().sub(a).normalize();
      side.crossVectors(dir, up);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize();
      const w = this.width * (1 - (i / this.N) * 0.35);
      const p = this.pts[i];
      this.pos.set([p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w], i * 6);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
  }
}
