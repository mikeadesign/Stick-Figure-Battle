import * as THREE from 'three';
import { Tubes } from '../util/tube.js';
import { smoothstep } from '../util/noise.js';

// The Reaper's ghostly cape. Nine tentacles hang from his shoulders, joined by
// a thin veil near the top. Swing Shield pulls the same tentacles forward and
// weaves them into a wall, then lets them fall back. Only a look: what the
// shield blocks, and for how long, is in TentacleShield.

const STRANDS = 9, POINTS = 28, SIDES = 7;
const VEIL_COLS = 4, VEIL_ROWS = 7;
const WALL_RADIUS = 1.25;

// How each tentacle joins the wall. Three on each side sweep around him at
// their own height and run on past the middle. The three from his back go over
// his shoulders and hang down in front, so the two sets cross.
const ROUTES = [
  { side: -1, y: 0.3 }, { side: -1, y: 0.95 }, { side: -1, y: 1.6 },
  { over: -0.8, by: -0.42 }, { over: 0, by: 0.42 }, { over: 0.8, by: 0.5 },
  { side: 1, y: 1.28 }, { side: 1, y: 0.62 }, { side: 1, y: 1.9 },
];
const LENGTHS = [1.15, 1.42, 1.26, 1.52, 1.36, 1.55, 1.24, 1.46, 1.18];

