import * as THREE from 'three';
import { fbm2, perlin2, smoothstep, clamp, lerp } from '../util/noise.js';

// The island: a heightfield sampled on a grid. Everything that needs ground
// height (fighters, props, water depth, grass) reads from the same grid so the
// visuals and the physics always agree.

export const WORLD_SIZE = 84;          // meters covered by the height grid
export const GRID = 256;               // samples per side
export const WATER_LEVEL = 0;
export const PLATEAU = 1.15;

function islandRadius(theta) {
  // Wobbly coastline so the island doesn't read as a perfect circle.
  const c = Math.cos(theta), s = Math.sin(theta);
  return 20.5
    + 2.2 * perlin2(c * 1.3 + 4.1, s * 1.3 + 1.7)
    + 1.1 * perlin2(c * 3.1 + 9.0, s * 3.1 + 2.0)
    + 0.4 * perlin2(c * 7.0 + 1.0, s * 7.0 - 3.0);
}

function rawHeight(x, z) {
  const r = Math.hypot(x, z);
  const theta = Math.atan2(z, x);
  const R = islandRadius(theta);
  const d = r / R;
  // Gentle rolling plateau where the fighting happens.
  const roll = fbm2(x * 0.06 + 3, z * 0.06 - 2, 3) * 0.32 + fbm2(x * 0.25, z * 0.25, 2) * 0.035;
  const plateau = PLATEAU + roll;
  const beachTop = 0.42 + fbm2(x * 0.1, z * 0.1, 2) * 0.08;
  let h;
  if (d < 0.7) h = plateau;
  else if (d < 0.83) {
    const t = smoothstep(0.7, 0.83, d);
    h = lerp(plateau, beachTop, t);
  } else if (d < 1.0) {
    const t = (d - 0.83) / 0.17;
    h = lerp(beachTop, -0.05, Math.pow(t, 1.15));
  } else {
    const t = clamp((d - 1.0) / 0.55, 0, 1);
    h = lerp(-0.05, -5.5, smoothstep(0, 1, t)) + fbm2(x * 0.08, z * 0.08, 3) * 0.6 * t;
  }
  return h;
}

export class Terrain {
  constructor() {
    this.size = WORLD_SIZE;
    this.water = WATER_LEVEL; // rises late in a match
    this.n = GRID + 1;
    this.heights = new Float32Array(this.n * this.n);
    const half = WORLD_SIZE / 2;
    for (let j = 0; j < this.n; j++) {
      for (let i = 0; i < this.n; i++) {
        const x = -half + (i / GRID) * WORLD_SIZE;
        const z = -half + (j / GRID) * WORLD_SIZE;
        this.heights[j * this.n + i] = rawHeight(x, z);
      }
    }
    this.shoreDist = this.computeShoreDistance();
    this.mesh = this.buildMesh();
    this.dataTexture = this.buildDataTexture();
  }

