import * as THREE from 'three';
import { shared } from '../util/free.js';
import { smoothstep } from '../util/noise.js';

// Chain Flip's chain. It is wrapped around his chest and waist with a length
// hanging down one side. It streams off him in a rising spiral during Backflip
// Quake, goes out in a straight line for Chain Slam, and lies loose around him
// until Chain Slam is ready again. Only a look: the powers don't read any of it.

const linkGeo = shared(new THREE.TorusGeometry(0.085, 0.036, 6, 12));
linkGeo.scale(1, 1.55, 1);
const linkMat = new THREE.MeshStandardMaterial({ color: '#c9d2de', metalness: 0.55, roughness: 0.34, emissive: '#39424f', emissiveIntensity: 0.5 });
const UP = new THREE.Vector3(0, 1, 0);

// A row of chain links laid along any path.
class Links {
  constructor(max) {
    this.mesh = new THREE.InstancedMesh(linkGeo, linkMat, max);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.max = max; this.n = 0;
    this.last = new THREE.Vector3(); this.gone = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.twist = new THREE.Quaternion();
    this.mid = new THREE.Vector3(); this.dir = new THREE.Vector3(); this.size = new THREE.Vector3();
  }
  begin(p) { this.n = 0; this.last.copy(p); }
  // carry on to p, dropping a link every `spacing`
  to(p, spacing, size) {
    for (let d = this.dir.subVectors(p, this.last).length(); d >= spacing && this.n < this.max; d -= spacing) {
      this.dir.subVectors(p, this.last).normalize();
      this.mid.copy(this.last).addScaledVector(this.dir, spacing / 2);
      this.q.setFromUnitVectors(UP, this.dir);
      // every other link is turned on its side, like a real chain
      if (this.n % 2) this.q.multiply(this.twist.setFromAxisAngle(UP, Math.PI / 2));
      this.mesh.setMatrixAt(this.n++, this.m.compose(this.mid, this.q, this.size.setScalar(size)));
      this.last.addScaledVector(this.dir, spacing);
    }
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}

const POINTS = 130;
const LOOPS = 3.5;        // times around him when wrapped
const HANG = 0.84;        // from here to the end, the chain hangs down his side
const HELD = 0.2;         // this much stays on him while the rest is off in a power

export class BodyChain {
  constructor() {
    // set by Chain Flip every frame
    this.ready = 1;         // Chain Slam's cooldown, 0 just used and 1 ready
    this.quake = false;     // in the air for Backflip Quake
    this.away = false;      // out on the ground for Chain Slam

    this.t = 0;
    this.wound = 1;         // how much is wrapped tight. Only 1 when ready.
    this.spiral = 0;        // how far it is paid out behind him in the quake
    this.shown = 1;         // how much of it is on him and not out in a slam
    this.pts = new Float32Array(POINTS * 3);
    this.fresh = true;
    this.links = new Links(130);
    this.object = this.links.mesh;
  }

  // Where the chain leaves his body.
  anchor(rig, out = new THREE.Vector3()) { return rig.spine.localToWorld(out.set(0, 0.24, 0.15)); }

