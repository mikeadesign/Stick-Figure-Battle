import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, fbm2, perlin2, smoothstep } from '../util/noise.js';

export const wind = { value: 0 };

// Adds a gentle wind sway to any standard material. Sway grows with height
// above the object's base (aSway attribute or local y).
function addWind(material, { amount = 0.08, useAttr = false, freq = 1.0 } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWind;\n${useAttr ? 'attribute float aSway;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float sw = ${useAttr ? 'aSway' : 'max(position.y, 0.0)'};
          vec4 wpos = modelMatrix * ${'vec4(position,1.0)'};
          #ifdef USE_INSTANCING
            wpos = modelMatrix * instanceMatrix * vec4(position, 1.0);
          #endif
          float ph = wpos.x * 0.35 + wpos.z * 0.27;
          float gust = sin(uWind * 0.6 + wpos.x * 0.05) * 0.5 + 0.5;
          float s = sin(uWind * ${(1.7 * freq).toFixed(2)} + ph) * (0.6 + gust * 0.6) + sin(uWind * ${(3.9 * freq).toFixed(2)} + ph * 2.1) * 0.25;
          transformed.x += s * sw * ${amount.toFixed(3)};
          transformed.z += s * sw * ${(amount * 0.6).toFixed(3)};
        }`);
  };
  return material;
}

function displacedBlob(radius, detail, seed, rough = 0.18) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = perlin2(v.x * 1.7 + seed, v.y * 1.7 + v.z * 1.3 - seed) * 0.6 + perlin2(v.z * 3.1 + seed, v.x * 3.3) * 0.4;
    v.multiplyScalar(1 + n * rough);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

// ---------- Leaf cards ------------------------------------------------------
let leafTex = null;
function getLeafTexture() {
  if (leafTex) return leafTex;
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const rnd = mulberry32(77);
  // a loose cluster of pointed leaves, brighter toward the tips
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * S * 0.26;
    const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
    const len = S * (0.2 + rnd() * 0.12), w = len * 0.42;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + (rnd() - 0.5) * 0.8);
    const g = ctx.createLinearGradient(-len / 2, 0, len / 2, 0);
    const v = 170 + Math.floor(rnd() * 70);
    g.addColorStop(0, `rgb(${v - 50},${v - 50},${v - 50})`); g.addColorStop(1, `rgb(${v},${v},${v})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-len / 2, 0);
    ctx.quadraticCurveTo(0, -w, len / 2, 0);
    ctx.quadraticCurveTo(0, w, -len / 2, 0);
    ctx.fill();
    ctx.restore();
  }
  leafTex = new THREE.CanvasTexture(cv);
  leafTex.colorSpace = THREE.SRGBColorSpace;
  return leafTex;
}