const vertexShader = `
  attribute float aAlong; attribute float aStrand;
  varying float vAlong; varying float vStrand; varying vec3 vN; varying vec3 vView;
  void main(){
    vAlong = aAlong; vStrand = aStrand;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalMatrix * normal; vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const fragmentShader = (alpha) => `
  uniform vec3 uDeep, uGlow; uniform float uT, uShield;
  varying float vAlong; varying float vStrand; varying vec3 vN; varying vec3 vView;
  void main(){
    float facing = abs(dot(normalize(vN), normalize(vView)));
    float a, glow;
    ${alpha}
    // a slow pulse of light runs down the cape
    glow += 0.16 * pow(0.5 + 0.5 * sin(vAlong * 7.0 - uT * 2.6 + vStrand * 1.9), 3.0);
    gl_FragColor = vec4(mix(uDeep, uGlow, clamp(glow, 0.0, 1.0)), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
// tentacles fade out at their edges and get lighter and thinner to the tip
const STRAND_ALPHA = `
    a = smoothstep(0.02, 0.6, facing) * mix(0.88, 0.55, vAlong * vAlong * (1.0 - uShield));
    glow = (1.0 - smoothstep(0.1, 0.8, facing)) * 0.75 + smoothstep(0.55, 1.0, vAlong) * 0.45;`;
const VEIL_ALPHA = `
    a = 0.6 * (1.0 - smoothstep(0.25, 1.0, vAlong)) * (1.0 - smoothstep(0.0, 0.5, uShield));
    glow = (1.0 - facing) * 0.25 + vAlong * 0.3;`;

const _root = new THREE.Vector3(), _m = new THREE.Matrix4();

export class TentacleCape {
  constructor() {
    this.t = 0;
    this.shield = 0;      // 0 hanging, 1 woven into the wall. TentacleShield sets it.
    this.ready = false;
    this.hang = new Float32Array(STRANDS * POINTS * 3);   // the cape as cloth
    this.drawn = new Float32Array(STRANDS * POINTS * 3);  // where it is drawn
    this.wall = new Float32Array(3);
    this.uniforms = {
      uDeep: { value: new THREE.Color('#34105e') }, uGlow: { value: new THREE.Color('#b27dff') },
      uT: { value: 0 }, uShield: { value: 0 },
    };
    const mat = (alpha, side) => new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader: fragmentShader(alpha), transparent: true, depthWrite: false, side });
    this.tubes = new Tubes(STRANDS, POINTS, SIDES);
    this.object = new THREE.Group();
    this.veil = this.makeVeil();
    for (const [geo, material] of [[this.veil, mat(VEIL_ALPHA, THREE.DoubleSide)], [this.tubes.geometry, mat(STRAND_ALPHA, THREE.FrontSide)]]) {
      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 21;
      this.object.add(mesh);
    }
  }

  // The veil fills the gaps between neighbors and ends in an arch in each gap,
  // so the cape splits into strands lower down.
  makeVeil() {
    const perGap = (VEIL_COLS + 1) * VEIL_ROWS, count = (STRANDS - 1) * perGap;
    const along = new Float32Array(count), strand = new Float32Array(count), idx = [];
    for (let g = 0; g < STRANDS - 1; g++) for (let c = 0; c <= VEIL_COLS; c++) for (let r = 0; r < VEIL_ROWS; r++) {
      const v = g * perGap + c * VEIL_ROWS + r;
      along[v] = r / (VEIL_ROWS - 1); strand[v] = g + c / VEIL_COLS;
      if (c < VEIL_COLS && r < VEIL_ROWS - 1) idx.push(v, v + 1, v + VEIL_ROWS, v + 1, v + VEIL_ROWS + 1, v + VEIL_ROWS);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
    geo.setAttribute('aStrand', new THREE.BufferAttribute(strand, 1));
    geo.setIndex(idx);
    return geo;
  }

  // Runs after the body is posed. Without a terrain (the menu portraits) there
  // is no ground to stay above.
  update(rig, dt, terrain) {
    this.t += dt;
    this.uniforms.uT.value = this.t;
    this.uniforms.uShield.value = this.shield;
    const { hang, drawn, t } = this;
    const scale = rig.root.scale.y, yaw = rig.root.rotation.y;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const { x: px, y: py, z: pz } = rig.root.position;
    _m.copy(rig.spine.matrixWorld);
    for (let i = 0; i < STRANDS; i++) {
      // the top edge wraps around the back of his neck from shoulder to shoulder
      const spread = (i / (STRANDS - 1)) * 2 - 1, turn = spread * 1.75;
      _root.set(Math.sin(turn) * 0.19, 0.56 - Math.abs(spread) * 0.05, 0.03 - Math.cos(turn) * 0.12).applyMatrix4(_m);
      const o = i * POINTS * 3, seg = LENGTHS[i] * scale / (POINTS - 1);
      // a respawn or any other jump across the island starts the cape fresh
      if (i === 0 && Math.hypot(_root.x - hang[0], _root.y - hang[1], _root.z - hang[2]) > 3) this.ready = false;
      hang[o] = _root.x; hang[o + 1] = _root.y; hang[o + 2] = _root.z;
      for (let j = 1; j < POINTS; j++) {
        const v = j / (POINTS - 1), p = o + j * 3, len = v * LENGTHS[i] * scale;
        // the shape it wants: down and back, spread wide, tips curling up
        const sway = Math.sin(t * 1.9 + i * 1.3 - v * 3.2) * 0.2 * v + Math.sin(t * 3.1 + i * 2.1 - v * 6) * 0.06 * v;
        const lx = spread * (0.1 + len * 0.36) + sway;
        const lz = -len * 0.36 - v * v * v * 0.22 + Math.sin(t * 2.3 + i * 0.9 - v * 4) * 0.08 * v;
        const wx = _root.x + lx * cos + lz * sin, wz = _root.z - lx * sin + lz * cos;
        const wy = _root.y - len * 0.9 + v * v * v * v * 0.2;
        // the tips answer last, so the cape streams behind him when he moves
        const follow = this.ready ? 1 - Math.exp(-(22 - 16 * v) * dt) : 1;
        hang[p] += (wx - hang[p]) * follow; hang[p + 1] += (wy - hang[p + 1]) * follow; hang[p + 2] += (wz - hang[p + 2]) * follow;
        // tentacles don't stretch
        const dx = hang[p] - hang[p - 3], dy = hang[p + 1] - hang[p - 2], dz = hang[p + 2] - hang[p - 1];
        const k = seg / (Math.hypot(dx, dy, dz) || 1);
        hang[p] = hang[p - 3] + dx * k; hang[p + 1] = hang[p - 2] + dy * k; hang[p + 2] = hang[p - 1] + dz * k;
      }
      for (let j = 0; j < POINTS; j++) {
        const v = j / (POINTS - 1), p = o + j * 3;
        let x = hang[p], y = hang[p + 1], z = hang[p + 2];
        // the tips lead the way forward, and the rest of the tentacle follows
        const w = smoothstep(0, 1, this.shield * 1.5 - (1 - v) * 0.5);
        if (w > 0 && j > 0) {
          const dx = x - px, dz = z - pz;
          this.toWall(i, v, w, (dx * cos - dz * sin) / scale, (y - py) / scale, (dx * sin + dz * cos) / scale);
          const [lx, ly, lz] = this.wall;
          x = px + (lx * cos + lz * sin) * scale; y = py + ly * scale; z = pz + (-lx * sin + lz * cos) * scale;
        }
        // only the low parts can touch the ground
        if (terrain && y < py + 0.8) y = Math.max(y, terrain.heightAt(x, z) + 0.06);
        drawn[p] = x; drawn[p + 1] = y; drawn[p + 2] = z;
      }
      const thick = (0.066 + 0.095 * smoothstep(0, 1, this.shield)) * scale;
      this.tubes.shape(i, drawn, o, (v) => thick * (0.7 + 0.5 * Math.sin(Math.min(1, v * 1.6) * Math.PI * 0.5)) * Math.sqrt(1 - v * v * 0.97));
    }
    this.ready = true;
    this.tubes.commit();
    this.shapeVeil();
  }

  // Moves one point of tentacle i, given in his own space (+z is forward), to
  // its place in the wall. w is how far along it is, 0 to 1.
  toWall(i, v, w, x, y, z) {
    const route = ROUTES[i], t = this.t, out = this.wall;
    const mix = (a, b) => a + (b - a) * w;
    if (route.side) {
      // around his side: blend the angle, not the position, so it never cuts
      // through him. 0 is straight ahead and behind him is half a turn.
      const s = route.side;
      let from = Math.atan2(x, z) * s;
      if (from < -Math.PI / 2) from += Math.PI * 2;
      const leave = smoothstep(0, 0.42, v);
      const to = 2.5 - 4 * v;
      // pass in front of one hanging tentacle and behind the next
      const weave = Math.cos(to * Math.PI / 0.8) * (i % 2 ? 1 : -1) * 0.15;
      const r = mix(Math.hypot(x, z), 0.2 + (WALL_RADIUS - 0.2 + weave + smoothstep(0.85, 1, v) * 0.14) * leave);
      const a = mix(from, to) * s;
      out[0] = Math.sin(a) * r;
      out[1] = mix(y, 1.45 + (route.y - 1.45) * leave + (Math.sin(a * 3.2 - t * 4.5 + route.y * 1.3) * 0.15 + smoothstep(0.82, 1, v) * 0.22) * leave);
      out[2] = Math.cos(a) * r;
    } else {
      // up past his head, over, and down in front like a curtain
      const fall = smoothstep(0.3, 1, v), forward = smoothstep(0.05, 0.45, v);
      const a = route.over + Math.sin(v * 9 - t * 4 + i * 2) * 0.13 * fall;
      const tx = route.by * smoothstep(0, 0.15, v) * (1 - forward) + Math.sin(a) * WALL_RADIUS * forward;
      const tz = -0.08 + (Math.cos(a) * WALL_RADIUS + 0.08 + smoothstep(0.85, 1, v) * 0.25) * forward;
      const ty = 1.5 + Math.sin(Math.min(1, v / 0.55) * Math.PI) * 0.85 - fall * 1.3;
      out[0] = mix(x, tx) + Math.sin(w * Math.PI) * route.by * 0.6;
      out[1] = mix(y, ty) + Math.sin(w * Math.PI) * 0.8 * v;
      out[2] = mix(z, tz);
    }
  }

  shapeVeil() {
    const { drawn } = this, pos = this.veil.attributes.position;
    let n = 0;
    for (let g = 0; g < STRANDS - 1; g++) for (let c = 0; c <= VEIL_COLS; c++) {
      const u = c / VEIL_COLS, reach = 0.72 - Math.sin(u * Math.PI) * 0.3;
      for (let r = 0; r < VEIL_ROWS; r++) {
        const at = (r / (VEIL_ROWS - 1)) * reach * (POINTS - 1), j = Math.floor(at), f = at - j;
        const a = (g * POINTS + j) * 3, b = a + POINTS * 3;
        for (let k = 0; k < 3; k++) {
          const left = drawn[a + k] + (drawn[a + k + 3] - drawn[a + k]) * f;
          const right = drawn[b + k] + (drawn[b + k + 3] - drawn[b + k]) * f;
          pos.array[n++] = left + (right - left) * u;
        }
      }
    }
    pos.needsUpdate = true;
    this.veil.computeVertexNormals();
  }
}
