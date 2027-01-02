import * as THREE from 'three';
import { Tubes } from '../util/tube.js';

// The mystery fighter's hooded cloak: plain, heavy, dark cloth. Nothing about it
// glows or shows through, so he never looks like the Reaper. The hood belongs to
// his head and the cloak to his shoulders, so his neck shows between them when it
// stretches. Only a look: nothing in the game reads any of it.

const CHARCOAL = new THREE.Color('#414943');
const DEEP = '#0e100f'; // inside the hood, so his face stands out
const LINING = '#3d473f'; // inside the cloak, light enough to see his black arms and legs against
const EDGE = new THREE.Color('#587a45');

// Joins a grid of points, saved row after row, into a sheet.
function sheet(cols, rows) {
  const idx = [];
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = r * cols + c, b = a + cols;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cols * rows * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cols * rows * 3), 3));
  geo.setIndex(idx);
  return geo;
}

// Two meshes on one sheet: lit cloth outside, a plain lining inside.
function cloth(geo, lining) {
  const group = new THREE.Group();
  const out = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.BackSide }));
  out.castShadow = true;
  group.add(out, new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: lining, side: THREE.FrontSide })));
  for (const m of group.children) m.frustumCulled = false;
  return group;
}

// A soft hood around the head, open in front. It is built from arches that run
// from one side of the chin over the top to the other, the first one around the
// face and each next one farther back, until the two sides meet behind his head.
export function makeHood() {
  const cols = 33, rows = 14, geo = sheet(cols, rows);
  const pos = geo.attributes.position, col = geo.attributes.color, c = new THREE.Color();
  const rim = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
    const back = (r / (rows - 1)) * Math.PI / 2, round = Math.cos(back) ** 0.7, s = Math.sin(back);
    const a = (i / (cols - 1) * 2 - 1) * 2.55, top = Math.cos(a), low = Math.max(0, -top);
    // the sides hang straighter and wider than the head, like cloth does
    const fold = 0.014 * Math.sin(a * 6.5 + s * 5) * s;
    const x = Math.sin(a) * (0.45 + 0.1 * low) * (1 + 0.3 * low) * round;
    // a soft peak on top that slumps toward the back, and a back that hangs to his collar
    const peak = Math.max(0, top) ** 5;
    const y = 0.1 + (top > 0 ? 0.53 * top * round + 0.09 * peak * (1 - s) + 0.1 * s * s : (0.5 + 0.06 * s) * top);
    const z = 0.17 + 0.09 * Math.max(0, top) - (0.66 + 0.16 * peak - 0.14 * low) * s;
    const k = r * cols + i;
    pos.setXYZ(k, x * (1 + fold), y + fold, z);
    c.copy(CHARCOAL).lerp(EDGE, r === 0 ? 0.6 : 0);
    col.setXYZ(k, c.r, c.g, c.b);
    if (r === 0) rim.push(new THREE.Vector3(x, y, z));
  }
  geo.computeVertexNormals();
  const hood = cloth(geo, DEEP);
  // a rolled hem around the opening
  hood.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim), 48, 0.02, 6), new THREE.MeshStandardMaterial({ color: EDGE, roughness: 0.95 })));
  return hood;
}

const COLS = 25, ROWS = 14, LONG = 0.98;
const AROUND = 1.7; // how far it goes around each side, from the middle of his back

const _p = new THREE.Vector3(), _down = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Cloak {
  constructor() {
    this.t = 0;
    this.ready = false;
    this.geo = sheet(COLS, ROWS);
    this.pts = this.geo.attributes.position.array;
    const col = this.geo.attributes.color, c = new THREE.Color();
    for (let r = 0; r < ROWS; r++) for (let i = 0; i < COLS; i++) {
      const edge = r === ROWS - 1 || i === 0 || i === COLS - 1;
      c.copy(CHARCOAL).lerp(EDGE, edge ? 0.6 : 0);
      col.setXYZ(r * COLS + i, c.r, c.g, c.b);
    }
    this.object = cloth(this.geo, LINING);
    this.hem = new Tubes(1, COLS, 5);
    this.hemPts = new Float32Array(COLS * 3);
    const hem = new THREE.Mesh(this.hem.geometry, new THREE.MeshStandardMaterial({ color: EDGE, roughness: 0.95 }));
    hem.frustumCulled = false;
    this.object.add(hem);
  }

  // Runs after the body is posed. The menu portraits have no terrain.
  update(rig, dt, terrain) {
    this.t += dt;
    const { pts, t } = this, scale = rig.root.scale.y;
    _m.copy(rig.spine.matrixWorld);
    // a respawn or any other jump across the island starts it fresh
    _p.set(0, 0.6, 0).applyMatrix4(_m);
    if (this.last && this.last.distanceTo(_p) > 3) this.ready = false;
    (this.last ||= new THREE.Vector3()).copy(_p);
    const yaw = rig.root.rotation.y, sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (let i = 0; i < COLS; i++) {
      const spread = (i / (COLS - 1)) * 2 - 1, turn = spread * AROUND;
      const sx = Math.sin(turn), sz = -Math.cos(turn);
      let wasX = 0, wasY = 0, wasZ = 0;
      for (let r = 0; r < ROWS; r++) {
        const v = r / (ROWS - 1), o = (r * COLS + i) * 3, len = v * LONG;
        // snug at the neck, over the shoulders, then out in folds
        const fold = Math.cos(turn * 6) * 0.045 * v;
        const sway = (Math.sin(t * 1.8 + spread * 2.2 - v * 2.4) * 0.07 + Math.sin(t * 2.9 + spread * 4 - v * 4) * 0.025) * v;
        const wide = 0.11 + 0.13 * Math.min(1, v * 5) + 0.14 * v + fold;
        const x = sx * wide + sway, z = sz * (wide + 0.12 * v) + sway * 0.5, top = 0.64;
        // follows his back when he leans, and hangs down a little of its own accord
        _p.set(x, top - len, z).applyMatrix4(_m);
        _down.set(0, top, 0).applyMatrix4(_m);
        const hx = _down.x + (x * cos + z * sin) * scale, hy = _down.y - len * scale, hz = _down.z + (-x * sin + z * cos) * scale;
        const own = 0.3 * v;
        _p.set(_p.x + (hx - _p.x) * own, _p.y + (hy - _p.y) * own, _p.z + (hz - _p.z) * own);
        // the hem answers last, so it trails behind him
        const k = this.ready && r > 1 ? 1 - Math.exp(-(26 - 18 * v) * dt) : 1;
        let px = pts[o] + (_p.x - pts[o]) * k, py = pts[o + 1] + (_p.y - pts[o + 1]) * k, pz = pts[o + 2] + (_p.z - pts[o + 2]) * k;
        if (r > 1) {
          // cloth doesn't stretch
          const dx = px - wasX, dy = py - wasY, dz = pz - wasZ;
          const f = Math.min(1, 1.15 * LONG * scale / (ROWS - 1) / (Math.hypot(dx, dy, dz) || 1));
          px = wasX + dx * f; py = wasY + dy * f; pz = wasZ + dz * f;
        }
        if (terrain) py = Math.max(py, terrain.heightAt(px, pz) + 0.05);
        pts[o] = wasX = px; pts[o + 1] = wasY = py; pts[o + 2] = wasZ = pz;
      }
    }
    this.ready = true;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.hemPts.set(pts.subarray((ROWS - 1) * COLS * 3));
    this.hem.shape(0, this.hemPts, 0, () => 0.018 * scale);
    this.hem.commit();
  }
}