// Scatter leaf cards over a canopy so the silhouette breaks into leaves.
// Card normals come from the canopy center so the whole crown shades as one
// soft volume.
function leafCards(rnd, blobs, center, count, dark, light) {
  const pos = [], nrm = [], uv = [], col = [], sway = [];
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  for (let k = 0; k < count; k++) {
    const b = blobs[Math.floor(rnd() * blobs.length)];
    // random point on the blob's surface
    const dir = new THREE.Vector3(rnd() - 0.5, rnd() - 0.35, rnd() - 0.5).normalize();
    const p = b.c.clone().addScaledVector(dir, b.r * (0.7 + rnd() * 0.3));
    const n = p.clone().sub(center).normalize();
    const size = 0.45 + rnd() * 0.35;
    // card plane: roughly facing outward, spun randomly around the normal
    const t1 = new THREE.Vector3().crossVectors(n, Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
    const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
    const ang = rnd() * Math.PI * 2;
    const ax = t1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(t2, Math.sin(ang)).multiplyScalar(size);
    const ay = t1.clone().multiplyScalar(-Math.sin(ang)).addScaledVector(t2, Math.cos(ang)).multiplyScalar(size);
    // tilt the card a little so it isn't perfectly flat to the surface
    const tilt = n.clone().multiplyScalar((rnd() - 0.5) * size * 0.8);
    const corners = [
      p.clone().sub(ax).sub(ay).sub(tilt), p.clone().add(ax).sub(ay).sub(tilt),
      p.clone().add(ax).add(ay).add(tilt), p.clone().sub(ax).add(ay).add(tilt),
    ];
    const t = Math.min(1, Math.max(0, (p.y - center.y) / 2.4 + 0.5));
    c.copy(dark).lerp(light, t * 0.85 + rnd() * 0.15);
    const idx = [0, 1, 2, 0, 2, 3];
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const i of idx) {
      const q = corners[i];
      pos.push(q.x, q.y, q.z);
      nrm.push(n.x, n.y, n.z);
      uv.push(uvs[i][0], uvs[i][1]);
      col.push(c.r, c.g, c.b);
      sway.push(Math.max(0, q.y - 1.5) * 0.35);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  return g;
}

// ---------- Broadleaf tree -------------------------------------------------
function makeBroadleaf(rnd) {
  const trunkParts = [];
  const h = 2.6 + rnd() * 1.0;
  const lean = (rnd() - 0.5) * 0.25;
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.3, 0),
    new THREE.Vector3(lean * 0.3, h * 0.4, 0.05),
    new THREE.Vector3(lean, h * 0.8, -0.05),
    new THREE.Vector3(lean * 1.3, h, 0),
  ]);
  const trunk = new THREE.TubeGeometry(trunkCurve, 12, 0.27, 8, false);
  taperTube(trunk, 12, 8, 0.32, 0.55);
  trunkParts.push(trunk);
  // a few branches
  const leaves = [];
  const top = trunkCurve.getPoint(1);
  const nb = 3 + Math.floor(rnd() * 2);
  const clusterCenters = [];
  for (let b = 0; b < nb; b++) {
    const a = (b / nb) * Math.PI * 2 + rnd();
    const start = trunkCurve.getPoint(0.65 + rnd() * 0.25);
    const end = start.clone().add(new THREE.Vector3(Math.cos(a) * (1.1 + rnd() * 0.6), 0.9 + rnd() * 0.8, Math.sin(a) * (1.1 + rnd() * 0.6)));
    const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.25, 0));
    const br = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(start, mid, end), 6, 0.09, 6, false);
    taperTube(br, 6, 6, 0.4, 1.0);
    trunkParts.push(br);
    clusterCenters.push(end);
  }
  clusterCenters.push(top.clone().add(new THREE.Vector3(0, 0.7, 0)));
  // Canopy: overlapping blobs. Normals are replaced by "spherical" normals
  // from the canopy center for a soft, painterly volume.
  const canopyCenter = new THREE.Vector3();
  clusterCenters.forEach((c) => canopyCenter.add(c));
  canopyCenter.divideScalar(clusterCenters.length);
  const blobs = [];
  const blobTint = [];
  const blobInfo = [];
  for (const c of clusterCenters) {
    // a core plus a ring of smaller clumps gives a leafy, lumpy silhouette
    const cr = 0.85 + rnd() * 0.25;
    const core = displacedBlob(cr * 0.74, 3, rnd() * 50, 0.28);
    core.translate(c.x, c.y, c.z);
    blobs.push(core); blobTint.push(rnd());
    blobInfo.push({ c: c.clone(), r: cr });
    const n = 6 + Math.floor(rnd() * 4);
    for (let k = 0; k < n; k++) {
      const u = rnd() * Math.PI * 2, w = rnd() * 0.9 - 0.25;
      const d = 0.75 + rnd() * 0.35;
      const r = 0.42 + rnd() * 0.32;
      const g = displacedBlob(r * 0.72, 2, rnd() * 50, 0.32);
      const bc = new THREE.Vector3(c.x + Math.cos(u) * Math.cos(w) * d, c.y + Math.sin(w) * d * 0.8, c.z + Math.sin(u) * Math.cos(w) * d);
      g.translate(bc.x, bc.y, bc.z);
      blobs.push(g); blobTint.push(rnd());
      blobInfo.push({ c: bc, r });
    }
  }
  // remember which blob each vertex came from for per clump tint
  const tintAttr = [];
  blobs.forEach((g, bi) => { for (let i = 0; i < g.attributes.position.count; i++) tintAttr.push(blobTint[bi]); });
  const canopy = mergeGeometries(blobs);
  const p = canopy.attributes.position;
  const nrm = canopy.attributes.normal;
  const colors = new Float32Array(p.count * 3);
  const v = new THREE.Vector3(), sn = new THREE.Vector3(), on = new THREE.Vector3();
  const dark = new THREE.Color('#2f5f22'), light = new THREE.Color('#7fb046'), warm = new THREE.Color('#9cbf4c');
  const col = new THREE.Color();
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const sway = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    sn.copy(v).sub(canopyCenter).normalize();
    on.fromBufferAttribute(nrm, i);
    sn.lerp(on, 0.35).normalize();
    nrm.setXYZ(i, sn.x, sn.y, sn.z);
    // ambient occlusion: darker toward the inside and underside
    const t = (v.y - minY) / (maxY - minY);
    const inner = 1 - Math.min(1, v.distanceTo(canopyCenter) / 2.6);
    const nz = fbm2(v.x * 1.3, v.z * 1.3 + v.y, 3) * 0.5 + 0.5;
    const fine = perlin2(v.x * 6.0 + v.y * 2.0, v.z * 6.0) * 0.5 + 0.5;
    col.copy(dark).lerp(light, smoothstep(0.0, 1.0, t * 0.7 + 0.2 - inner * 0.3 + (fine - 0.5) * 0.35));
    col.lerp(warm, (nz * 0.2 + tintAttr[i] * 0.3) * t);
    col.multiplyScalar((0.9 + tintAttr[i] * 0.18) * 0.72); // the inner mass sits in shade under the leaves
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
    sway[i] = Math.max(0, v.y - 1.5) * 0.35;
  }
  canopy.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  canopy.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));

  const trunkGeo = mergeGeometries(trunkParts);
  const cards = leafCards(rnd, blobInfo, canopyCenter, 560, new THREE.Color('#2e5c20'), new THREE.Color('#8dbb4c'));
  return { trunkGeo, canopy, cards, radius: 0.45 };
}

