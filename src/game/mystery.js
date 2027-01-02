// The mystery fighter's powers. The match keeps both in lists, head slams with
// the other cracks and bites on their own, so computer fighters can see them coming.

import * as THREE from 'three';
import { BiteMark, LanePit, ScentTrail } from '../fx/vfx.js';
import { Crack, standing } from './ground.js';
import { clamp, smoothstep } from '../util/noise.js';

const UNTOUCHABLE = ['respawn', 'holefall', 'flung', 'dying'];
const touchable = (o) => !o.out && o.invuln <= 0 && !UNTOUCHABLE.includes(o.state);

// How much of the windup the head spends going up, and how high it gets.
const RISE = 0.55, TOP = 3.7;

// A short, wide crack that opens where his head comes down. As it opens, his
// arms grab enemies standing beside it and drag them in, and they take the same
// hit. Anyone in the air at that moment is safe from both.
//
// spec: a Crack's, and grab: { reach, width, time }
export class HeadSlam extends Crack {
  constructor(owner, action, spec, onOpen) {
    super(owner, action, spec, onOpen);
    this.held = []; // { o, x, z } with where each one was grabbed
    this.pull = 0;
  }

  // Close to him the arms make it wider.
  halfAt(along) { return along <= this.spec.grab.reach ? this.spec.grab.width / 2 : this.half; }

  // a spot this far along the lane and off to its side, `up` above the ground
  spot(m, along, side, up) {
    const p = this.pos.clone().addScaledVector(this.dir, along);
    p.x += this.dir.z * side; p.z -= this.dir.x * side;
    return p.setY(Math.max(m.terrain.heightAt(p.x, p.z), m.terrain.water) + up);
  }

  update(m, dt) {
    if (!this.open) {
      const going = super.update(m, dt);
      if (this.open) { this.openPit(m); this.grab(m); }
      else if (!going) return false;
    } else if (!this.drag(m, dt)) return false;
    this.stretch(m);
    return !this.open || this.held.length > 0;
  }

  openPit(m) {
    if (this.length > 1) m.fx.add(new LanePit(m.fx, this.spot(m, this.length / 2, 0, 0), this.dir, this.length / 2, this.half));
  }

  grab(m) {
    const { reach } = this.spec.grab;
    for (const o of m.fighters) {
      const { along, side } = this.where(o.pos);
      const missed = o === this.owner || this.struck.has(o) || m.allies(this.owner, o) || !standing(o)
        || along < 0 || along > reach || Math.abs(side) > this.halfAt(along)
        || (o.data.smash && o.data.rooted); // on his own rock pillar
      this.passed.add(o);
      if (missed) continue;
      if (o.action) o.endAction();
      this.held.push({ o, x: o.pos.x, z: o.pos.z, side });
    }
    if (this.held.length) m.sfx('tentacle', this.owner.pos);
  }

  // Pull everyone who was grabbed to the middle of the lane. Returns false once
  // they are in, or when a hit on him makes him let go.
  drag(m, dt) {
    if (this.owner.action !== this.action) return false;
    this.pull += dt;
    const k = Math.min(1, this.pull / this.spec.grab.time);
    // a hit from someone else knocks them out of his hands
    this.held = this.held.filter(({ o }) => standing(o));
    for (const { o, x, z } of this.held) {
      const along = clamp(this.where({ x, z }).along, 0.8, Math.max(0.8, this.length - 0.4));
      o.pos.x = x + (this.pos.x + this.dir.x * along - x) * k * k;
      o.pos.z = z + (this.pos.z + this.dir.z * along - z) * k * k;
      o.pos.y = m.terrain.heightAt(o.pos.x, o.pos.z);
      o.vel.set(0, 0, 0);
      if (o.state === 'normal') { o.state = 'hitstun'; o.hitstun = 0.1; }
    }
    if (k < 1) return this.held.length > 0;
    for (const { o } of this.held) {
      this.struck.add(o);
      m.hit(this.owner, o, { ...this.spec.hit, dir: this.dir.clone(), noBlock: true });
    }
    this.held = [];
    return false;
  }

  // Move his head and hands: up high, over in an arc, and down into the ground.
  stretch(m) {
    const limbs = this.owner.rig.stretch, { reach, width } = this.spec.grab;
    if (!limbs) return;
    if (!this.open) this.aim();
    const u = 1 - this.wait / this.spec.windup;
    const up = smoothstep(0, RISE, u), over = Math.max(0, (u - RISE) / (1 - RISE)) ** 1.6 * Math.PI / 2;
    const down = Math.min(this.length - 0.5, this.length * 0.6);
    const along = -0.3 * up * Math.cos(over) + down * Math.sin(over);
    limbs.headTo(this.spot(m, along, 0, 0.3 + (1.7 + (TOP - 1.7) * up) * Math.cos(over)), 0.85 * Math.sin(over), over * 1.15);
    if (u < RISE) return;
    const far = (u - RISE) / (1 - RISE);
    for (const [side, s] of [['l', 1], ['r', -1]]) {
      // the hand follows whoever it holds, the farthest one if there are two
      const held = this.held.filter((h) => (h.side < 0 ? -1 : 1) === s).sort((a, b) => Math.abs(b.side) - Math.abs(a.side))[0];
      limbs.handTo(side, held ? held.o.chest() : this.spot(m, 0.5 + (reach - 0.7) * far, s * width * 0.4 * far, 0.9 - 0.7 * far));
    }
  }
}