  heightAt(x, z) {
    const half = this.size / 2;
    const fx = ((x + half) / this.size) * GRID;
    const fz = ((z + half) / this.size) * GRID;
    if (fx < 0 || fz < 0 || fx >= GRID || fz >= GRID) return -6;
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const n = this.n, H = this.heights;
    const a = H[j * n + i], b = H[j * n + i + 1];
    const c = H[(j + 1) * n + i], d = H[(j + 1) * n + i + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 0.25;
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }

  isLand(x, z, margin = 0.12) { return this.heightAt(x, z) > this.water + margin; }

  // Signed distance to the shoreline in meters (positive = over water).
  computeShoreDistance() {
    const n = this.n, H = this.heights;
    const cell = this.size / GRID;
    const INF = 1e9;
    const land = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) land[k] = H[k] > WATER_LEVEL ? 1 : 0;
    const distTo = (target) => {
      const d = new Float32Array(n * n);
      for (let k = 0; k < n * n; k++) d[k] = land[k] === target ? 0 : INF;
      const a = 1, b = Math.SQRT2;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i; let v = d[k];
        if (i > 0) v = Math.min(v, d[k - 1] + a);
        if (j > 0) v = Math.min(v, d[k - n] + a);
        if (i > 0 && j > 0) v = Math.min(v, d[k - n - 1] + b);
        if (i < n - 1 && j > 0) v = Math.min(v, d[k - n + 1] + b);
        d[k] = v;
      }
      for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) {
        const k = j * n + i; let v = d[k];
        if (i < n - 1) v = Math.min(v, d[k + 1] + a);
        if (j < n - 1) v = Math.min(v, d[k + n] + a);
        if (i < n - 1 && j < n - 1) v = Math.min(v, d[k + n + 1] + b);
        if (i > 0 && j < n - 1) v = Math.min(v, d[k + n - 1] + b);
        d[k] = v;
      }
      return d;
    };
    const toLand = distTo(1), toWater = distTo(0);
    const out = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) out[k] = (land[k] ? -toWater[k] : toLand[k]) * cell;
    return out;
  }

  buildDataTexture() {
    const n = this.n;
    const data = new Uint16Array(n * n * 4);
    for (let k = 0; k < n * n; k++) {
      data[k * 4 + 0] = THREE.DataUtils.toHalfFloat(this.heights[k]);
      data[k * 4 + 1] = THREE.DataUtils.toHalfFloat(this.shoreDist[k]);
      data[k * 4 + 2] = 0;
      data[k * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  buildMesh() {
    const n = this.n;
    const geo = new THREE.PlaneGeometry(this.size, this.size, GRID, GRID);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const half = this.size / 2;
    const grassA = new THREE.Color('#5f9b34');
    const grassB = new THREE.Color('#86b546');
    const grassDry = new THREE.Color('#a6ab56');
    const dirt = new THREE.Color('#8a7350');
    const sand = new THREE.Color('#e9d6a6');
    const sandWet = new THREE.Color('#bda877');
    const under = new THREE.Color('#c9b98d');
    const c = new THREE.Color();
    for (let v = 0; v < pos.count; v++) {
      // PlaneGeometry rotated: index layout matches our grid (row = z).
      const i = v % n, j = Math.floor(v / n);
      const h = this.heights[j * n + i];
      pos.setY(v, h);
      const x = -half + (i / GRID) * this.size;
      const z = -half + (j / GRID) * this.size;
      const sd = this.shoreDist[j * n + i];
      const nGrass = fbm2(x * 0.09 + 10, z * 0.09, 4) * 0.5 + 0.5;
      const nFine = fbm2(x * 0.6, z * 0.6, 2) * 0.5 + 0.5;
      const nDry = smoothstep(0.55, 0.8, fbm2(x * 0.05 - 7, z * 0.05 + 3, 3) * 0.5 + 0.5);
      c.copy(grassA).lerp(grassB, nGrass * 0.8 + nFine * 0.2);
      c.lerp(grassDry, nDry * 0.55);
      // Worn dirt in the middle where fighters have been brawling.
      const rc = Math.hypot(x, z);
      const wear = smoothstep(3.5, 0.5, rc + fbm2(x * 0.3, z * 0.3, 3) * 3.0) * 0.22 * smoothstep(-0.1, 0.5, fbm2(x * 0.9, z * 0.9, 3));
      c.lerp(dirt, wear);
      // Grass to sand transition, driven by height with noise in the edge.
      const sandT = smoothstep(0.78, 0.5, h + fbm2(x * 0.35, z * 0.35, 3) * 0.12);
      if (sandT > 0) {
        const s = c.clone().copy(sand).lerp(sandWet, smoothstep(1.6, 0.0, -sd));
        s.multiplyScalar(0.96 + fbm2(x * 1.2, z * 1.2, 2) * 0.06);
        c.lerp(s, sandT);
      }
      if (h < 0) c.copy(sandWet).lerp(under, smoothstep(0, -1.5, h));
      colors[v * 3] = c.r; colors[v * 3 + 1] = c.g; colors[v * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const detail = makeDetailTexture();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0,
      map: detail,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    return mesh;
  }
}

// Tileable fine grain so the ground never reads as flat vertex color up close.
function makeDetailTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // tileable by sampling noise on a torus
      const a = (x / S) * Math.PI * 2, b = (y / S) * Math.PI * 2;
      const nx = Math.cos(a) * 2, ny = Math.sin(a) * 2, nz = Math.cos(b) * 2, nw = Math.sin(b) * 2;
      const n1 = perlin2(nx * 2 + nz * 1.7, ny * 2 + nw * 1.3);
      const n2 = perlin2(nx * 6 + nw * 5.1, ny * 6 - nz * 4.7);
      const speck = Math.random();
      let v = 0.86 + n1 * 0.06 + n2 * 0.06 + (speck > 0.985 ? 0.12 : speck < 0.02 ? -0.12 : 0);
      v = clamp(v, 0, 1) * 255;
      const k = (y * S + x) * 4;
      img.data[k] = v; img.data[k + 1] = v; img.data[k + 2] = v; img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(26, 26);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