// Shrinks a TubeGeometry's radius along its length.
function taperTube(geo, tubular, radial, endScale, rootFlare) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  // TubeGeometry stores rings of (radial+1) vertices; recompute center per ring
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const center = new THREE.Vector3();
    for (let j = 0; j <= radial; j++) center.add(v.fromBufferAttribute(p, i * (radial + 1) + j));
    center.divideScalar(radial + 1);
    let s = 1 + (endScale - 1) * t;
    s *= 1 + rootFlare * Math.pow(Math.max(0, 1 - t * 4), 2);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(p, k).sub(center).multiplyScalar(s).add(center);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
}

// ---------- Palm tree --------------------------------------------------------
function makePalm(rnd) {
  const h = 4.6 + rnd() * 2.2;
  const bendDir = rnd() * Math.PI * 2;
  const bend = 0.9 + rnd() * 1.4;
  const dx = Math.cos(bendDir), dz = Math.sin(bendDir);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.3, 0),
    new THREE.Vector3(dx * bend * 0.15, h * 0.35, dz * bend * 0.15),
    new THREE.Vector3(dx * bend * 0.55, h * 0.72, dz * bend * 0.55),
    new THREE.Vector3(dx * bend, h, dz * bend),
  ]);
  const TUB = 40, RAD = 10;
  const trunk = new THREE.TubeGeometry(curve, TUB, 0.2, RAD, false);
  // taper plus ring ridges of the palm bark
  const p = trunk.attributes.position;
  const v = new THREE.Vector3();
  const tcol = new Float32Array(p.count * 3);
  const barkA = new THREE.Color('#8b6b4a'), barkB = new THREE.Color('#5e4630'), barkTop = new THREE.Color('#6b7a3a');
  const c = new THREE.Color();
  for (let i = 0; i <= TUB; i++) {
    const t = i / TUB;
    const center = curve.getPoint(t);
    const ring = Math.pow(Math.abs(Math.sin(t * h * 4.2)), 3);
    const s = (1.25 - 0.45 * t) * (1 + 0.6 * Math.pow(Math.max(0, 1 - t * 6), 2)) * (1 - ring * 0.14);
    for (let j = 0; j <= RAD; j++) {
      const k = i * (RAD + 1) + j;
      v.fromBufferAttribute(p, k).sub(center).multiplyScalar(s).add(center);
      p.setXYZ(k, v.x, v.y, v.z);
      c.copy(barkA).lerp(barkB, ring * 0.8 + (perlin2(j * 0.7, i * 0.3) * 0.5 + 0.5) * 0.2);
      c.lerp(barkTop, smoothstep(0.85, 1.0, t) * 0.6);
      tcol[k * 3] = c.r; tcol[k * 3 + 1] = c.g; tcol[k * 3 + 2] = c.b;
    }
  }
  trunk.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  trunk.computeVertexNormals();

  const top = curve.getPoint(1);
  // Fronds: a spine that arches out and droops, with paired leaflets.
  const pos = [], col = [], sway = [];
  const green1 = new THREE.Color('#4f8f2c'), green2 = new THREE.Color('#9ac24a'), brown = new THREE.Color('#9a8a4a');
  const nf = 11 + Math.floor(rnd() * 4);
  for (let f = 0; f < nf; f++) {
    const a = (f / nf) * Math.PI * 2 + rnd() * 0.3;
    const len = 2.6 + rnd() * 1.1;
    const up = 0.55 + rnd() * 0.6 - (f % 3 === 0 ? 0.5 : 0);
    const droop = 1.5 + rnd() * 0.8;
    const old = rnd() < 0.15; // a few older brownish fronds
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const spine = [];
    const SEG = 16;
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG;
      const pt = top.clone()
        .addScaledVector(dir, t * len)
        .add(new THREE.Vector3(0, up * t * 1.6 - droop * t * t * 1.2, 0));
      spine.push(pt);
    }
    for (let s = 0; s < SEG; s++) {
      const t = s / SEG;
      const a0 = spine[s], a1 = spine[s + 1];
      const leafLen = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.95 + 0.1;
      for (const sgn of [-1, 1]) {
        const tip = a0.clone()
          .addScaledVector(side, sgn * leafLen)
          .addScaledVector(dir, leafLen * 0.35)
          .add(new THREE.Vector3(0, -leafLen * 0.55, 0));
        // leaflet as a thin triangle pair
        const mid = a0.clone().lerp(a1, 0.5);
        pos.push(a0.x, a0.y, a0.z, a1.x, a1.y, a1.z, tip.x, tip.y, tip.z);
        pos.push(mid.x, mid.y + 0.01, mid.z, a1.x, a1.y, a1.z, tip.x, tip.y - 0.02, tip.z);
        const base = old ? brown : green1;
        const cc = base.clone().lerp(green2, 0.35 + t * 0.4 + rnd() * 0.15);
        const tipC = cc.clone().multiplyScalar(0.8);
        for (let q = 0; q < 2; q++) {
          col.push(cc.r * 0.8, cc.g * 0.8, cc.b * 0.8, cc.r, cc.g, cc.b, tipC.r, tipC.g, tipC.b);
        }
        const sw0 = t * len * 0.25;
        sway.push(sw0, sw0, sw0 + 0.3, sw0, sw0, sw0 + 0.3);
      }
    }
  }
  const fronds = new THREE.BufferGeometry();
  fronds.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fronds.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  fronds.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  fronds.computeVertexNormals();
  // Point normals mostly up so double sided leaves light evenly.
  const nn = fronds.attributes.normal;
  for (let i = 0; i < nn.count; i++) {
    v.fromBufferAttribute(nn, i);
    if (v.y < 0) v.negate();
    v.lerp(new THREE.Vector3(0, 1, 0), 0.5).normalize();
    nn.setXYZ(i, v.x, v.y, v.z);
  }
  // coconuts
  const nuts = [];
  for (let k = 0; k < 3 + Math.floor(rnd() * 3); k++) {
    const g = new THREE.SphereGeometry(0.17, 10, 8);
    const a = rnd() * Math.PI * 2;
    g.translate(top.x + Math.cos(a) * 0.22, top.y - 0.2 - rnd() * 0.12, top.z + Math.sin(a) * 0.22);
    nuts.push(g);
  }
  return { trunk, fronds, nuts: mergeGeometries(nuts), radius: 0.35 };
}