// He smells the target, a trail shows who it is, and then his neck shoots out flat
// in a straight line and bites the first enemy in the way. He keeps turning toward
// the target until the aim locks, a moment before the strike.
//
// spec: { range, warning, lock, speed, hit }
export class Bite {
  constructor(m, owner, action, target, spec) {
    this.owner = owner; this.action = action; this.target = target; this.spec = spec;
    this.wait = spec.warning;
    this.locked = false;
    this.reach = 0;
    this.done = false; // the trail watches this
    this.dir = owner.forward();
    if (target) m.fx.add(new ScentTrail(m.fx, this));
  }

  update(m, dt) {
    if (this.owner.action !== this.action || !this.step(m, dt)) { this.done = true; return false; }
    return true;
  }

  step(m, dt) {
    const { owner: f, spec } = this;
    if (this.wait > 0) {
      const o = this.target;
      if (o && !touchable(o)) this.target = null; // lost the smell
      if (!this.locked && this.target) f.yaw = f.targetYaw = Math.atan2(o.pos.x - f.pos.x, o.pos.z - f.pos.z);
      this.wait -= dt;
      if (!this.locked && this.wait <= spec.lock) { this.locked = true; f.targetYaw = f.yaw; }
      if (this.wait > 0) return true;
      this.launch(m);
    }
    const from = this.reach;
    this.reach = Math.min(spec.range, from + spec.speed * dt);
    const end = this.strike(m, from);
    const limbs = f.rig.stretch;
    if (limbs) limbs.headTo(this.at(this.reach));
    if (!end && this.reach < spec.range) return true;
    if (limbs) limbs.release();
    return false;
  }

  launch(m) {
    const f = this.owner;
    this.target = null; // from here on it is only the line that counts
    this.start = f.pos.clone();
    this.dir = f.forward();
    const end = this.start.clone().addScaledVector(this.dir, this.spec.range);
    // flat over the ground between him and where the line ends
    this.y0 = f.pos.y + 1.45;
    this.y1 = Math.max(m.terrain.heightAt(end.x, end.z), m.terrain.water) + 1.2;
    m.sfx('whoosh', f.pos, 1.6);
  }

  at(reach) {
    return this.start.clone().addScaledVector(this.dir, reach).setY(this.y0 + (this.y1 - this.y0) * (reach / this.spec.range));
  }

  // Bite the closest enemy between `from` and how far his head is now. Trees and
  // rocks stop it. Returns true when it is over.
  strike(m, from) {
    const { owner: f, dir, spec } = this;
    const where = (p) => { const x = p.x - this.start.x, z = p.z - this.start.z; return { along: x * dir.x + z * dir.z, side: Math.abs(x * dir.z - z * dir.x) }; };
    let first = null, stop = this.reach + 0.3;
    for (const c of m.colliders) {
      const { along, side } = where(c);
      const near = along - Math.sqrt(Math.max(0, c.r * c.r - side * side));
      if (side < c.r && near > 0 && near < stop && this.at(near).y < m.terrain.heightAt(c.x, c.z) + 2.5) { stop = near; first = 'tree'; }
    }
    for (const o of m.fighters) {
      if (o === f || m.allies(f, o) || !touchable(o)) continue;
      const { along, side } = where(o.pos);
      if (along < (from ? from - 0.4 : 0) || along > stop || side > spec.hit.radius + 0.3) continue;
      const s = o.def.scale || 1, y = this.at(Math.max(0, along)).y;
      if (Math.abs(y - clamp(y, o.pos.y + 0.25 * s, o.pos.y + 2 * s)) > spec.hit.radius) continue;
      stop = along; first = o;
    }
    if (!first) return false;
    this.reach = clamp(stop, 0, spec.range);
    const p = this.at(this.reach);
    if (first === 'tree') { m.sfx('thud', p); m.particles.dust(p, 6, 0.7); return true; }
    const hurt = m.hit(f, first, { ...spec.hit, from: this.start, dir: dir.clone(), at: p });
    if (hurt) { m.sfx('bite', p); m.fx.add(new BiteMark(m.fx, first)); }
    return true;
  }
}
