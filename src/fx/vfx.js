import * as THREE from 'three';
import { mulberry32 } from '../util/noise.js';
import { freeObject, shared } from '../util/free.js';
import { Tubes } from '../util/tube.js';

// Visual effects that live in the world for a moment. Each effect has
// update(dt) returning false when finished.

export function decalGeometry(terrain, cx, cz, size, seg = 48, lift = 0.035) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, Math.max(terrain.heightAt(cx + x, cz + z), -0.02) + lift);
  }
  g.computeVertexNormals();
  return g;
}

const COMMON_NOISE = /* glsl */`
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y); }
`;

// ---------------------------------------------------------------- ring
export class ShockRing {
  constructor(fx, pos, { radius = 6, color = '#ffffff', duration = 0.6, width = 0.5, dust = true } = {}) {
    this.t = 0; this.dur = duration; this.radius = radius;
    const size = radius * 2 + 2;
    const geo = decalGeometry(fx.terrain, pos.x, pos.z, size, 64, 0.05);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uR: { value: 0 }, uW: { value: width }, uA: { value: 1 }, uC: { value: new THREE.Color(color) } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uR,uW,uA; uniform vec3 uC; varying vec2 vP;
        void main(){ float d = length(vP); float a = smoothstep(uW, 0.0, abs(d - uR)) ; a *= uA; if(a<0.01) discard;
          gl_FragColor = vec4(uC * 0.82, a * 0.6);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(pos.x, 0, pos.z);
    this.mesh.renderOrder = 3;
    fx.scene.add(this.mesh);
    this.fx = fx; this.pos = pos.clone(); this.dust = dust;
    this.lastR = 0;
  }
  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / this.dur);
    const r = this.radius * (1 - Math.pow(1 - k, 2.2));
    this.mat.uniforms.uR.value = r;
    this.mat.uniforms.uA.value = 1 - k * k;
    if (this.dust && r - this.lastR > 0.5) {
      const n = Math.floor(r * 1.6);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const p = new THREE.Vector3(this.pos.x + Math.cos(a) * r, 0, this.pos.z + Math.sin(a) * r);
        p.y = this.fx.terrain.heightAt(p.x, p.z);
        if (p.y < 0.05) continue;
        this.fx.particles.emit({ pos: p, vel: new THREE.Vector3(Math.cos(a) * 2, 1.2 + Math.random(), Math.sin(a) * 2), life: 0.7, size: 0.7, sizeEnd: 1.6, color: '#d9cdae', alpha: 0.5, alphaEnd: 0, drag: 3, kind: 0 });
      }
      this.lastR = r;
    }
    if (k >= 1) { this.dispose(); return false; }
    return true;
  }
  dispose() { this.fx.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mat.dispose(); }
}

// ---------------------------------------------------------------- comic impact burst
let burstTex = null;
function getBurstTex() {
  if (burstTex) return burstTex;
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const rnd = mulberry32(9);
  const pts = [];
  const N = 14;
  for (let i = 0; i < N * 2; i++) {
    const a = (i / (N * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? 0.42 + rnd() * 0.07 : 0.2 + rnd() * 0.05;
    pts.push([S / 2 + Math.cos(a) * r * S, S / 2 + Math.sin(a) * r * S]);
  }
  ctx.lineJoin = 'round';
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.lineWidth = 12; ctx.strokeStyle = '#17171c'; ctx.stroke();
  // inner core
  ctx.beginPath(); pts.forEach(([x, y], i) => { const xx = S / 2 + (x - S / 2) * 0.5, yy = S / 2 + (y - S / 2) * 0.5; i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); }); ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,1)'; ctx.fill();
  burstTex = shared(new THREE.CanvasTexture(cv));
  burstTex.colorSpace = THREE.SRGBColorSpace;
  return burstTex;
}

export class Burst {
  constructor(fx, pos, { color = '#ffd84a', size = 1.2, dur = 0.2 } = {}) {
    this.fx = fx; this.t = 0; this.dur = dur; this.size = size;
    this.mat = new THREE.SpriteMaterial({ map: getBurstTex(), color, transparent: true, depthTest: false, depthWrite: false, rotation: Math.random() * 6.28 });
    this.sprite = new THREE.Sprite(this.mat);
    this.sprite.position.copy(pos);
    this.sprite.renderOrder = 20;
    fx.scene.add(this.sprite);
  }
  update(dt) {
    this.t += dt;
    const k = this.t / this.dur;
    const s = this.size * (k < 0.3 ? 0.5 + k / 0.3 * 0.7 : 1.2 - (k - 0.3) * 0.3);
    this.sprite.scale.setScalar(s);
    this.mat.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    if (k >= 1) { this.fx.scene.remove(this.sprite); this.mat.dispose(); return false; }
    return true;
  }
}

// ---------------------------------------------------------------- cracks + hole
// Crack texture: red channel is the dark split in the ground, green is the
// thin glowing core inside it.
function crackTexture(seed, strong, S = 1024) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const rnd = mulberry32(seed);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
  const paths = [];
  const branch = (x, y, a, len, w, depth) => {
    const pts = [[x, y]];
    let px = x, py = y;
    const steps = Math.floor(len / 14);
    for (let i = 0; i < steps; i++) {
      a += (rnd() - 0.5) * 0.65;
      px += Math.cos(a) * 14; py += Math.sin(a) * 14;
      pts.push([px, py]);
      if (depth < 3 && rnd() < 0.1) branch(px, py, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), len * (0.3 + rnd() * 0.3), w * 0.6, depth + 1);
    }
    paths.push({ pts, w });
  };
  const arms = strong ? 14 : 11;
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2 + rnd() * 0.4;
    branch(S / 2 + Math.cos(a) * 20, S / 2 + Math.sin(a) * 20, a, S * (0.3 + rnd() * 0.15), strong ? 15 : 12, 0);
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const stroke = (color, wMul) => {
    ctx.strokeStyle = color;
    for (const { pts, w } of paths) {
      // taper: draw in chunks with shrinking width
      for (let i = 1; i < pts.length; i++) {
        ctx.lineWidth = Math.max(1, w * wMul * (1 - i / pts.length * 0.75));
        ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
      }
    }
  };
  stroke('rgb(255,0,0)', 1.0);
  stroke('rgb(0,255,0)', 0.38);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  return tex;
}

function edgeRadii(N, seed) {
  const rnd = mulberry32(seed);
  const raw = [];
  for (let i = 0; i < N; i++) raw.push(rnd());
  const out = [];
  for (let i = 0; i < N; i++) {
    // smooth a little, then add sharp notches so it looks broken, not blobby
    const a = raw[(i + N - 1) % N], b = raw[i], c = raw[(i + 1) % N];
    const smooth = (a + b * 2 + c) / 4;
    out.push(0.82 + smooth * 0.26 + (rnd() < 0.18 ? -0.07 : 0));
  }
  return out;
}