// ---------- Rocks ------------------------------------------------------------
function makeRock(rnd, size) {
  const g = displacedBlob(size, 3, rnd() * 100, 0.3);
  g.scale(1, 0.55 + rnd() * 0.3, 0.8 + rnd() * 0.4);
  const p = g.attributes.position;
  // smooth, weathered boulder: weld the vertices so normals are shared
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const ng = mergeVertices(g, 1e-3);
  ng.computeVertexNormals();
  const n = ng.attributes.normal, pp = ng.attributes.position;
  const colors = new Float32Array(pp.count * 3);
  const stone = new THREE.Color('#8c8a83'), stoneD = new THREE.Color('#5d5b57'), moss = new THREE.Color('#6d8f3a');
  const c = new THREE.Color();
  for (let i = 0; i < pp.count; i++) {
    const ny = n.getY(i);
    const nz = perlin2(pp.getX(i) * 2.0, pp.getZ(i) * 2.0 + pp.getY(i));
    c.copy(stoneD).lerp(stone, 0.5 + nz * 0.4 + ny * 0.2);
    c.lerp(moss, smoothstep(0.55, 0.9, ny + nz * 0.2) * 0.75);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  ng.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  void p;
  return ng;
}

// ---------- Grass -------------------------------------------------------------
function makeGrass(terrain, count, rnd) {
  // One blade: a slightly curved tapered strip.
  const blade = new THREE.BufferGeometry();
  const bp = [], bs = [], bu = [];
  const SEG = 4;
  for (let s = 0; s <= SEG; s++) {
    const t = s / SEG;
    const w = 0.055 * (1 - t * 0.9);
    const bendZ = t * t * 0.12;
    bp.push(-w, t, bendZ, w, t, bendZ);
    bs.push(t * t, t * t);
    bu.push(0, t, 1, t);
  }
  const idx = [];
  for (let s = 0; s < SEG; s++) { const a = s * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  blade.setIndex(idx);
  blade.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  blade.setAttribute('aSway', new THREE.Float32BufferAttribute(bs, 1));
  blade.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2));
  // normals point up so blades pick up ground-like lighting (no black backs)
  const nrm = new Float32Array(bp.length);
  for (let i = 0; i < nrm.length; i += 3) { nrm[i] = 0; nrm[i + 1] = 1; nrm[i + 2] = 0.25; }
  blade.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));

  const mat = addWind(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, vertexColors: false }), { amount: 0.22, useAttr: true, freq: 1.3 });
  // darken blade bases so they melt into the ground
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh) => {
    prev(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.8, 1.12, smoothstep(0.0, 1.0, vH));')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
  };
  const mesh = new THREE.InstancedMesh(blade, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pv = new THREE.Vector3();
  const e = new THREE.Euler();
  const ca = new THREE.Color('#5c9632'), cb = new THREE.Color('#a4c95c'), cdry = new THREE.Color('#b5b263');
  const c = new THREE.Color();
  let placed = 0, tries = 0;
  while (placed < count && tries < count * 8) {
    tries++;
    const x = (rnd() - 0.5) * 46, z = (rnd() - 0.5) * 46;
    const h = terrain.heightAt(x, z);
    if (h < 0.62) continue;
    const rc = Math.hypot(x, z) + fbm2(x * 0.3, z * 0.3, 3) * 2.2;
    const clump = smoothstep(0.45, 0.75, fbm2(x * 0.22 + 5, z * 0.22, 3) * 0.5 + 0.5);
    const density = smoothstep(4.5, 8.5, rc) * (0.25 + 0.75 * clump);
    if (rnd() > density) continue;
    const tall = 0.13 + rnd() * 0.17 + smoothstep(0.75, 0.6, h) * 0.12 + clump * 0.12;
    pv.set(x, h - 0.02, z);
    e.set((rnd() - 0.5) * 0.4, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.4);
    q.setFromEuler(e);
    s.set(1 + rnd() * 0.6, tall, 1);
    m.compose(pv, q, s);
    mesh.setMatrixAt(placed, m);
    const dry = smoothstep(0.55, 0.8, fbm2(x * 0.05 - 7, z * 0.05 + 3, 3) * 0.5 + 0.5);
    c.copy(ca).lerp(cb, rnd() * 0.7 + 0.15).lerp(cdry, dry * 0.5);
    mesh.setColorAt(placed, c);
    placed++;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  // drawn after the smash pit and hidden inside it
  mesh.renderOrder = 13;
  Object.assign(mat, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.KeepStencilOp });
  return mesh;
}