  update(rig, dt, terrain) {
    this.t += dt;
    const { t, pts } = this, toward = (v, to, time) => (v < to ? Math.min(to, v + dt / time) : Math.max(to, v - dt / time));
    // winding stops short of the last turn until the cooldown is really over
    this.wound = toward(this.wound, this.ready >= 1 ? 1 : this.ready * 0.72, 0.16);
    this.spiral = toward(this.spiral, this.quake ? 1 : 0, this.quake ? 0.24 : 0.18);
    this.shown = toward(this.shown, this.away ? HELD : 1, 0.12);
    const { root, body, spine } = rig, scale = root.scale.y, yaw = root.rotation.y;
    const mid = body.getWorldPosition(_mid), sin = Math.sin(yaw), cos = Math.cos(yaw);
    if (Math.hypot(mid.x - pts[0], mid.y - pts[1], mid.z - pts[2]) > 3) this.fresh = true;
    const spiral = smoothstep(0, 1, this.spiral), ground = (x, z) => (terrain ? terrain.heightAt(x, z) : root.position.y) + 0.07;

    for (let i = 0; i < POINTS; i++) {
      const u = i / (POINTS - 1), o = i * 3;
      const turn = Math.min(1, u / HANG) * LOOPS * Math.PI * 2, hang = Math.max(0, (u - HANG) / (1 - HANG));
      // wrapped: down from his chest to his waist, then hanging at his side
      const a = turn - Math.PI / 2; // starts and ends at his sides
      _tight.set(Math.sin(a) * 0.19, 0.47 - Math.min(1, u / HANG) * 0.45 + Math.sin(a + 1) * 0.03, Math.cos(a) * 0.17);
      if (hang) { _tight.x += 0.1 * Math.sqrt(hang); _tight.y -= hang * 0.68; _tight.z += Math.sin(t * 2.6 - hang * 2) * 0.09 * hang; }
      _tight.applyMatrix4(spine.matrixWorld);
      // it winds on from the chest down, so the end is always the last to go tight
      const tight = this.wound >= 1 ? 1 : 1 - smoothstep(-0.12, 0.1, u - this.wound * 1.05 + 0.1);
      const p = _p.copy(_tight);
      // loose: wide, sagging rings around his legs, with the end dragging behind
      if (tight < 1) {
        const sag = smoothstep(0, 0.5, u), r = (0.3 + 0.24 * sag + Math.sin(a * 2.3 + t * 1.7) * 0.05) * scale;
        const lx = Math.sin(a) * r, lz = Math.cos(a) * r - hang * 0.85 * scale;
        _loose.set(mid.x + lx * cos + lz * sin, 0, mid.z - lx * sin + lz * cos);
        const low = ground(_loose.x, _loose.z);
        _loose.y = Math.max(low, mid.y + (0.12 - 0.95 * sag + Math.sin(a + t * 1.3) * 0.11) * scale);
        if (hang) _loose.y += (low - _loose.y) * smoothstep(0, 0.4, hang);
        p.lerp(_loose, 1 - tight);
      }
      // the quake: still tight around his chest, then rising rings around him as he spins
      const v = Math.max(0, (u - HELD) / (1 - HELD));
      if (spiral > 0) {
        const s = v * 4.6 * Math.PI * 2 + t * 7 + 0.6, wide = (0.16 + smoothstep(0, 0.14, v) * 0.5 + v * 0.34) * scale;
        const sx = Math.sin(s) * wide, sz = Math.cos(s) * wide - v * 0.9 * scale;
        _tight.lerp(_ring.set(mid.x + sx * cos + sz * sin, mid.y + (-0.15 + v * 3.1 + Math.sin(s) * 0.12) * scale, mid.z - sx * sin + sz * cos), smoothstep(0, 0.05, v));
        _tight.y = Math.max(_tight.y, ground(_tight.x, _tight.z));
        p.lerp(_tight, spiral);
      }
      // the looser it is, the later it follows him
      const free = Math.max(1 - tight, spiral * smoothstep(0, 0.2, v)), rate = spiral > 0 ? 24 - 9 * v : 15 - 6 * u;
      const k = this.fresh ? 1 : 1 - free * Math.exp(-rate * dt);
      pts[o] += (p.x - pts[o]) * k; pts[o + 1] += (p.y - pts[o + 1]) * k; pts[o + 2] += (p.z - pts[o + 2]) * k;
    }
    this.fresh = false;

    const size = (1 + 0.22 * spiral) * scale, spacing = 0.235 * size, count = Math.ceil(this.shown * (POINTS - 1));
    this.links.begin(_p.fromArray(pts));
    for (let i = 1; i <= count; i++) this.links.to(_p.fromArray(pts, i * 3), spacing, size);
    this.links.end();
  }
}
const _mid = new THREE.Vector3(), _tight = new THREE.Vector3(), _loose = new THREE.Vector3(), _ring = new THREE.Vector3(), _p = new THREE.Vector3();

// Chain Slam's chain: straight from his body to the spot it hits, taut until the
// pull ends, then reeled back in. `target` gives the spot and can move.
export class SlamChain {
  constructor(fx, owner, target, time) {
    this.fx = fx; this.owner = owner; this.target = target; this.time = time;
    this.t = 0;
    this.back = -1;      // seconds since it started coming back
    this.links = new Links(90);
    this.mesh = this.links.mesh;
    this.tip = new THREE.Vector3();
    fx.scene.add(this.mesh);
  }
  get home() { return this.back >= 0; }
  reel() { if (this.back < 0) this.back = 0; }
  update(dt) {
    this.t += dt;
    const { owner, links } = this;
    // he was hit before the chain landed, so nothing is holding it out there
    if (owner.out || (this.t > this.time + 0.15 && !owner.data.vortex)) this.reel();
    if (this.back >= 0) this.back += dt;
    const out = this.back < 0 ? Math.min(1, this.t / this.time) : 1 - this.back / 0.18;
    if (out <= 0 || owner.out) { this.fx.scene.remove(this.mesh); return false; }
    const from = owner.rig.chain.anchor(owner.rig);
    this.tip.lerpVectors(from, this.target(), out);
    links.begin(from);
    links.to(this.tip, 0.25, 1.1);
    links.end();
    return true;
  }
}
