import * as THREE from 'three';
import { freeObject, shared } from '../util/free.js';

// Sprite atlas: 0 soft puff, 1 spark star, 2 droplet, 3 ring
let atlas = null;
function getAtlas() {
  if (atlas) return atlas;
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S * 2; cv.height = S * 2;
  const ctx = cv.getContext('2d');
  // puff: soft lumpy blob
  ctx.save();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const x = S / 2 + Math.cos(a) * 16, y = S / 2 + Math.sin(a) * 16;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 34);
    g.addColorStop(0, 'rgba(255,255,255,0.32)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  }
  const g0 = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, 44);
  g0.addColorStop(0, 'rgba(255,255,255,0.75)'); g0.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g0; ctx.fillRect(0, 0, S, S);
  ctx.restore();
  // spark: four point star with a hot core
  ctx.save(); ctx.translate(S, 0);
  const g1 = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g1.addColorStop(0, 'rgba(255,255,255,1)'); g1.addColorStop(0.2, 'rgba(255,255,255,0.7)'); g1.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g1; ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = i % 2 === 0 ? S * 0.48 : S * 0.08;
    ctx.lineTo(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r);
  }
  ctx.fill();
  ctx.restore();
  // droplet
  ctx.save(); ctx.translate(0, S);
  const g2 = ctx.createRadialGradient(S / 2 - 8, S / 2 - 8, 2, S / 2, S / 2, 40);
  g2.addColorStop(0, 'rgba(255,255,255,1)'); g2.addColorStop(0.7, 'rgba(255,255,255,0.85)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(S / 2, S / 2, 40, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // ring
  ctx.save(); ctx.translate(S, S);
  ctx.strokeStyle = 'rgba(255,255,255,1)'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(S / 2, S / 2, 48, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  atlas = shared(tex);
  return atlas;
}

const vert = /* glsl */`
  attribute float aSize; attribute vec4 aColor; attribute float aKind; attribute float aRot;
  varying vec4 vColor; varying float vKind; varying float vRot;
  uniform float uScale;
  void main(){
    vColor = aColor; vKind = aKind; vRot = aRot;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const frag = /* glsl */`
  uniform sampler2D uTex; varying vec4 vColor; varying float vKind; varying float vRot;
  void main(){
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot), s = sin(vRot);
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
    if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) discard;
    float k = floor(vKind + 0.5);
    vec2 cell = vec2(mod(k, 2.0), floor(k / 2.0));
    vec2 uv = (vec2(p.x, 1.0 - p.y) + cell) * 0.5;
    uv.y = 1.0 - uv.y;
    vec4 t = texture2D(uTex, uv);
    gl_FragColor = vec4(vColor.rgb * t.rgb, t.a * vColor.a);
    if (gl_FragColor.a < 0.01) discard;
    #include <colorspace_fragment>
  }`;

class Pool {
  constructor(max, blending, tex) {
    this.max = max;
    this.n = 0;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.kind = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aKind', new THREE.BufferAttribute(this.kind, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex }, uScale: { value: 600 } },
      vertexShader: vert, fragmentShader: frag,
      transparent: true, depthWrite: false, blending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.list = [];
  }
  emit(o) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({
      p: o.pos.clone(), v: o.vel ? o.vel.clone() : new THREE.Vector3(),
      life: o.life || 1, age: 0,
      s0: o.size ?? 1, s1: o.sizeEnd ?? o.size ?? 1,
      c0: new THREE.Color(o.color ?? '#ffffff'), c1: new THREE.Color(o.colorEnd ?? o.color ?? '#ffffff'),
      a0: o.alpha ?? 1, a1: o.alphaEnd ?? 0,
      g: o.gravity ?? 0, drag: o.drag ?? 0, kind: o.kind ?? 0,
      rot: o.rot ?? Math.random() * 6.28, spin: o.spin ?? 0,
      floor: o.floor,
    });
  }
  update(dt) {
    const L = this.list;
    let w = 0;
    const c = new THREE.Color();
    for (let i = 0; i < L.length; i++) {
      const q = L[i];
      q.age += dt;
      if (q.age >= q.life) continue;
      q.v.y -= q.g * dt;
      q.v.multiplyScalar(Math.exp(-q.drag * dt));
      q.p.addScaledVector(q.v, dt);
      if (q.floor !== undefined && q.p.y < q.floor) { q.p.y = q.floor; q.v.y *= -0.2; q.v.x *= 0.6; q.v.z *= 0.6; }
      q.rot += q.spin * dt;
      L[w++] = q;
    }
    L.length = w;
    for (let i = 0; i < w; i++) {
      const q = L[i];
      const t = q.age / q.life;
      this.pos[i * 3] = q.p.x; this.pos[i * 3 + 1] = q.p.y; this.pos[i * 3 + 2] = q.p.z;
      c.copy(q.c0).lerp(q.c1, t);
      const a = q.a0 + (q.a1 - q.a0) * t;
      // fade in quickly to avoid popping
      const fin = Math.min(1, q.age / 0.05);
      this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b; this.col[i * 4 + 3] = a * fin;
      this.size[i] = q.s0 + (q.s1 - q.s0) * Math.sqrt(t);
      this.kind[i] = q.kind;
      this.rot[i] = q.rot;
    }
    this.geo.setDrawRange(0, w);
    for (const k of ['position', 'aColor', 'aSize', 'aKind', 'aRot']) this.geo.attributes[k].needsUpdate = true;
  }
}

export class Particles {
  constructor(scene) {
    const tex = getAtlas();
    this.normal = new Pool(1600, THREE.NormalBlending, tex);
    this.add = new Pool(1200, THREE.AdditiveBlending, tex);
    scene.add(this.normal.points);
    scene.add(this.add.points);
  }
  setScale(px) { this.normal.mat.uniforms.uScale.value = px; this.add.mat.uniforms.uScale.value = px; }
  emit(o) { (o.additive ? this.add : this.normal).emit(o); }
  update(dt) { this.normal.update(dt); this.add.update(dt); }
  clear() { this.normal.list.length = 0; this.add.list.length = 0; }
  dispose(scene) {
    this.clear();
    for (const pool of [this.normal, this.add]) { scene.remove(pool.points); freeObject(pool.points); }
  }

  // ---- presets ----
  dust(pos, n = 8, spread = 1, color = '#d8ccb0') {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (1.5 + Math.random() * 2.5) * spread;
      this.emit({
        pos: pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.2, 0.1, Math.sin(a) * 0.2)),
        vel: new THREE.Vector3(Math.cos(a) * sp, 0.6 + Math.random() * 1.2, Math.sin(a) * sp),
        life: 0.5 + Math.random() * 0.5, size: 0.5 * spread, sizeEnd: 1.4 * spread,
        color, alpha: 0.45, alphaEnd: 0, drag: 4, gravity: -0.5, kind: 0,
      });
    }
  }
  hitSpark(pos, color = '#fff6c2', n = 10, power = 1) {
    for (let i = 0; i < n; i++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize();
      this.emit({ pos, vel: d.multiplyScalar(5 + Math.random() * 7 * power), life: 0.25 + Math.random() * 0.2, size: 0.35, sizeEnd: 0.05, color, colorEnd: '#ff9a3c', alpha: 1, alphaEnd: 0.6, drag: 5, gravity: 6, kind: 1, additive: true });
    }
  }
  splash(pos, power = 1) {
    for (let i = 0; i < 46 * power; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random();
      const up = 5 + Math.random() * 8 * power;
      this.emit({
        pos: pos.clone().add(new THREE.Vector3(Math.cos(a) * r * 0.6, 0, Math.sin(a) * r * 0.6)),
        vel: new THREE.Vector3(Math.cos(a) * (1 + r * 3), up, Math.sin(a) * (1 + r * 3)),
        life: 0.9 + Math.random() * 0.6, size: 0.28 + Math.random() * 0.22, sizeEnd: 0.12,
        color: '#ffffff', colorEnd: '#bfefff', alpha: 0.95, alphaEnd: 0.2, gravity: 18, drag: 0.4, kind: 2, floor: -0.1,
      });
    }
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      this.emit({ pos: pos.clone().add(new THREE.Vector3(0, 0.2, 0)), vel: new THREE.Vector3(Math.cos(a) * 2.5, 1.5 + Math.random() * 2, Math.sin(a) * 2.5), life: 1.2, size: 1.2, sizeEnd: 3.2, color: '#ffffff', alpha: 0.5, alphaEnd: 0, drag: 2.5, kind: 0 });
    }
  }
  smoke(pos, color = '#6a5a7a', n = 6, size = 1.2) {
    for (let i = 0; i < n; i++) {
      this.emit({ pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6)), vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 1 + Math.random() * 1.2, (Math.random() - 0.5) * 0.8), life: 1 + Math.random() * 0.6, size, sizeEnd: size * 2.4, color, alpha: 0.5, alphaEnd: 0, drag: 1.5, kind: 0, spin: (Math.random() - 0.5) * 2 });
    }
  }
  fire(pos, n = 3, scale = 1) {
    for (let i = 0; i < n; i++) {
      this.emit({ pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3 * scale, (Math.random() - 0.5) * 0.3 * scale, (Math.random() - 0.5) * 0.3 * scale)), vel: new THREE.Vector3((Math.random() - 0.5) * 1, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 1), life: 0.35 + Math.random() * 0.25, size: 0.7 * scale, sizeEnd: 0.1, color: '#ffd36a', colorEnd: '#ff3000', alpha: 0.95, alphaEnd: 0, drag: 2, kind: 0, additive: true });
    }
  }
}
