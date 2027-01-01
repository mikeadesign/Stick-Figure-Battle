import * as THREE from 'three';

// Soft round tubes that can bend into any curve. Each tube is a row of points
// with a radius at every point, and the skin is rebuilt around them whenever
// they move. One Tubes holds several of them so they draw in a single call.
export class Tubes {
  constructor(count, points, sides = 8) {
    this.count = count; this.points = points; this.sides = sides;
    const verts = count * points * sides;
    this.pos = new Float32Array(verts * 3);
    this.normal = new Float32Array(verts * 3);
    const along = new Float32Array(verts), strand = new Float32Array(verts);
    const idx = [];
    for (let k = 0; k < count; k++) for (let j = 0; j < points; j++) for (let s = 0; s < sides; s++) {
      const v = (k * points + j) * sides + s;
      along[v] = j / (points - 1); strand[v] = k;
      if (j < points - 1) {
        const r = (k * points + j) * sides + (s + 1) % sides;
        idx.push(v, v + sides, r, r, v + sides, r + sides);
      }
    }
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.normal, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
    g.setAttribute('aStrand', new THREE.BufferAttribute(strand, 1));
    g.setIndex(idx);
  }

  // Wrap tube k around its points: x, y, z for each one in `pts`, from `offset`.
  // radius(t) gives the thickness, t running from 0 at the start to 1 at the end.
  shape(k, pts, offset, radius) {
    const { points: P, sides: S, pos, normal } = this;
    // n and b span the cross section. n is carried from ring to ring, so the
    // skin never twists.
    let nx = 0, ny = 0, nz = 0;
    for (let j = 0; j < P; j++) {
      const a = offset + Math.max(0, j - 1) * 3, c = offset + Math.min(P - 1, j + 1) * 3, o = offset + j * 3;
      let tx = pts[c] - pts[a], ty = pts[c + 1] - pts[a + 1], tz = pts[c + 2] - pts[a + 2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      if (j === 0) { if (Math.abs(tx) < 0.8) nx = 1; else nz = 1; }
      const d = nx * tx + ny * ty + nz * tz;
      nx -= d * tx; ny -= d * ty; nz -= d * tz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      const r = radius(j / (P - 1));
      for (let s = 0; s < S; s++) {
        const an = -(s / S) * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an);
        const v = ((k * P + j) * S + s) * 3;
        const x = nx * cs + bx * sn, y = ny * cs + by * sn, z = nz * cs + bz * sn;
        normal[v] = x; normal[v + 1] = y; normal[v + 2] = z;
        pos[v] = pts[o] + x * r; pos[v + 1] = pts[o + 1] + y * r; pos[v + 2] = pts[o + 2] + z * r;
      }
    }
  }

  // call once after shaping
  commit() {
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
  }
}