// Small flowers and pebbles that break up the grass.
function makeFlowers(terrain, count, rnd) {
  const g = new THREE.IcosahedronGeometry(0.035, 1);
  g.scale(1, 0.5, 1);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  const mesh = new THREE.InstancedMesh(g, mat, count);
  const m = new THREE.Matrix4();
  const colors = ['#ffffff', '#ffe066', '#ff9ec7', '#f5f5ff'].map((x) => new THREE.Color(x));
  let k = 0, tries = 0;
  while (k < count && tries < count * 20) {
    tries++;
    const x = (rnd() - 0.5) * 44, z = (rnd() - 0.5) * 44;
    const h = terrain.heightAt(x, z);
    if (h < 0.75 || Math.hypot(x, z) < 6) continue;
    if (fbm2(x * 0.2 + 30, z * 0.2, 2) < 0.1) continue;
    m.makeTranslation(x, h + 0.1 + rnd() * 0.06, z);
    mesh.setMatrixAt(k, m);
    mesh.setColorAt(k, colors[Math.floor(rnd() * colors.length)]);
    k++;
  }
  mesh.count = k;
  mesh.renderOrder = 13;
  Object.assign(mat, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.KeepStencilOp });
  return mesh;
}

export function createFoliage(terrain, quality = 'high') {
  const rnd = mulberry32(2024);
  const group = new THREE.Group();
  const colliders = [];

  const barkMat = new THREE.MeshStandardMaterial({ color: '#6b4f36', roughness: 0.95 });
  const leafMat = addWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { amount: 0.06, useAttr: true, freq: 0.8 });
  const cardMat = addWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, map: getLeafTexture(), alphaTest: 0.45, side: THREE.DoubleSide }), { amount: 0.06, useAttr: true, freq: 0.8 });
  // leaf cards keep the canopy's soft volume normal on both faces
  const prevCard = cardMat.onBeforeCompile;
  cardMat.onBeforeCompile = (sh) => { prevCard(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);'); };
  cardMat.shadowSide = THREE.DoubleSide;
  const palmTrunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const frondMat = addWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), { amount: 0.09, useAttr: true, freq: 1.1 });
  const nutMat = new THREE.MeshStandardMaterial({ color: '#5a4126', roughness: 0.7 });
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });

  const shadowed = (mesh) => { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; };

  // Broadleaf trees on the plateau rim, kept to the back and sides of the
  // default camera so they frame the fight instead of hiding it.
  const broadAngles = [-2.45, -1.95, -1.2, -0.55, 2.9, 0.15];
  for (const a0 of broadAngles) {
    const a = a0 + (rnd() - 0.5) * 0.15;
    const r = 13.8 + rnd() * 1.8;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (terrain.heightAt(x, z) < 0.8) continue;
    const t = makeBroadleaf(rnd);
    const tree = new THREE.Group();
    tree.add(shadowed(new THREE.Mesh(t.trunkGeo, barkMat)));
    tree.add(shadowed(new THREE.Mesh(t.canopy, leafMat)));
    const cards = new THREE.Mesh(t.cards, cardMat);
    cards.castShadow = true; cards.receiveShadow = true;
    tree.add(cards);
    tree.position.set(x, terrain.heightAt(x, z), z);
    tree.rotation.y = rnd() * Math.PI * 2;
    const sc = 0.95 + rnd() * 0.3;
    tree.scale.setScalar(sc);
    group.add(tree);
    colliders.push({ x, z, r: t.radius * sc + 0.1 });
  }

  // Palms on the beach ring, leaning out toward the sea.
  for (let i = 0; i < 13; i++) {
    let x, z, h, tries = 0;
    do {
      const a = rnd() * Math.PI * 2;
      const r = 16 + rnd() * 4;
      x = Math.cos(a) * r; z = Math.sin(a) * r;
      h = terrain.heightAt(x, z);
      tries++;
      // avoid the near (camera) side
    } while ((h < 0.22 || h > 0.75 || z > 9 || colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 3.2)) && tries < 60);
    if (tries >= 60) continue;
    const p = makePalm(rnd);
    const palm = new THREE.Group();
    palm.add(shadowed(new THREE.Mesh(p.trunk, palmTrunkMat)));
    const fr = new THREE.Mesh(p.fronds, frondMat);
    fr.castShadow = true; fr.receiveShadow = true;
    palm.add(fr);
    palm.add(shadowed(new THREE.Mesh(p.nuts, nutMat)));
    palm.position.set(x, h, z);
    // lean the bend away from the island center
    palm.rotation.y = -Math.atan2(z, x) + (rnd() - 0.5) * 1.2;
    const sc = 0.85 + rnd() * 0.3;
    palm.scale.setScalar(sc);
    group.add(palm);
    colliders.push({ x, z, r: p.radius * sc });
  }

  // Rocks: a few big ones as cover plus scattered small ones.
  const rockSpots = [];
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const big = i < 5;
    const r = big ? 10.5 + rnd() * 3.5 : 7 + rnd() * 13;
    rockSpots.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, s: big ? 0.9 + rnd() * 0.5 : 0.18 + rnd() * 0.35, big });
  }
  for (const rs of rockSpots) {
    const h = terrain.heightAt(rs.x, rs.z);
    if (h < -0.6) continue;
    if (rs.big && rs.z > 6) continue;
    const g = makeRock(rnd, rs.s);
    const m = shadowed(new THREE.Mesh(g, rockMat));
    m.position.set(rs.x, h - rs.s * 0.2, rs.z);
    m.rotation.y = rnd() * Math.PI;
    group.add(m);
    if (rs.big) colliders.push({ x: rs.x, z: rs.z, r: rs.s * 0.95 });
  }

  group.add(makeGrass(terrain, quality === 'high' ? 16000 : quality === 'medium' ? 10000 : 6000, rnd));
  group.add(makeFlowers(terrain, 260, rnd));

  group.update = (t) => { wind.value = t; };
  return { group, colliders };
}
