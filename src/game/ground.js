// Ground powers that hurt whoever is standing in the wrong place: cracks that
// run through the island and ground that stays on fire. The match keeps both in
// lists, so computer fighters can see them coming.

import { CrackDecal, ScorchMark } from '../fx/vfx.js';

const STANDING = ['normal', 'hitstun', 'stunned', 'trapped', 'launched'];
export const standing = (o) => !o.out && o.onGround && o.invuln <= 0 && STANDING.includes(o.state);

// A straight crack from the owner's feet in the direction he faces. It is on
// the list from the moment the power starts and opens when the windup is over.
// A hit that stops the owner's action first stops the crack too.
//
// spec: { length, width, windup, speed, hit, colors, split }. speed is how fast the
// crack runs, and without one it opens all at once. split is how much of the width
// is drawn as the open gap. onOpen(crack) runs as it opens.
export class Crack {
  constructor(owner, action, spec, onOpen) {
    this.owner = owner; this.action = action; this.spec = spec; this.onOpen = onOpen;
    this.length = spec.length;
    this.half = spec.width / 2;
    this.wait = spec.windup;
    this.open = false;
    this.reach = 0;
    this.passed = new Set(); // the crack went by them, whether it hit or not
    this.struck = new Set();
    this.aim();
  }

  aim() {
    this.pos = this.owner.pos.clone();
    this.dir = this.owner.forward();
  }

  // Half the width of what hurts, this far along it.
  halfAt() { return this.half; }

  // Where p is compared to the crack: along it, and off to one side of it.
  where(p) {
    const x = p.x - this.pos.x, z = p.z - this.pos.z;
    return { along: x * this.dir.x + z * this.dir.z, side: x * this.dir.z - z * this.dir.x };
  }

  // Seconds until the crack gets to a point this far along it.
  timeTo(along) {
    return this.wait + (this.spec.speed ? Math.max(0, along - this.reach) / this.spec.speed : 0);
  }

  update(m, dt) {
    if (!this.open) {
      if (this.owner.action !== this.action) return false;
      this.wait -= dt;
      if (this.wait > 0) return true;
      this.wait = 0;
      this.open = true;
      this.aim();
      // it stops at the water
      for (let d = 0.5; d < this.length; d += 0.25) {
        if (!m.terrain.isLand(this.pos.x + this.dir.x * d, this.pos.z + this.dir.z * d, 0)) { this.length = d; break; }
      }
      m.fx.add(new CrackDecal(m.fx, this));
      this.reach = this.spec.speed ? 0 : this.length;
      this.strike(m);
      this.onOpen(this);
      return this.reach < this.length;
    }
    this.reach = Math.min(this.length, this.reach + this.spec.speed * dt);
    this.strike(m);
    return this.reach < this.length;
  }

  // Hit everyone standing on the stretch that just opened. Anyone in the air as
  // it goes by is safe, also when they come down on it.
  strike(m) {
    for (const o of m.fighters) {
      if (o === this.owner || this.passed.has(o) || m.allies(this.owner, o)) continue;
      const { along, side } = this.where(o.pos);
      if (along > this.reach) continue;
      this.passed.add(o);
      if (along < 0 || Math.abs(side) > this.half || !standing(o)) continue;
      this.struck.add(o);
      m.hit(this.owner, o, { ...this.spec.hit, dir: this.dir.clone(), noBlock: true });
    }
  }
}

// Burning ground. spec: { radius, duration, every, dmg }
export class Scorch {
  constructor(m, owner, spec) {
    this.owner = owner; this.spec = spec; this.radius = spec.radius;
    this.pos = owner.pos.clone();
    this.t = 0;
    this.burns = 0;
    m.fx.add(new ScorchMark(m.fx, this.pos, spec.radius, spec.duration));
  }

  covers(p, margin = 0) { return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < this.radius + margin; }

  update(m, dt) {
    this.t += dt;
    const due = Math.floor(Math.min(this.t, this.spec.duration) / this.spec.every + 1e-6);
    while (this.burns < due) {
      this.burns++;
      for (const o of m.fighters) {
        if (o === this.owner || m.allies(this.owner, o) || !standing(o) || !this.covers(o.pos)) continue;
        o.burn(this.owner, this.spec.dmg);
      }
    }
    return this.t < this.spec.duration;
  }
}