export class GroundSmash {
  // phases: cracks spread (0..0.45s), hole opens (0.5..0.8s), hold, close
  constructor(fx, pos, { radius = 6, holeRadius = 4, strong = false, holdTime = 2.2, pillarRadius = 0.7, texture = 1024 } = {}) {
    this.fx = fx; this.pos = pos.clone(); this.t = 0; this.radius = radius; this.holeR = holeRadius; this.strong = strong; this.hold = holdTime;
    const T = fx.terrain;
    const pillarR = pillarRadius;
    const size = radius * 2 + 1;
    const glowA = new THREE.Color(strong ? '#ff2b4e' : '#ffb02e');
    const glowB = new THREE.Color(strong ? '#a020ff' : '#ff5a00');
    // --- crack decal
    const geo = decalGeometry(T, pos.x, pos.z, size, 80, 0.04);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.KeepStencilOp,
      uniforms: {
        uTex: { value: crackTexture(Math.floor(Math.random() * 1e6), strong, texture) },
        uReveal: { value: 0 }, uTime: { value: 0 }, uFade: { value: 1 }, uHole: { value: 0 },
        uGlow: { value: glowA }, uGlow2: { value: glowB },
      },
      vertexShader: `varying vec2 vP; varying vec2 vUv; void main(){ vP = position.xz; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform sampler2D uTex; uniform float uReveal, uTime, uFade, uHole; uniform vec3 uGlow, uGlow2;
        varying vec2 vP; varying vec2 vUv;
        void main(){
          float d = length(vP);
          vec4 c = texture2D(uTex, vUv);
          float rev = smoothstep(uReveal, uReveal - 0.8, d);
          float split = smoothstep(0.15, 0.7, c.r) * rev;
          float core = smoothstep(0.2, 0.8, c.g) * rev;
          float pulse = 0.8 + 0.2 * sin(uTime * 12.0 - d * 2.5);
          vec3 glow = mix(uGlow, uGlow2, smoothstep(1.0, 5.0, d));
          // glow fades out toward the tips so far cracks are just dark lines
          float heat = (1.0 - smoothstep(2.0, 6.5, d)) * pulse;
          vec3 col = mix(vec3(0.09, 0.06, 0.05), glow * 2.2, core * heat);
          // scorched halo around the hole
          float halo = smoothstep(uHole + 1.6, uHole, d) * step(0.01, uHole) * 0.45;
          float a = max(split * 0.92, halo);
          col = mix(vec3(0.16, 0.11, 0.08), col, split / max(a, 0.001));
          a *= uFade;
          if (a < 0.01) discard;
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(pos.x, 0, pos.z);
    this.mesh.renderOrder = 3;
    fx.scene.add(this.mesh);

    // --- the pit, drawn through a stencil mask so it looks cut into the island.
    // The fighter who smashed stays on a pillar of rock in the middle.
    const N = 72;
    this.N = N;
    this.E = edgeRadii(N, Math.floor(Math.random() * 1e6));
    this.P = pillarR;
    this.ROWS = 14;
    this.DEPTH = 6;
    this.groundY = (x, z) => T.heightAt(pos.x + x, pos.z + z) - pos.y;
    this.colTop = new THREE.Color('#5c4430'); this.colMid = new THREE.Color('#2b1d16'); this.colBot = new THREE.Color(strong ? '#2a0a33' : '#1a0f0a');
    this.glowA = glowA;
    const ringVerts = N * 6;
    this.fanGeo = new THREE.BufferGeometry();
    this.fanGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ringVerts * 3), 3));
    const wallVerts = (this.ROWS * N * 6) * 2 + N * 6;
    this.wallGeo = new THREE.BufferGeometry();
    this.wallGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(wallVerts * 3), 3));
    this.wallGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(wallVerts * 3), 3));
    this.lipGeo = new THREE.BufferGeometry();
    this.lipGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6 * 3), 3));
    this.lipGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6 * 3), 3));

    const maskMat = new THREE.MeshBasicMaterial({
      colorWrite: false, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    });
    const clearMat = new THREE.ShaderMaterial({
      colorWrite: false, depthWrite: true, depthFunc: THREE.AlwaysDepth, side: THREE.DoubleSide,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.KeepStencilOp,
      vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'void main(){ gl_FragDepth = 1.0; gl_FragColor = vec4(0.0); }',
    });
    const pitMat = new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.DoubleSide,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.KeepStencilOp,
    });
    this.lipMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

    this.pit = new THREE.Group();
    const mask = new THREE.Mesh(this.fanGeo, maskMat); mask.renderOrder = 10;
    const clear = new THREE.Mesh(this.fanGeo, clearMat); clear.renderOrder = 11;
    const walls = new THREE.Mesh(this.wallGeo, pitMat); walls.renderOrder = 12;
    const lip = new THREE.Mesh(this.lipGeo, this.lipMat); lip.renderOrder = 4;
    for (const m of [mask, clear, walls, lip]) { m.frustumCulled = false; this.pit.add(m); }
    this.pit.position.copy(pos);
    this.pit.visible = false;
    fx.scene.add(this.pit);
    this.light = new THREE.PointLight(glowA, 0, 8, 2);
    this.light.position.copy(pos).add(new THREE.Vector3(0, 0.6, 0));
    fx.scene.add(this.light);
    this.holeOpen = 0;
    this.lastBuilt = -1;
  }

  // The same pit without the pillar, already breaking open, gone after `duration` seconds.
  static hole(fx, pos, radius, duration) {
    const pit = new GroundSmash(fx, pos, { radius: radius + 0.8, holeRadius: radius, pillarRadius: 0.01, holdTime: duration - 0.85, texture: 512 });
    pit.t = 0.5;
    return pit;
  }

  // Outer edge radius at angle index i for the current opening amount.
  outerR(i, open) { return Math.max(this.P + 0.25, this.E[i % this.N] * this.holeR * open); }

  buildPit(open) {
    const { N, ROWS, DEPTH, P } = this;
    const gy = this.groundY;
    const fan = this.fanGeo.attributes.position.array;
    let k = 0;
    const pt = (r, i) => { const a = (i / N) * Math.PI * 2; const x = Math.cos(a) * r, z = Math.sin(a) * r; return [x, gy(x, z) + 0.02, z]; };
    for (let i = 0; i < N; i++) {
      const o0 = pt(this.outerR(i, open), i), o1 = pt(this.outerR(i + 1, open), i + 1);
      const p0 = pt(P, i), p1 = pt(P, i + 1);
      for (const v of [p0, o1, o0, p0, p1, o1]) { fan[k++] = v[0]; fan[k++] = v[1]; fan[k++] = v[2]; }
    }
    this.fanGeo.attributes.position.needsUpdate = true;

    const wp = this.wallGeo.attributes.position.array, wc = this.wallGeo.attributes.color.array;
    let w = 0;
    const c = new THREE.Color();
    const colAt = (kk, i) => {
      c.copy(this.colTop).lerp(this.colMid, Math.min(1, kk * 1.7)).lerp(this.colBot, Math.max(0, kk * 1.7 - 0.7));
      // horizontal rock and soil layers with a gentle wobble
      c.offsetHSL(0, -0.03, ((Math.sin(kk * 23 + Math.sin(i * 0.31) * 1.2) > 0.82 ? 0.035 : 0) + Math.sin(i * 1.7 + kk * 5) * 0.012) * (1 - kk));
      return [c.r, c.g, c.b];
    };
    const push = (v, col) => { wp[w] = v[0]; wc[w++] = col[0]; wp[w] = v[1]; wc[w++] = col[1]; wp[w] = v[2]; wc[w++] = col[2]; };
    const wallPt = (rTop, rBotMul, i, row) => {
      const kk = row / ROWS;
      const a = (i / N) * Math.PI * 2;
      const r = rTop * (1 + (rBotMul - 1) * kk);
      const xt = Math.cos(a) * rTop, zt = Math.sin(a) * rTop;
      return [Math.cos(a) * r, gy(xt, zt) + 0.02 - kk * DEPTH, Math.sin(a) * r];
    };
    for (let row = 0; row < ROWS; row++) {
      for (let i = 0; i < N; i++) {
        // outer wall narrows as it goes down, pillar widens slightly
        for (const [rt0, rt1, mul, sign] of [[this.outerR(i, open), this.outerR(i + 1, open), 0.72, -1], [P, P, 1.35, 1]]) {
          const a = wallPt(rt0, mul, i, row), b = wallPt(rt1, mul, i + 1, row), cc = wallPt(rt1, mul, i + 1, row + 1), d = wallPt(rt0, mul, i, row + 1);
          const ang = ((i + 0.5) / N) * Math.PI * 2;
          // wall normal points inward on the outer wall, outward on the pillar
          const lit = 0.72 + 0.5 * Math.max(0, sign * (Math.cos(ang) * 0.6 + Math.sin(ang) * 0.46)) * (1 - row / ROWS);
          const ca = colAt(row / ROWS, i).map((v) => v * lit), cd = colAt((row + 1) / ROWS, i).map((v) => v * lit);
          push(a, ca); push(cc, cd); push(b, ca); push(a, ca); push(d, cd); push(cc, cd);
        }
      }
    }
    const glowBot = this.strong ? [0.4, 0.06, 0.5] : [0.16, 0.08, 0.05];
    for (let i = 0; i < N; i++) {
      const o0 = wallPt(this.outerR(i, open), 0.72, i, ROWS), o1 = wallPt(this.outerR(i + 1, open), 0.72, i + 1, ROWS);
      const p0 = wallPt(P, 1.35, i, ROWS), p1 = wallPt(P, 1.35, i + 1, ROWS);
      const e = colAt(1, i);
      push(p0, glowBot); push(o1, e); push(o0, e); push(p0, glowBot); push(p1, glowBot); push(o1, e);
    }
    this.wallGeo.attributes.position.needsUpdate = true;
    this.wallGeo.attributes.color.needsUpdate = true;

    const lp = this.lipGeo.attributes.position.array, lc = this.lipGeo.attributes.color.array;
    let l = 0;
    const g = [this.glowA.r * 0.6, this.glowA.g * 0.3, this.glowA.b * 0.25], z0 = [0, 0, 0];
    const lpush = (v, col) => { lp[l] = v[0]; lc[l++] = col[0]; lp[l] = v[1] + 0.03; lc[l++] = col[1]; lp[l] = v[2]; lc[l++] = col[2]; };
    for (let i = 0; i < N; i++) {
      const r0 = this.outerR(i, open), r1 = this.outerR(i + 1, open);
      const a = pt(r0 * 0.995, i), b = pt(r1 * 0.995, i + 1), cc = pt(r1 * 1.035, i + 1), d = pt(r0 * 1.035, i);
      lpush(a, g); lpush(b, g); lpush(cc, z0); lpush(a, g); lpush(cc, z0); lpush(d, z0);
    }
    this.lipGeo.attributes.position.needsUpdate = true;
    this.lipGeo.attributes.color.needsUpdate = true;
  }

  get holeRadiusNow() { return this.holeOpen * this.holeR; }
  update(dt) {
    this.t += dt;
    const u = this.mat.uniforms;
    u.uTime.value += dt;
    const t = this.t;
    u.uReveal.value = Math.min(1, t / 0.45) * (this.radius + 0.8);
    let h = 0;
    const closeStart = 0.85 + this.hold;
    if (t > 0.5) h = Math.min(1, (t - 0.5) / 0.3);
    if (t > closeStart) h = Math.max(0, 1 - (t - closeStart) / 0.5);
    // overshoot a little as the ground gives way
    const hv = h < 1 && t < closeStart ? h * (1 + Math.sin(h * Math.PI) * 0.12) : h;
    this.holeOpen = h;
    u.uHole.value = hv * this.holeR;
    this.pit.visible = hv > 0.01;
    if (this.pit.visible && Math.abs(hv - this.lastBuilt) > 0.002) { this.buildPit(hv); this.lastBuilt = hv; }
    this.lipMat.opacity = (0.7 + Math.sin(t * 14) * 0.3) * Math.min(1, hv * 2);
    this.light.intensity = (t < 0.5 ? t * 30 : 15 * Math.min(1, hv + 0.2)) * (this.strong ? 1.3 : 1);
    if (t > 0.5 && t < 0.9) {
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2, r = this.holeR * h * (0.85 + Math.random() * 0.2);
        const p = new THREE.Vector3(this.pos.x + Math.cos(a) * r, this.pos.y + 0.1, this.pos.z + Math.sin(a) * r);
        this.fx.particles.emit({ pos: p, vel: new THREE.Vector3(-Math.cos(a) * 1.5, 2 + Math.random() * 3, -Math.sin(a) * 1.5), life: 0.9, size: 0.22, sizeEnd: 0.12, color: '#5b4632', alpha: 1, alphaEnd: 1, gravity: 16, kind: 2 });
      }
    }
    if (t > 0.6 && t < closeStart && Math.random() < 0.35) {
      const a = Math.random() * Math.PI * 2, r = this.holeR * h * 0.5 * Math.random();
      this.fx.particles.smoke(new THREE.Vector3(this.pos.x + Math.cos(a) * r, this.pos.y - 0.5, this.pos.z + Math.sin(a) * r), this.strong ? '#4a1a5a' : '#6a5a48', 1, 0.9);
    }
    const end = closeStart + 0.5;
    if (t > end) u.uFade.value = Math.max(0, 1 - (t - end) / 1.5);
    if (t > end + 1.5) { this.dispose(); return false; }
    return true;
  }
  dispose() {
    this.fx.scene.remove(this.mesh); this.fx.scene.remove(this.pit); this.fx.scene.remove(this.light);
    this.mesh.geometry.dispose(); this.mat.dispose();
  }
}

// The pit Head Slam opens: a short lane instead of a circle, closed again after a
// second. `pos` is its middle, and half and long are half its width and length.
// The cracks around it come from the CrackDecal.
export class LanePit extends GroundSmash {
  constructor(fx, pos, dir, long, half) {
    super(fx, pos, { radius: 1, holeRadius: half, pillarRadius: 0.01, holdTime: 0.4, texture: 16 });
    this.mesh.visible = false;
    this.t = 0.5;
    this.lane = [];
    for (let i = 0; i < this.N; i++) {
      const a = (i / this.N) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      const along = Math.abs(x * dir.x + z * dir.z) / long, side = Math.abs(x * dir.z - z * dir.x) / half;
      this.lane.push((along ** 4 + side ** 4) ** -0.25);
    }
  }
  outerR(i, open) { return Math.max(this.P + 0.05, this.E[i % this.N] * 0.95 * this.lane[i % this.N] * open); }
}

// ---------------------------------------------------------------- straight crack
// Draws a Crack from src/game/ground.js. The dark split wanders like a lightning
// bolt inside the strip that hurts, and opens as far as the crack has reached.
export class CrackDecal {
  constructor(fx, crack) {
    this.fx = fx; this.crack = crack; this.t = 0; this.shown = 0; this.lastPuff = 0;
    const { pos, dir, length, half } = crack;
    const T = fx.terrain, out = half + 0.4; // room for the glow
    const rows = Math.ceil(length * 4), cols = 8;
    const verts = [], uvs = [], idx = [];
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const along = (i / rows) * length, side = (j / cols * 2 - 1) * out;
      const x = dir.x * along + dir.z * side, z = dir.z * along - dir.x * side;
      verts.push(x, Math.max(T.heightAt(pos.x + x, pos.z + z), -0.02) + 0.05, z);
      uvs.push(along, side);
      if (i < rows && j < cols) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      // not over an open pit
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.KeepStencilOp,
      uniforms: {
        uReach: { value: 0 }, uLen: { value: length }, uHalf: { value: half }, uFade: { value: 1 }, uTime: { value: 0 },
        uSeed: { value: Math.random() * 100 }, uSplit: { value: crack.spec.split }, uGlow: { value: new THREE.Color(crack.spec.colors[0]) }, uGlow2: { value: new THREE.Color(crack.spec.colors[1]) },
      },
      vertexShader: 'varying vec2 vP; void main(){ vP = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform float uReach, uLen, uHalf, uFade, uTime, uSeed, uSplit; uniform vec3 uGlow, uGlow2; varying vec2 vP;
        float hash(float n){ return fract(sin(n * 91.7 + uSeed) * 4375.5); }
        // straight pieces between random points, for sharp corners
        float zig(float x){ float i = floor(x); return mix(hash(i), hash(i + 1.0), fract(x)) * 2.0 - 1.0; }
        void main(){
          float s = vP.x, taper = 1.0 - smoothstep(uLen * 0.55, uLen, s);
          float open = smoothstep(uReach, uReach - 0.5, s) * smoothstep(-0.05, 0.25, s);
          float wide = uHalf * uSplit * (1.0 + 0.4 * zig(s * 3.1 + 40.0)) * (0.3 + 0.7 * taper);
          float bend = (zig(s * 1.1) * 0.7 + zig(s * 3.7 + 9.0) * 0.2) * uHalf * (1.0 - uSplit);
          bend *= smoothstep(0.0, 1.0, s);
          float d = abs(vP.y - bend);
          // thin side cracks that leave the main one and run to the edge
          float part = fract(s * 0.55), way = hash(floor(s * 0.55) + 70.0) < 0.5 ? -1.0 : 1.0;
          float fork = abs((vP.y - bend) * way - part * uHalf * 1.1 - 0.08 * zig(s * 6.0));
          float forks = smoothstep(0.09, 0.03, fork) * smoothstep(1.0, 0.6, part) * step(abs(vP.y), uHalf);
          float split = max(smoothstep(wide, wide * 0.75, d), forks);
          float core = smoothstep(wide * 0.62, 0.0, d) * (0.75 + 0.25 * sin(uTime * 16.0 - s * 3.0));
          float glow = smoothstep(uHalf + 0.35, uHalf * 0.4, abs(vP.y)) * 0.4;
          vec3 col = mix(vec3(0.07, 0.05, 0.05), mix(uGlow2, uGlow, core) * 1.7, core);
          float a = max(split * 0.95, glow);
          col = mix(uGlow2, col, split);
          a *= open * uFade;
          if (a < 0.01) discard;
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(pos.x, 0, pos.z);
    this.mesh.renderOrder = 3;
    fx.scene.add(this.mesh);
  }
  update(dt) {
    this.t += dt;
    const { pos, dir, half, length, reach } = this.crack;
    // one that opens all at once still tears open over a few frames
    this.shown = Math.min(reach, this.shown + dt * 40);
    const u = this.mat.uniforms;
    u.uTime.value = this.t;
    u.uReach.value = this.shown + (this.shown >= length ? 0.5 : 0);
    // rocks jump out of the ground at the tip
    for (; this.lastPuff < this.shown; this.lastPuff += 0.5) {
      const p = pos.clone().addScaledVector(dir, this.lastPuff);
      p.y = this.fx.terrain.heightAt(p.x, p.z) + 0.1;
      for (const s of [-1, 1]) {
        const out = new THREE.Vector3(dir.z * s, 0, -dir.x * s).multiplyScalar(1 + Math.random() * 1.5 * half).setY(2.5 + Math.random() * 3);
        this.fx.particles.emit({ pos: p, vel: out, life: 0.7, size: 0.22, sizeEnd: 0.12, color: '#5b4632', alpha: 1, alphaEnd: 1, gravity: 16, kind: 2 });
      }
      this.fx.particles.emit({ pos: p, vel: new THREE.Vector3(0, 1.6, 0), life: 0.35, size: 0.9, sizeEnd: 0.1, color: this.crack.spec.colors[0], alpha: 0.8, alphaEnd: 0, kind: 0, additive: true });
    }
    u.uFade.value = Math.min(1, Math.max(0, (1.6 - this.t) / 0.6));
    return this.t < 1.6;
  }
}

// ---------------------------------------------------------------- burning ground
export class ScorchMark {
  constructor(fx, pos, r, duration) {
    this.fx = fx; this.pos = pos.clone(); this.r = r; this.dur = duration; this.t = 0; this.flames = 0;
    const geo = decalGeometry(fx.terrain, pos.x, pos.z, r * 2.2, 32, 0.035);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uA: { value: 1 }, uR: { value: r }, uT: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `${COMMON_NOISE}
        uniform float uA, uR, uT; varying vec2 vP;
        void main(){
          float d = length(vP) / uR;
          float edge = smoothstep(1.0, 0.9, d + (vnoise(vP * 2.5) - 0.5) * 0.12);
          // glowing veins between patches of burned ground
          float vein = 1.0 - abs(vnoise(vP * 2.2 + vec2(0.0, uT * 0.15)) * 2.0 - 1.0);
          float hot = smoothstep(0.78, 1.0, vein) * (0.7 + 0.3 * sin(uT * 7.0 + vP.x * 2.0));
          hot = max(hot, smoothstep(0.1, 0.0, abs(d - 0.93)) * 0.8);
          vec3 col = mix(vec3(0.09, 0.05, 0.04), mix(vec3(1.0, 0.2, 0.0), vec3(1.0, 0.65, 0.15), hot), hot);
          float a = edge * (0.62 + 0.38 * hot) * uA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(pos.x, 0, pos.z);
    this.mesh.renderOrder = 2;
    fx.scene.add(this.mesh);
  }
  update(dt) {
    this.t += dt;
    this.mat.uniforms.uT.value = this.t;
    this.mat.uniforms.uA.value = Math.min(1, Math.max(0, (this.dur + 0.15 - this.t) / 0.5));
    // small flames all over it while it still burns
    this.flames += dt * 22;
    for (; this.flames > 1; this.flames--) {
      if (this.t > this.dur - 0.3) continue;
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * this.r * 0.95;
      const p = new THREE.Vector3(this.pos.x + Math.cos(a) * d, 0, this.pos.z + Math.sin(a) * d);
      this.fx.particles.fire(p.setY(this.fx.terrain.heightAt(p.x, p.z) + 0.15), 1, 0.8);
    }
    return this.t < this.dur + 0.15;
  }
}

// ---------------------------------------------------------------- vortex (chain slam)
export class Vortex {
  constructor(fx, pos, { radius = 3.2, duration = 2.4 } = {}) {
    this.fx = fx; this.pos = pos.clone(); this.radius = radius; this.dur = duration; this.t = 0;
    const size = radius * 2 + 1.5;
    const geo = decalGeometry(fx.terrain, pos.x, pos.z, size, 56, 0.045);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uR: { value: radius }, uA: { value: 0 } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `${COMMON_NOISE}
        uniform float uT, uR, uA; varying vec2 vP;
        void main(){
          float d = length(vP) / uR;
          float ang = atan(vP.y, vP.x);
          float spiral = sin(ang * 4.0 + log(max(d, 0.02)) * 7.0 + uT * 9.0);
          float arms = smoothstep(0.35, 0.9, spiral);
          float fall = smoothstep(1.0, 0.75, d);
          float core = smoothstep(0.35, 0.0, d);
          vec3 metal = vec3(0.55, 0.62, 0.72);
          vec3 col = mix(vec3(0.12, 0.13, 0.18), metal, arms * 0.8);
          col = mix(col, vec3(0.03,0.03,0.05), core);
          float a = (arms * 0.55 + 0.25 + core * 0.6) * fall * uA;
          float ring = smoothstep(0.06, 0.0, abs(d - 0.97)) * uA;
          col = mix(col, vec3(0.85, 0.9, 1.0), ring);
          a = max(a, ring * 0.9);
          if (a < 0.01) discard;
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(pos.x, 0, pos.z);
    this.mesh.renderOrder = 3;
    fx.scene.add(this.mesh);
    // anchor spike where the chain bit into the ground
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 6), new THREE.MeshStandardMaterial({ color: '#8d96a6', metalness: 0.8, roughness: 0.35 }));
    spike.rotation.x = Math.PI;
    spike.position.set(pos.x, fx.terrain.heightAt(pos.x, pos.z) + 0.15, pos.z);
    spike.castShadow = true;
    fx.scene.add(spike);
    this.spike = spike;
  }
  get active() { return this.t < this.dur; }
  update(dt) {
    this.t += dt;
    const u = this.mat.uniforms;
    u.uT.value = this.t;
    u.uA.value = Math.min(1, this.t / 0.2) * (this.t > this.dur ? Math.max(0, 1 - (this.t - this.dur) / 0.4) : 1);
    if (this.t < this.dur && Math.random() < 0.8) {
      const a = Math.random() * Math.PI * 2, r = this.radius * (0.6 + Math.random() * 0.4);
      const p = new THREE.Vector3(this.pos.x + Math.cos(a) * r, this.pos.y + 0.15, this.pos.z + Math.sin(a) * r);
      const tang = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(4);
      const inward = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a)).multiplyScalar(3);
      this.fx.particles.emit({ pos: p, vel: tang.add(inward), life: 0.6, size: 0.5, sizeEnd: 0.2, color: '#b9b29c', alpha: 0.35, alphaEnd: 0, drag: 1, kind: 0 });
    }
    if (this.t > this.dur + 0.4) {
      this.fx.scene.remove(this.mesh); this.fx.scene.remove(this.spike);
      this.mesh.geometry.dispose(); this.mat.dispose();
      return false;
    }
    return true;
  }
}

// ---------------------------------------------------------------- chain links
const linkGeo = shared(new THREE.TorusGeometry(0.085, 0.026, 6, 12));
linkGeo.scale(1, 1.6, 1);
const chainMat = new THREE.MeshStandardMaterial({ color: '#9aa3b0', metalness: 0.85, roughness: 0.32 });

// Coils of chain wrapped around a trapped fighter.
export class ChainWrap {
  constructor(fx, fighter, duration) {
    this.fx = fx; this.f = fighter; this.dur = duration; this.t = 0;
    this.group = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const coil = new THREE.InstancedMesh(linkGeo, chainMat, 22);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), twist = new THREE.Quaternion();
      const Y = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2;
        const p = new THREE.Vector3(Math.cos(a) * 0.3, Math.sin(a * 2 + k) * 0.03, Math.sin(a) * 0.3);
        const tangent = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
        q.setFromUnitVectors(Y, tangent);
        // alternate links turn 90 degrees around their long axis, like a real chain
        twist.setFromAxisAngle(Y, i % 2 ? Math.PI / 2 : 0);
        q.multiply(twist);
        m.compose(p, q, new THREE.Vector3(1, 0.9, 1));
        coil.setMatrixAt(i, m);
      }
      coil.castShadow = true;
      coil.position.y = 0.55 + k * 0.32;
      coil.rotation.z = (k - 1) * 0.15;
      this.group.add(coil);
    }
    fx.scene.add(this.group);
  }
  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / 0.15);
    this.group.position.copy(this.f.pos);
    this.group.scale.setScalar((1.6 - 0.6 * k) * (this.f.def.scale || 1));
    this.group.children.forEach((c, i) => { c.rotation.y += dt * (i % 2 ? 1.2 : -1.0) * (this.f.trappedT > 0 ? 1 : 3); });
    if (this.f.trappedT <= 0 || this.t > this.dur + 0.1) {
      this.fx.scene.remove(this.group);
      return false;
    }
    return true;
  }
}

// ---------------------------------------------------------------- tentacle shield
// What Swing Shield blocks and for how long. The wall you see is the Reaper's
// own cape, which this pulls forward and lets go again.
export class TentacleShield {
  constructor(fx, owner, duration) {
    this.fx = fx; this.owner = owner; this.dur = duration; this.t = 0;
    this.grow = 0;       // 0 is still a cape, 1 is a full wall
    this.yaw = 0;
    this.arc = 2.5 / 2 + 0.35;
  }
  get up() { return this.t < this.dur; }
  // Does an attack coming from world point `from` get blocked?
  blocks(from) {
    if (!this.up || this.grow < 0.6) return false;
    const o = this.owner;
    const dx = from.x - o.pos.x, dz = from.z - o.pos.z;
    const ang = Math.atan2(dx, dz) - this.yaw;
    const a = Math.atan2(Math.sin(ang), Math.cos(ang));
    return Math.abs(a) < this.arc;
  }
  update(dt) {
    this.t += dt;
    this.grow = this.t < 0.25 ? this.t / 0.25 : this.t > this.dur ? Math.max(0, 1 - (this.t - this.dur) / 0.3) : 1;
    this.yaw = this.owner.yaw;
    const done = this.t > this.dur + 0.3;
    this.owner.rig.cape.shield = done ? 0 : this.grow;
    if (this.t < 0.3 && Math.random() < 0.8) this.fx.particles.smoke(this.owner.pos.clone().add(new THREE.Vector3(Math.sin(this.owner.yaw) * 1.2, 0, Math.cos(this.owner.yaw) * 1.2)), '#4a2a66', 1, 0.8);
    return !done;
  }
}

// ---------------------------------------------------------------- lightning
export class Lightning {
  constructor(fx, a, b, { color = '#8fe6ff', width = 0.3, dur = 0.25, jag = 0.5, segs = 14 } = {}) {
    this.fx = fx; this.a = a.clone(); this.b = b.clone(); this.t = 0; this.dur = dur; this.width = width; this.jag = jag; this.segs = segs;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array((segs + 1) * 2 * 3);
    const idx = [];
    for (let i = 0; i < segs; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    this.geo.setIndex(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.5, toneMapped: false });
    this.coreMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Group();
    const glowMesh = new THREE.Mesh(this.geo, this.mat);
    const core = new THREE.Mesh(this.geo, this.coreMat);
    core.scale.setScalar(1);
    this.coreGeo = this.geo;
    glowMesh.frustumCulled = false; core.frustumCulled = false;
    glowMesh.renderOrder = 8; core.renderOrder = 9;
    this.mesh.add(glowMesh);
    this.coreMesh = core;
    this.mesh.add(core);
    fx.scene.add(this.mesh);
    this.rebuild();
    this.flick = 0;
  }
  rebuild() {
    const cam = this.fx.camera.position;
    const pts = [];
    for (let i = 0; i <= this.segs; i++) {
      const t = i / this.segs;
      const p = this.a.clone().lerp(this.b, t);
      if (i > 0 && i < this.segs) p.add(new THREE.Vector3((Math.random() - 0.5) * this.jag, (Math.random() - 0.5) * this.jag, (Math.random() - 0.5) * this.jag));
      pts.push(p);
    }
    for (let i = 0; i <= this.segs; i++) {
      const p = pts[i];
      const d = pts[Math.min(this.segs, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
      const v = cam.clone().sub(p).normalize();
      const s = new THREE.Vector3().crossVectors(d, v).normalize().multiplyScalar(this.width * (1 - Math.abs(i / this.segs - 0.5)));
      this.pos.set([p.x - s.x, p.y - s.y, p.z - s.z, p.x + s.x, p.y + s.y, p.z + s.z], i * 6);
    }
    this.geo.attributes.position.needsUpdate = true;
    // thin white core along the same path
    if (!this.cgeo) {
      this.cgeo = new THREE.BufferGeometry();
      this.cpos = new Float32Array(this.pos.length);
      this.cgeo.setIndex(this.geo.index);
      this.cgeo.setAttribute('position', new THREE.BufferAttribute(this.cpos, 3));
      if (this.coreMesh) this.coreMesh.geometry = this.cgeo;
    }
    for (let i = 0; i <= this.segs; i++) {
      for (let k = 0; k < 3; k++) {
        const a = this.pos[i * 6 + k], b = this.pos[i * 6 + 3 + k];
        const m = (a + b) / 2;
        this.cpos[i * 6 + k] = m + (a - m) * 0.28;
        this.cpos[i * 6 + 3 + k] = m + (b - m) * 0.28;
      }
    }
    this.cgeo.attributes.position.needsUpdate = true;
  }
  update(dt) {
    this.t += dt; this.flick += dt;
    if (this.flick > 0.04) { this.flick = 0; this.rebuild(); }
    const k = 1 - this.t / this.dur;
    this.mat.opacity = 0.5 * k; this.coreMat.opacity = Math.min(1, k * 1.6);
    if (this.t > this.dur) { this.fx.scene.remove(this.mesh); this.geo.dispose(); this.mat.dispose(); return false; }
    return true;
  }
}

// ---------------------------------------------------------------- dizzy stars
const starShape = (() => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 0.05 : 0.12;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  return s;
})();
const starGeo = shared(new THREE.ExtrudeGeometry(starShape, { depth: 0.03, bevelEnabled: false }));
starGeo.center();
const starMat = new THREE.MeshStandardMaterial({ color: '#ffd23a', emissive: '#ffb000', emissiveIntensity: 0.5, roughness: 0.5 });

export class DizzyStars {
  constructor(fx, fighter, getDuration) {
    this.fx = fx; this.f = fighter; this.getDuration = getDuration; this.t = 0;
    this.group = new THREE.Group();
    for (let i = 0; i < 3; i++) this.group.add(new THREE.Mesh(starGeo, starMat));
    fx.scene.add(this.group);
  }
  update(dt) {
    this.t += dt;
    const head = this.f.headWorld();
    this.group.position.copy(head).add(new THREE.Vector3(0, 0.42, 0));
    this.group.children.forEach((s, i) => {
      const a = this.t * 5 + (i / 3) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.4, Math.sin(a * 2) * 0.04, Math.sin(a) * 0.4);
      s.rotation.y = a * 2;
    });
    if (this.getDuration() <= 0) { this.fx.scene.remove(this.group); return false; }
    return true;
  }
}

// ---------------------------------------------------------------- scythe model
export function makeScythe() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#3b2a22', roughness: 0.6 });
  const steel = new THREE.MeshStandardMaterial({ color: '#c9ccd6', metalness: 0.9, roughness: 0.22 });
  const glow = new THREE.MeshBasicMaterial({ color: '#c070ff' });
  const shaftCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.9, 0), new THREE.Vector3(0.06, 0.2, 0), new THREE.Vector3(0, 1.2, 0));
  const shaft = new THREE.Mesh(new THREE.TubeGeometry(shaftCurve, 16, 0.035, 8), wood);
  shaft.castShadow = true;
  g.add(shaft);
  // Crescent blade: walk along its middle line, turning harder near the end so
  // the tip hooks back toward the handle. Wide in the belly, sharp at the tip.
  const STEPS = 28, outer = [], inner = [];
  let x = 0.06, y = -0.02, heading = Math.PI * 0.58;
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS, w = 0.14 * Math.sin(Math.PI * (0.12 + 0.88 * t)) ** 0.8;
    const nx = Math.sin(heading), ny = -Math.cos(heading);
    outer.push(new THREE.Vector2(x + nx * w, y + ny * w));
    inner.push(new THREE.Vector2(x - nx * w, y - ny * w));
    x += Math.cos(heading) * 1.62 / STEPS; y += Math.sin(heading) * 1.62 / STEPS;
    heading += (1.8 + 14 * t * t * t * t) / STEPS;
  }
  const s = new THREE.Shape([...outer, ...inner.reverse()]);
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 1 }), steel);
  blade.position.set(0.02, 1.1, -0.012);
  blade.castShadow = true;
  g.add(blade);
  // glowing edge
  const ep = outer.map((p) => new THREE.Vector3(p.x, p.y, 0.0125));
  const edge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ep), 32, 0.016, 5), glow);
  edge.position.copy(blade.position);
  g.add(edge);
  // the ring that holds the blade, from the drawing
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 20), steel);
  ring.position.set(0.03, 1.12, 0);
  g.add(ring);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.12, 10), steel);
  collar.position.y = 1.08;
  g.add(collar);
  g.userData.glow = glow;

  // Warning look for a strong Ground Smash: the whole scythe turns red, with one
  // soft halo on the blade so it still reads on a phone.
  const solid = [wood, steel].map((mat) => ({ mat, color: mat.color.clone(), metalness: mat.metalness }));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTex(), color: '#ff0000', transparent: true, depthWrite: false, toneMapped: false }));
  halo.position.set(-0.45, 1.2, 0);
  halo.visible = false;
  g.add(halo);
  g.userData.red = false;
  g.userData.setRed = (on, pulse = 1) => {
    if (on) {
      halo.scale.setScalar(2.1 + pulse * 0.4);
      for (const s of solid) s.mat.emissiveIntensity = 0.7 + pulse * 0.3;
    }
    if (on === g.userData.red) return;
    g.userData.red = on;
    halo.visible = on;
    for (const s of solid) {
      s.mat.color.copy(s.color);
      if (on) s.mat.color.set('#7a0000');
      s.mat.metalness = on ? 0 : s.metalness;
      s.mat.emissive.set(on ? '#ff0000' : '#000000');
    }
  };
  return g;
}

// ---------------------------------------------------------------- flame rocket
export class FlameRocket {
  constructor(fx, pos, vel, owner, { range = 15 } = {}) {
    this.fx = fx; this.pos = pos.clone(); this.vel = vel.clone(); this.owner = owner; this.range = range; this.travel = 0;
    this.core = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.5, 12), new THREE.MeshBasicMaterial({ color: '#fff3dc' }));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.32, 12), new THREE.MeshBasicMaterial({ color: '#ff4a1c' }));
    nose.position.y = 0.4;
    this.core.add(body, nose);
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.2), new THREE.MeshBasicMaterial({ color: '#17171c' }));
      const a = (i / 3) * Math.PI * 2;
      fin.position.set(Math.sin(a) * 0.18, -0.2, Math.cos(a) * 0.18);
      fin.rotation.y = a;
      this.core.add(fin);
    }
    this.core.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vel.clone().normalize());
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTex(), color: '#ff7a1a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.glow.scale.setScalar(1.6);
    this.light = new THREE.PointLight('#ff8a30', 6, 6, 2);
    fx.scene.add(this.core); fx.scene.add(this.glow); fx.scene.add(this.light);
    this.dead = false;
  }
  update(dt) {
    if (this.dead) return false;
    const step = this.vel.clone().multiplyScalar(dt);
    this.pos.add(step);
    this.travel += step.length();
    const g = this.fx.terrain.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < g + 0.6) this.pos.y = g + 0.6;
    this.core.position.copy(this.pos); this.light.position.copy(this.pos);
    const tail = this.pos.clone().addScaledVector(this.vel, -0.35 / this.vel.length());
    this.glow.position.copy(tail);
    this.glow.material.rotation += dt * 6;
    this.fx.particles.fire(tail, 3, 1);
    if (Math.random() < 0.3) this.fx.particles.smoke(this.pos.clone(), '#3a3030', 1, 0.45);
    if (this.travel > this.range) { this.explode(); return false; }
    return true;
  }
  explode() {
    if (this.dead) return;
    this.dead = true;
    this.fx.scene.remove(this.core); this.fx.scene.remove(this.glow); this.fx.scene.remove(this.light);
    this.fx.particles.fire(this.pos, 22, 1.8);
    this.fx.particles.hitSpark(this.pos, '#ffd27a', 12, 1.2);
    this.fx.particles.smoke(this.pos, '#3c3434', 5, 1.2);
  }
}

// ---------------------------------------------------------------- Bomby's bombs
// The mushroom cloud drawn on both bombs, in ink on a light disc.
let cloudTex = null;
function getCloudTex() {
  if (cloudTex) return cloudTex;
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#f3efe4'; ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = '#17171c'; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(50, 104); ctx.lineTo(52, 66); ctx.lineTo(34, 64);
  ctx.bezierCurveTo(12, 48, 34, 22, 64, 22);
  ctx.bezierCurveTo(98, 22, 114, 50, 94, 62); ctx.lineTo(76, 66); ctx.lineTo(80, 104); ctx.closePath();
  ctx.stroke();
  cloudTex = shared(new THREE.CanvasTexture(cv));
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  return cloudTex;
}

const flat = (color) => new THREE.MeshBasicMaterial({ color });
const outlined = (geo, scale = 1.14) => {
  const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#17171c', side: THREE.BackSide }));
  o.scale.setScalar(scale);
  return o;
};

// The flat bomb. `pos` belongs to the bomb and this follows it.
export class SkippingMine {
  constructor(fx, pos) {
    this.fx = fx; this.pos = pos; this.t = 0; this.done = false; this.armed = false;
    this.group = new THREE.Group();
    const disc = new THREE.CylinderGeometry(0.3, 0.36, 0.12, 24);
    this.group.add(new THREE.Mesh(disc, new THREE.MeshStandardMaterial({ color: '#59616e', roughness: 0.5, metalness: 0.4 })));
    const edge = outlined(disc); edge.scale.set(1.12, 1.6, 1.12);
    this.group.add(edge);
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.25, 24), new THREE.MeshBasicMaterial({ map: getCloudTex() }));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.105;
    this.group.add(top);
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), flat('#ff2b2b'));
    this.lamp.position.set(0, 0.1, 0.2);
    this.group.add(this.lamp);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTex(), color: '#ff2b2b', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    fx.scene.add(this.group); fx.scene.add(this.glow);
    this.update(0);
  }
  update(dt) {
    if (this.done) return false;
    this.t += dt;
    const on = this.armed || Math.sin(this.t * 40) > 0;
    this.lamp.material.color.set(on ? '#ff2b2b' : '#5a1010');
    this.glow.scale.setScalar(this.armed ? 2.6 + Math.sin(this.t * 50) * 0.4 : 0.9);
    this.glow.material.opacity = on ? 0.9 : 0.15;
    if (!this.armed) this.group.rotation.y += dt * 16;
    this.group.position.copy(this.pos);
    this.glow.position.copy(this.pos).setY(this.pos.y + 0.2);
    return true;
  }
}

// The small crack left by each skip. It is only for show.
export class SkipCrack {
  constructor(fx, pos) {
    this.fx = fx; this.t = 0;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      uniforms: { uA: { value: 1 }, uSeed: { value: Math.random() * 100 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uA, uSeed; varying vec2 vP;
        float hash(float n){ return fract(sin(n * 91.7 + uSeed) * 4375.5); }
        void main(){
          float d = length(vP), k = (atan(vP.y, vP.x) / 6.28318 + 0.5) * 7.0, i = floor(k);
          float len = 0.35 + 0.4 * hash(i);
          float bend = (hash(i + floor(d * 7.0) * 3.1) - 0.5) * 0.35;
          float w = abs(fract(k) - 0.5 + bend) * d * 0.9;
          float a = smoothstep(0.05, 0.02, w) * smoothstep(len, len - 0.15, d);
          a = max(a, smoothstep(0.14, 0.06, d)) * uA * 0.85;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.07, 0.05, 0.05, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(decalGeometry(fx.terrain, pos.x, pos.z, 1.6, 8, 0.05), this.mat);
    this.mesh.position.set(pos.x, 0, pos.z);
    this.mesh.renderOrder = 3;
    fx.scene.add(this.mesh);
  }
  update(dt) {
    this.t += dt;
    this.mat.uniforms.uA.value = Math.min(1, Math.max(0, (2.2 - this.t) / 0.6));
    return this.t < 2.2;
  }
}

// The round bomb with a lit fuse, as in the drawing.
export class ChasingBombModel {
  constructor(fx, pos) {
    this.fx = fx; this.pos = pos; this.t = 0; this.done = false;
    this.group = new THREE.Group();
    const ball = new THREE.SphereGeometry(0.27, 20, 16);
    this.group.add(new THREE.Mesh(ball, flat('#f3efe4')), outlined(ball, 1.16));
    // a cap of the ball that carries the picture, always toward the camera
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({ map: getCloudTex() }));
    face.position.z = 0.272;
    this.group.add(face);
    const curve = new THREE.CatmullRomCurve3([[0.05, 0.24], [0.1, 0.4], [0.2, 0.5], [0.32, 0.54]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
    this.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.025, 6), flat('#17171c')));
    this.tip = new THREE.Object3D();
    this.tip.position.set(0.32, 0.54, 0);
    this.group.add(this.tip);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTex(), color: '#ff8a2a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.glow.scale.setScalar(0.8);
    fx.scene.add(this.group); fx.scene.add(this.glow);
    this.update(0);
  }
  update(dt) {
    if (this.done) return false;
    this.t += dt;
    this.group.position.copy(this.pos);
    this.group.position.y += Math.abs(Math.sin(this.t * 9)) * 0.12;
    this.group.lookAt(this.fx.camera.position);
    this.group.rotateZ(Math.sin(this.t * 9) * 0.18);
    this.group.updateMatrixWorld(true);
    this.tip.getWorldPosition(this.glow.position);
    this.fx.particles.fire(this.glow.position, 1, 0.5);
    if (Math.random() < dt * 30) this.fx.particles.hitSpark(this.glow.position, '#ffd27a', 1, 0.2);
    return true;
  }
}

// ---------------------------------------------------------------- the mystery fighter
// The smell he follows: a wavy ribbon from his nose to the one he is about to
// bite. It drifts toward him in green, and turns red once his aim is locked.
export class ScentTrail {
  constructor(fx, bite) {
    this.fx = fx; this.bite = bite; this.target = bite.target; this.t = 0; this.fade = 1;
    this.tubes = new Tubes(1, 28, 6);
    this.pts = new Float32Array(28 * 3);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uA: { value: 1 }, uColor: { value: new THREE.Color('#8dff3a') } },
      vertexShader: 'attribute float aAlong; varying float vS; void main(){ vS = aAlong; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uT, uA; uniform vec3 uColor; varying float vS;
        void main(){
          float puff = 0.55 + 0.45 * sin(vS * 34.0 + uT * 26.0);
          gl_FragColor = vec4(mix(uColor, vec3(1.0), puff * 0.25), uA * (0.45 + 0.5 * puff));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.tubes.geometry, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 21;
    fx.scene.add(this.mesh);
    this.update(0);
  }
  update(dt) {
    this.t += dt;
    const { bite, pts } = this, n = this.tubes.points;
    if (bite.done || !bite.target) this.fade -= dt / 0.15;
    if (this.fade <= 0) return false;
    const a = bite.owner.headWorld(), b = this.target.chest();
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1, far = Math.min(1, this.t / 0.15);
    for (let i = 0; i < n; i++) {
      const s = i / (n - 1), k = s * far, loose = Math.sin(s * Math.PI);
      const w = Math.sin(s * d * 2.2 + this.t * 9) * 0.22 * loose, v = Math.cos(s * d * 1.7 + this.t * 7) * 0.16 * loose;
      pts[i * 3] = a.x + dx * k + (dz / d) * w;
      pts[i * 3 + 1] = a.y - 0.05 + (b.y - a.y) * k + v;
      pts[i * 3 + 2] = a.z + dz * k - (dx / d) * w;
    }
    this.tubes.shape(0, pts, 0, (s) => 0.03 + 0.07 * s);
    this.tubes.commit();
    const u = this.mat.uniforms;
    u.uT.value = this.t; u.uA.value = this.fade;
    u.uColor.value.set(bite.locked ? '#ff3b3b' : '#8dff3a');
    // the smell itself, coming off the target
    if (!bite.locked && Math.random() < dt * 40) {
      this.fx.particles.emit({ pos: b.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.6)), vel: new THREE.Vector3(-dx / d, 0.6, -dz / d), life: 0.5, size: 0.4, sizeEnd: 0.1, color: '#a8ff5a', alpha: 0.7, alphaEnd: 0, kind: 0 });
    }
    return true;
  }
}

// Two rows of jagged teeth that snap shut on whoever was bitten.
let teethTex = null;
function getTeethTex() {
  if (teethTex) return teethTex;
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.beginPath(); ctx.moveTo(6, 8);
  for (const [x, y] of [[18, 46], [33, 12], [48, 58], [64, 14], [80, 58], [95, 12], [110, 46], [122, 8]]) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = '#fffdf4'; ctx.fill();
  ctx.strokeStyle = '#17171c'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();
  teethTex = shared(new THREE.CanvasTexture(cv));
  teethTex.colorSpace = THREE.SRGBColorSpace;
  return teethTex;
}
export class BiteMark {
  constructor(fx, target) {
    this.target = target; this.t = 0;
    this.group = new THREE.Group();
    this.rows = [1, -1].map((s) => {
      const row = new THREE.Sprite(new THREE.SpriteMaterial({ map: getTeethTex(), transparent: true, depthTest: false, toneMapped: false }));
      row.renderOrder = 31;
      // a sprite can't be flipped by its size, so the lower row is turned over
      if (s < 0) row.material.rotation = Math.PI;
      row.scale.set(1.5, 0.75, 1);
      this.group.add(row);
      return row;
    });
    fx.scene.add(this.group);
    this.update(0);
  }
  update(dt) {
    this.t += dt;
    const open = Math.max(0, 1 - this.t / 0.09);
    this.group.position.copy(this.target.chest());
    this.rows.forEach((row, i) => { row.position.y = (i ? -1 : 1) * (0.24 + 0.6 * open); row.material.opacity = Math.min(1, (0.42 - this.t) / 0.15); });
    return this.t < 0.4;
  }
}

let glowTex = null;
export function getGlowTex() {
  if (glowTex) return glowTex;
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  glowTex = shared(new THREE.CanvasTexture(cv));
  return glowTex;
}

// Blob shadow that grounds a fighter visually even mid air.
const blobMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false, map: (() => {
  const S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.6, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  return shared(new THREE.CanvasTexture(cv));
})() });
export function makeBlobShadow() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), blobMat.clone());
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

// Every property an effect may keep a scene object in.
const PARTS = ['mesh', 'group', 'sprite', 'spike', 'core', 'glow', 'light', 'pit'];

export class FX {
  constructor(scene, terrain, particles, camera) {
    this.scene = scene; this.terrain = terrain; this.particles = particles; this.camera = camera;
    this.list = [];
  }
  add(e) { this.list.push(e); return e; }
  update(dt) {
    // An effect can add another one while it updates (a thrown chain adds its
    // pull when it lands), so collect those in a fresh list and keep them.
    const current = this.list;
    this.list = [];
    const alive = current.filter((e) => {
      if (e.update(dt) !== false) return true;
      this.free(e);
      return false;
    });
    this.list = alive.concat(this.list);
  }
  // take a finished effect out of the scene and free its memory
  free(e) {
    for (const k of PARTS) if (e[k] && e[k].isObject3D) { this.scene.remove(e[k]); freeObject(e[k]); }
  }
  clear() {
    for (const e of this.list) {
      if (typeof e.dispose === 'function') { try { e.dispose(); } catch (err) { /* already gone */ } }
      this.free(e);
      if (e.alive !== undefined) e.alive = false;
    }
    this.list = [];
  }
}
