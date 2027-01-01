// Bomby's bombs. The match keeps the skipping bombs and the holes they leave in
// lists, so computer fighters can see them. The chasing bomb is a projectile.

import * as THREE from 'three';
import { ChasingBombModel, GroundSmash, SkipCrack, SkippingMine } from '../fx/vfx.js';
import { standing } from './ground.js';

// A flat bomb that skips along the ground in a straight line and blows a hole at
// its last skip. It never touches anyone on the way.
//
// spec: { skips, distance, speed, fuse, hole }
export class SkippingBomb {
  constructor(m, owner, spec) {
    this.owner = owner; this.spec = spec;
    this.start = owner.pos.clone();
    this.dir = owner.forward();
    this.skips = spec.skips[Math.floor(Math.random() * spec.skips.length)];
    this.skipped = 0;
    this.travel = 0;
    this.fuse = -1; // counts down once it has landed
    this.pos = this.start.clone();
    this.model = m.fx.add(new SkippingMine(m.fx, this.pos));
    this.place(m, 1);
  }

  get landed() { return this.fuse >= 0; }

  // Low arcs between the skips. The first one comes down from his hand.
  place(m, height) {
    this.pos.copy(this.start).addScaledVector(this.dir, this.travel);
    this.pos.y = Math.max(m.terrain.heightAt(this.pos.x, this.pos.z), m.terrain.water) + 0.1 + height;
  }

  update(m, dt) {
    if (this.landed) {
      this.fuse -= dt;
      if (this.fuse > 0) return true;
      this.model.done = true;
      m.holes.push(new BombHole(m, this.owner, this.pos, this.spec.hole));
      return false;
    }
    const { distance, speed } = this.spec;
    this.travel = Math.min(this.skips * distance, this.travel + speed * dt);
    const along = this.travel / distance, part = along % 1;
    this.place(m, along < 1 ? Math.cos(along * Math.PI / 2) : 0.4 * Math.sin(part * Math.PI));
    if (Math.floor(along + 1e-6) === this.skipped) return true;
    this.skipped++;
    this.place(m, 0);
    if (!m.terrain.isLand(this.pos.x, this.pos.z, 0)) {
      this.model.done = true;
      m.particles.splash(this.pos, 0.4);
      m.sfx('splash', this.pos);
      return false;
    }
    m.fx.add(new SkipCrack(m.fx, this.pos));
    m.particles.dust(this.pos, 4, 0.6);
    m.sfx('skip', this.pos, 1 + this.skipped * 0.08);
    if (this.skipped === this.skips) { this.fuse = this.spec.fuse; this.model.armed = true; }
    return true;
  }
}

// spec: { radius, duration, hit }
export class BombHole {
  constructor(m, owner, pos, spec) {
    this.owner = owner; this.spec = spec; this.radius = spec.radius;
    this.pos = pos.clone().setY(m.terrain.heightAt(pos.x, pos.z));
    this.t = 0;
    this.struck = new Set();
    this.pit = m.fx.add(GroundSmash.hole(m.fx, this.pos, spec.radius, spec.duration));
    m.shake(0.7, 0.4);
    m.sfx('boom', this.pos);
    m.particles.fire(this.pos.clone().setY(this.pos.y + 0.5), 24, 2);
    m.particles.dust(this.pos, 16, 1.6, '#8d7b60');
    m.particles.smoke(this.pos, '#4a4040', 5, 1.4);
    this.strike(m, this.radius);
  }

  covers(p, margin = 0) { return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < this.radius + margin; }

  // Throw everyone standing within reach outward, once each.
  strike(m, reach) {
    for (const o of m.fighters) {
      if (o === this.owner || this.struck.has(o) || m.allies(this.owner, o) || !standing(o)) continue;
      const out = o.pos.clone().sub(this.pos).setY(0);
      if (out.length() >= reach) continue;
      this.struck.add(o);
      m.hit(this.owner, o, { ...this.spec.hit, dir: out.lengthSq() > 1e-4 ? out : o.forward().negate(), noBlock: true });
    }
  }

  update(m, dt) {
    this.t += dt;
    if (this.t >= this.spec.duration) return false;
    this.strike(m, this.pit.holeRadiusNow);
    return true;
  }
}

// Flies after one enemy and gives up when its time is over. It is thrown with
// Match.addProjectile, which takes care of hits, the shield, and teammates.
//
// spec: { speed, time, turn }
export class ChasingBomb {
  constructor(m, owner, pos, target, spec) {
    this.m = m; this.owner = owner; this.target = target; this.spec = spec;
    this.pos = pos.clone();
    this.vel = owner.forward().multiplyScalar(spec.speed);
    this.t = 0;
    this.dead = false;
    this.model = m.fx.add(new ChasingBombModel(m.fx, this.pos));
  }

  // Match calls this when it hits someone or their shield.
  explode() {
    if (this.dead) return;
    this.end();
    this.m.particles.fire(this.pos, 18, 1.5);
    this.m.particles.smoke(this.pos, '#3c3434', 4, 1);
  }

  end() { this.dead = true; this.model.done = true; }

  // over without hurting anyone
  fizzle() {
    this.end();
    this.m.particles.smoke(this.pos, '#8a8a8a', 5, 0.6);
    this.m.sfx('sizzle', this.pos);
  }

  update(dt) {
    if (this.dead) return false;
    const { m, target: o, spec } = this;
    this.t += dt;
    if (this.t >= spec.time) { this.fizzle(); return false; }
    if (o && (o.out || o.state === 'dying' || o.state === 'respawn')) this.target = null;
    else if (o) {
      const now = Math.atan2(this.vel.x, this.vel.z);
      let turn = Math.atan2(o.pos.x - this.pos.x, o.pos.z - this.pos.z) - now;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const yaw = now + THREE.MathUtils.clamp(turn, -spec.turn * dt, spec.turn * dt);
      this.vel.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(spec.speed);
    }
    this.pos.addScaledVector(this.vel, dt);
    const ground = m.terrain.heightAt(this.pos.x, this.pos.z);
    this.pos.y += (Math.max(ground, m.terrain.water) + 0.9 - this.pos.y) * Math.min(1, dt * 8);
    if (ground < m.terrain.water) {
      this.end();
      m.particles.splash(this.pos.clone().setY(m.terrain.water), 0.4);
      m.sfx('splash', this.pos);
      return false;
    }
    if (m.colliders.some((c) => Math.hypot(c.x - this.pos.x, c.z - this.pos.z) < c.r + 0.2)) {
      this.explode();
      m.sfx('boom', this.pos, 1.6);
      return false;
    }
    return true;
  }
}
