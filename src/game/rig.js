import * as THREE from 'three';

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

export class StickRig {
  constructor(def) {
    this.def = def;
    const s = def.scale || 1;
    this.root = new THREE.Group();          // placed at the feet, yaw = facing
    this.body = new THREE.Group();          // pivot at pelvis, used for flips
    this.root.add(this.body);
    this.body.position.y = DIM.hipH;
    this.root.scale.setScalar(s);

    const limbR = DIM.limbR * (def.thin ? 0.82 : 1);
    const mk = (geo, mat = inkMat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m; };

    // Spine
    this.spine = new THREE.Group();
    this.body.add(this.spine);
    const torso = mk(capsule(DIM.torso, limbR * 1.08));
    torso.rotation.x = Math.PI; // point up
    this.spine.add(torso);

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
    const shoulderY = DIM.torso - 0.06;
    this.arms = {};
    for (const side of ['l', 'r']) {
      const sh = new THREE.Group();
      sh.position.set(side === 'l' ? 0.03 : -0.03, shoulderY, 0);
      this.spine.add(sh);
      sh.add(mk(capsule(DIM.upperArm, limbR)));
      const el = new THREE.Group();
      el.position.y = -DIM.upperArm;
      sh.add(el);
      el.add(mk(capsule(DIM.foreArm, limbR)));
      const hand = new THREE.Group();
      hand.position.y = -DIM.foreArm;
      el.add(hand);
      const fist = mk(new THREE.SphereGeometry(limbR * 1.32, 12, 10));
      hand.add(fist);
      this.arms[side] = { sh, el, hand };
    }
    this.legs = {};
    for (const side of ['l', 'r']) {
      const hp = new THREE.Group();
      hp.position.set(side === 'l' ? 0.06 : -0.06, 0, 0);
      this.body.add(hp);
      hp.add(mk(capsule(DIM.thigh, limbR)));
      const kn = new THREE.Group();
      kn.position.y = -DIM.thigh;
      hp.add(kn);
      kn.add(mk(capsule(DIM.shin, limbR)));
      const foot = new THREE.Group();
      foot.position.y = -DIM.shin;
      kn.add(foot);
      const fg = new THREE.CapsuleGeometry(limbR * 1.1, 0.12, 4, 8);
      fg.rotateX(Math.PI / 2);
      fg.translate(0, 0, 0.06);
      foot.add(mk(fg));
      this.legs[side] = { hp, kn, foot };
    }

    this.scarf = new Scarf(def.color, def.scarfColor2 || def.color);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.032, 8, 20), this.scarf.mat);
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(1, 1, 1.7);
    collar.position.y = 0.02;
    collar.castShadow = true;
    this.headPivot.add(collar);
    this.pose = neutralPose();
    this.tmp = new THREE.Vector3();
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
    const body = this.body;
    body.position.y = DIM.hipH + p.hipY;
    body.rotation.set(p.bodyPitch, p.bodyYaw, p.bodyRoll, 'YXZ');
    this.spine.rotation.set(p.lean, p.twist, p.side, 'YXZ');
    this.spine.scale.set(1, p.squash, 1);
    this.headPivot.rotation.set(p.headPitch, 0, p.headRoll);
    const A = this.arms, L = this.legs;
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

  worldOf(obj, out = new THREE.Vector3()) {
    return obj.getWorldPosition(out);
  }

  // Lowest point of the feet relative to the root, used to plant feet.
  footClearance() {
    this.root.updateMatrixWorld(true);
    const a = this.legs.l.foot.getWorldPosition(this.tmp).y;
    const b = this.legs.r.foot.getWorldPosition(this.tmp2 || (this.tmp2 = new THREE.Vector3())).y;
    return (Math.min(a, b) - this.root.position.y) / this.root.scale.y;
  }

  // Lower the body so the lowest foot rests on the ground.
  plantFeet(amount = 1) {
    const c = this.footClearance() - DIM.limbR * 1.1;
    this.body.position.y -= c * amount;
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
