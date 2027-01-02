// Computer controlled fighters. They pick a target, keep away from the
// water, use their powers when the situation fits and make mistakes at a
// rate that depends on difficulty.

import { BOUNCING_BOMB, CHASING_BOMB, DASH_LENGTH, FIREBALL, FLAME_ROCKET, HEAD_SLAM, SMASH_HOLE_RADIUS, SNIFF_BITE, THUNDER_CLAP, strongSmashWarning } from './characters.js';

// smashNotice is the chance to react to a strong Ground Smash warning or to a
// crack, a skipping bomb, or a bite coming this way, and smashReact is about how many seconds that takes.
const LEVELS = {
  easy: { react: 0.42, attackRate: 0.35, powerChance: 0.35, edgeCare: 0.7, block: 0.1, smashNotice: 0.1, smashReact: 0.4 },
  normal: { react: 0.24, attackRate: 0.6, powerChance: 0.6, edgeCare: 0.9, block: 0.35, smashNotice: 0.6, smashReact: 0.25 },
  hard: { react: 0.12, attackRate: 0.85, powerChance: 0.85, edgeCare: 1.0, block: 0.6, smashNotice: 0.95, smashReact: 0.12 },
};

// far enough from the Reaper that the hole can't reach
const SMASH_SAFE_RADIUS = SMASH_HOLE_RADIUS + 0.6;

// how far to stay from the edge of a crack or of burning ground
const GROUND_MARGIN = 0.35;

// seconds before a power is ready again that Zip turns around and comes back
const ZIP_RETURN = 0.6;

// distance from p to the straight line between a and b, on the ground
function distToPath(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z);
}

export class AI {
  constructor(f, match, difficulty = 'normal') {
    this.f = f; this.m = match;
    this.L = LEVELS[difficulty] || LEVELS.normal;
    this.thinkT = Math.random() * 0.3;
    this.target = null;
    this.intent = {};
    this.strafe = Math.random() < 0.5 ? 1 : -1;
    this.holdP2 = 0;
    this.wander = Math.random() * 6.28;
    this.retargetT = 0;
    this.smashSeen = null;  // the last strong smash this fighter made up its mind about
    this.smashDodge = null; // { by, wait, center, exit } while getting away from one
    this.seen = new Map();  // seconds until this fighter reacts to each crack, bomb, or bite, Infinity if never
    this.aimAt = null;      // face this fighter for the throw being made
    this.scorchT = 0;       // how long this fighter has been standing on burning ground
  }

  think(dt) {
    const it = this.plan(dt);
    if (this.f.state === 'normal') this.watchTheGround(it, dt);
    return it;
  }

  // Everything except cracks and burning ground, which watchTheGround puts on top.
  plan(dt) {
    const f = this.f, m = this.m;
    const it = this.intent;
    // one-shot buttons are released every frame
    it.jump = false; it.attack = false; it.p1 = false; it.p2 = false;
    if (this.holdP2 > 0) {
      this.holdP2 -= dt;
      it.p2Held = this.holdP2 > 0;
      if (this.target) { const dx = this.target.pos.x - f.pos.x, dz = this.target.pos.z - f.pos.z; const d = Math.hypot(dx, dz) || 1; it.mx = dx / d * 0.3; it.mz = dz / d * 0.3; }
      return it;
    }
    it.p2Held = false;
    if (this.dodgeStrongSmash(dt)) return it;
    // hop as the hole of any Ground Smash opens, warned or not
    for (const o of m.fighters) {
      const sm = o.data.smash;
      if (!sm || o === f || sm.dodged?.has(f)) continue;
      if (sm.t > 0.36 && sm.t < 0.5 && Math.hypot(f.pos.x - sm.pos.x, f.pos.z - sm.pos.z) < sm.holeR + 0.4) {
        sm.dodged = sm.dodged || new Set();
        sm.dodged.add(f);
        if (Math.random() < this.L.block + 0.15 && f.state === 'normal') it.jump = true;
      }
    }
    this.thinkT -= dt;
    // Chains only hold for a couple of seconds, so once a fighter is on the way
    // to a chained teammate it steers every frame instead of once per decision.
    if (f.state === 'normal' && this.canFree(this.target)) { this.free(this.target); return it; }
    if (this.thinkT > 0) return it;
    this.thinkT = this.L.react * (0.6 + Math.random() * 0.8);
    if (f.state !== 'normal') { it.mx = 0; it.mz = 0; return it; }

    // ---- a chained teammate comes before everything else, even with the pull
    // still on. Noticing takes longer on lower difficulties.
    const mate = m.fighters.find((o) => this.canFree(o));
    if (mate && Math.random() < this.L.attackRate) { this.target = mate; this.free(mate); return it; }

    // ---- choose a target (prefer close ones, a little bias toward the human)
    this.retargetT -= this.L.react;
    const freed = this.target && m.allies(f, this.target);
    if (!this.target || this.target.out || this.retargetT <= 0 || freed) {
      let best = null, bs = Infinity;
      for (const o of m.fighters) {
        if (o === f || o.out || o.state === 'dying') continue;
        if (m.allies(f, o)) continue;
        const d = Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z);
        const score = d - (o.isPlayer ? 2.5 : 0) + Math.random() * 3 - o.damage * 0.01;
        if (score < bs) { bs = score; best = o; }
      }
      this.target = best;
      this.retargetT = 2 + Math.random() * 3;
    }
    const tg = this.target;

    let gx = 0, gz = 0; // desired direction
    // ---- the Reaper hunts for his scythe first
    if (f.def.id === 'reaper' && !f.data.hasScythe && m.scythe.obj) {
      const p = m.scythe.pos;
      gx = p.x - f.pos.x; gz = p.z - f.pos.z;
    } else if (tg && this.smashInTheWay(tg.pos)) {
      // wait for the hole to close instead of chasing or dashing across it
    } else if (tg) {
      const dx = tg.pos.x - f.pos.x, dz = tg.pos.z - f.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const nx = dx / d, nz = dz / d;
      const want = this.preferredRange();
      if (d > want + 0.4) { gx = nx; gz = nz; }
      else if (d < want - 0.6) {
        gx = -nx; gz = -nz;
        // Zip runs far enough to end up in the sea, so he bends back toward the middle
        if (f.def.id === 'zip') { gx -= f.pos.x * 0.12; gz -= f.pos.z * 0.12; }
      }
      // circle a little so fights don't look robotic
      gx += -nz * this.strafe * 0.35; gz += nx * this.strafe * 0.35;
      if (Math.random() < 0.1) this.strafe *= -1;
      this.decide(tg, d);
    } else {
      this.wander += 0.5;
      gx = Math.cos(this.wander); gz = Math.sin(this.wander);
    }

    // ---- hazards: hole, vortex, edges
    const away = (px, pz, r, strength) => {
      const dx = f.pos.x - px, dz = f.pos.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < r) { gx += (dx / (d || 1)) * strength; gz += (dz / (d || 1)) * strength; }
    };
    for (const o of m.fighters) {
      if (o.data.vortex && o.data.vortex.active && o !== f && !m.allies(f, o)) away(o.data.vortex.pos.x, o.data.vortex.pos.z, 4.5, 3);
      if (o.data.smash && o !== f && !m.allies(f, o)) away(o.data.smash.pos.x, o.data.smash.pos.z, 5.5, 4);
    }
    const r = Math.hypot(f.pos.x, f.pos.z);
    const h = m.terrain.heightAt(f.pos.x, f.pos.z);
    if ((r > 12 || h < m.terrain.water + 0.7) && Math.random() < this.L.edgeCare) { gx -= f.pos.x / r * 2; gz -= f.pos.z / r * 2; }

    if (this.aimAt) { gx = this.aimAt.pos.x - f.pos.x; gz = this.aimAt.pos.z - f.pos.z; this.aimAt = null; }
    const len = Math.hypot(gx, gz);
    it.mx = len > 0.05 ? gx / len : 0;
    it.mz = len > 0.05 ? gz / len : 0;
    return it;
  }

  // Step out of a crack's path or jump over it, get away from a skipping bomb or
  // from the mystery fighter's bite,
  // and keep off burning ground and out of the holes bombs leave.
  // This changes where the plan wanted to go, so it runs every frame.
  watchTheGround(it, dt) {
    const f = this.f, m = this.m;
    const scorch = [...m.scorches, ...m.holes].find((s) => s.owner !== f && !m.allies(f, s.owner) && s.covers(f.pos, GROUND_MARGIN * 2));
    const onFire = !!scorch && scorch.covers(f.pos);
    this.scorchT = onFire ? this.scorchT + dt : 0;
    // getting out of a strong smash's hole matters more than either
    const running = this.smashDodge && this.smashDodge.wait <= 0 && Math.hypot(f.pos.x - this.smashDodge.center.x, f.pos.z - this.smashDodge.center.z) < SMASH_SAFE_RADIUS;
    if (running) return;
    if (scorch) this.leaveScorch(it, scorch, onFire);

    // only the one he smells knows a bite is coming
    const coming = [...m.cracks, ...m.bombs, ...m.bites.filter((b) => b.target === f || this.seen.has(b))];
    for (const c of this.seen.keys()) if (!coming.includes(c)) this.seen.delete(c);
    for (const c of coming) {
      if (c.owner === f || m.allies(f, c.owner) || (c.passed && c.passed.has(f))) continue;
      if (!this.seen.has(c)) this.seen.set(c, Math.random() < this.L.smashNotice ? this.L.smashReact * (0.7 + Math.random() * 0.6) : Infinity);
      const wait = this.seen.get(c) - dt;
      this.seen.set(c, wait);
      if (wait > 0) continue;
      if (m.bombs.includes(c)) this.dodgeBomb(it, c);
      else if (m.bites.includes(c)) this.dodgeBite(it, c);
      else this.dodgeCrack(it, c);
    }
  }

  dodgeCrack(it, c) {
    const f = this.f, m = this.m;
    const { along, side } = c.where(f.pos);
    if (along < -GROUND_MARGIN || along > c.length + GROUND_MARGIN) return;
    const s = side < 0 ? -1 : 1, out = c.halfAt(along) + GROUND_MARGIN - Math.abs(side);
    // the way off the path, to the side this fighter is already on
    const wx = c.dir.z * s, wz = -c.dir.x * s;
    if (out <= 0) {
      // already clear, so just don't walk into it
      const toward = (it.mx || 0) * wx + (it.mz || 0) * wz;
      if (toward < 0 && -out < 1) { it.mx -= wx * toward; it.mz -= wz * toward; }
      return;
    }
    if (f.action || f.data.rooted) return;
    const time = c.timeTo(along);
    it.attack = it.p1 = it.p2 = false;
    const dry = m.terrain.isLand(f.pos.x + wx * (out + 0.3), f.pos.z + wz * (out + 0.3), 0.3);
    if (dry) { it.mx = wx; it.mz = wz; }
    const canStep = dry && out / f.def.speed + 0.08 < time;
    // a jump lasts about 0.7 seconds, so wait until the crack is close
    if (!canStep && f.onGround && time < 0.25) it.jump = true;
  }

  // His aim follows until just before the strike, so keep running across it. With
  // nowhere to run, jump as he strikes.
  dodgeBite(it, b) {
    const f = this.f, m = this.m;
    if (f.action || f.data.rooted) return;
    const dx = f.pos.x - b.owner.pos.x, dz = f.pos.z - b.owner.pos.z, d = Math.hypot(dx, dz) || 1;
    const dry = (s) => m.terrain.isLand(f.pos.x + (dz / d) * s * 2, f.pos.z - (dx / d) * s * 2, 0.3);
    const s = [this.strafe, -this.strafe].find(dry);
    it.attack = it.p1 = it.p2 = false;
    if (s) { it.mx = (dz / d) * s; it.mz = (-dx / d) * s; }
    else if (f.onGround && b.wait < 0.15) it.jump = true;
  }

  // Nobody knows where the bomb will stop, so clear the whole line it is on.
  // Once it has landed, run straight away from it, and jump if it is too late.
  dodgeBomb(it, b) {
    const f = this.f, m = this.m, safe = BOUNCING_BOMB.hole.radius + GROUND_MARGIN;
    if (f.action || f.data.rooted) return;
    let dx = f.pos.x - b.pos.x, dz = f.pos.z - b.pos.z;
    if (b.landed) {
      const d = Math.hypot(dx, dz);
      if (d > safe) return;
      if (d < 0.01) { dx = b.dir.z; dz = -b.dir.x; }
      if (f.onGround && b.fuse < 0.12 && (safe - d) / f.def.speed > b.fuse) it.jump = true;
    } else {
      const along = dx * b.dir.x + dz * b.dir.z, side = dx * b.dir.z - dz * b.dir.x;
      if (Math.abs(side) > safe || along < -safe || b.travel + along > Math.max(...BOUNCING_BOMB.skips) * BOUNCING_BOMB.distance + safe) return;
      // to the side this fighter is already on, unless that is the sea
      let s = side < 0 ? -1 : 1;
      const dry = (w) => m.terrain.isLand(f.pos.x + b.dir.z * w * 2, f.pos.z - b.dir.x * w * 2, 0.3);
      if (!dry(s) && dry(-s)) s = -s;
      dx = b.dir.z * s; dz = -b.dir.x * s;
    }
    const len = Math.hypot(dx, dz);
    if (!m.terrain.isLand(f.pos.x + dx / len, f.pos.z + dz / len, 0.3)) return;
    it.mx = dx / len; it.mz = dz / len;
    it.attack = it.p1 = it.p2 = false;
  }

  leaveScorch(it, scorch, onFire) {
    const f = this.f, m = this.m;
    const dx = f.pos.x - scorch.pos.x, dz = f.pos.z - scorch.pos.z, d = Math.hypot(dx, dz) || 1;
    const nx = dx / d, nz = dz / d;
    if (onFire) {
      if (this.scorchT < this.L.smashReact || f.data.rooted) return;
      // straight out, or around the circle where that way leads into the sea
      const r = scorch.radius + 1;
      const from = Math.atan2(nz, nx);
      let a = from;
      for (let i = 0; i < 12; i++) {
        a = from + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 0.5;
        if (m.terrain.isLand(scorch.pos.x + Math.cos(a) * r, scorch.pos.z + Math.sin(a) * r, 0.4)) break;
      }
      const ex = scorch.pos.x + Math.cos(a) * r - f.pos.x, ez = scorch.pos.z + Math.sin(a) * r - f.pos.z, len = Math.hypot(ex, ez) || 1;
      it.mx = ex / len; it.mz = ez / len;
      it.attack = it.p1 = it.p2 = false;
      return;
    }
    // next to it: slide along the edge instead of walking in
    const toward = (it.mx || 0) * nx + (it.mz || 0) * nz;
    if (toward < 0) { it.mx -= nx * toward; it.mz -= nz * toward; }
  }

  // See the red scythe of a strong Ground Smash and run out of the ring. Jumps
  // only if the hole is about to catch up, and keeps running in the air.
  // Returns true while it is in charge of this fighter.
  dodgeStrongSmash(dt) {
    const f = this.f, m = this.m, it = this.intent, L = this.L;
    const by = m.fighters.find((o) => o !== f && !m.allies(f, o) && strongSmashWarning(o));
    if (by && by.action !== this.smashSeen) {
      this.smashSeen = by.action;
      this.smashDodge = Math.random() < L.smashNotice ? { by, wait: L.smashReact * (0.7 + Math.random() * 0.6), center: by.pos.clone(), exit: null } : null;
    }
    const dodge = this.smashDodge;
    if (!dodge) return false;
    const smash = dodge.by.data.smash;
    // the hole closed again, or a hit stopped the smash
    if (!smash && !strongSmashWarning(dodge.by)) { this.smashDodge = null; return false; }
    dodge.wait -= dt;
    if (dodge.wait > 0) return false;
    if (f.state !== 'normal') { dodge.exit = null; return false; }
    const c = dodge.center.copy(smash ? smash.pos : dodge.by.pos);
    const d = Math.hypot(f.pos.x - c.x, f.pos.z - c.z);
    if (d > SMASH_SAFE_RADIUS) return false;
    if (!dodge.exit) dodge.exit = this.smashExit(c);
    const dx = dodge.exit.x - f.pos.x, dz = dodge.exit.z - f.pos.z, len = Math.hypot(dx, dz) || 1;
    it.mx = dx / len; it.mz = dz / len;
    if (smash && smash.holeRadiusNow > 0 && d < SMASH_HOLE_RADIUS) {
      if (f.onGround) it.jump = smash.holeRadiusNow > d - 1.2;
      else if (f.vel.y < -3) it.jump = true;
    }
    return true;
  }

  // The closest dry spot outside the ring around c, with no tree, rock, or
  // Reaper on the straight line to it.
  smashExit(c) {
    const f = this.f, m = this.m, r = SMASH_SAFE_RADIUS + 0.4;
    const from = Math.atan2(f.pos.z - c.z, f.pos.x - c.x);
    const at = (a) => ({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r });
    const start = Math.hypot(f.pos.x - c.x, f.pos.z - c.z);
    for (let i = 0; i < 16; i++) {
      // straight out first, then a little further to each side
      const p = at(from + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 0.25);
      if (!m.terrain.isLand(p.x, p.z, 0.3)) continue;
      if (!m.terrain.isLand((p.x + f.pos.x) / 2, (p.z + f.pos.z) / 2, 0.3)) continue;
      if (distToPath(c, f.pos, p) < Math.min(1, start) - 0.01) continue;
      if (m.colliders.some((o) => distToPath(o, f.pos, p) < o.r + 0.4)) continue;
      return p;
    }
    return at(from);
  }

  // Would going straight to p cross the strong hole this fighter just escaped?
  smashInTheWay(p) {
    const dodge = this.smashDodge;
    return !!dodge && dodge.wait <= 0 && distToPath(dodge.center, this.f.pos, p) < SMASH_SAFE_RADIUS;
  }

  // Is the ground already cracking open on the way to p?
  smashAhead(p) {
    const f = this.f;
    return this.m.fighters.some((o) => o !== f && o.data.smash && !this.m.allies(f, o) && distToPath(o.data.smash.pos, f.pos, p) < SMASH_SAFE_RADIUS);
  }

  // a teammate stuck in chains, close enough to reach in time
  canFree(o) {
    const f = this.f;
    return !!o && !o.out && this.m.allies(f, o) && o.state === 'trapped' && Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z) <= 7;
  }

  // Run to a chained teammate and hit them. Only a basic attack breaks chains.
  free(o) {
    const f = this.f, it = this.intent, dx = o.pos.x - f.pos.x, dz = o.pos.z - f.pos.z;
    const d = Math.hypot(dx, dz);
    it.mx = d > 0.9 ? dx / d : 0;
    it.mz = d > 0.9 ? dz / d : 0;
    // swing early while the pull is still on, or it chains this fighter first
    const pull = this.m.fighters.some((e) => e.data.vortex && e.data.vortex.active && !this.m.allies(f, e) && e.data.vortex.pos.distanceTo(o.pos) < 1);
    if (!f.action && d < (pull ? 2.3 : 1.6)) it.attack = true;
  }

  preferredRange() {
    const id = this.f.def.id;
    if (id === 'blaze' && this.f.cooldowns[0] <= 0) return 2;
    if (id === 'blaze' && this.f.cooldowns[1] <= 0) return 6;
    // Zip strikes, runs out of reach, and comes back once a power is nearly ready
    if (id === 'zip') return Math.min(...this.f.cooldowns) > ZIP_RETURN ? 6.5 : 5.5;
    if (id === 'bomby' && this.f.cooldowns[0] <= 0) return 8;
    if (id === 'bomby' && this.f.cooldowns[1] <= 0) return 5;
    if (id === 'mystery' && this.f.cooldowns[0] <= 0) return 3;
    if (id === 'mystery' && this.f.cooldowns[1] <= 0) return 6;
    if (id === 'reaper' && this.f.data.hasScythe) return 1.6;
    return 1.15;
  }

  decide(tg, d) {
    const f = this.f, it = this.intent, L = this.L;
    const id = f.def.id;
    const facing = (() => {
      let a = Math.atan2(tg.pos.x - f.pos.x, tg.pos.z - f.pos.z) - f.yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      return Math.abs(a) < 0.7;
    })();
    const usePower = () => Math.random() < L.powerChance;
    const enemiesNear = (rad) => this.m.fighters.filter((o) => o !== f && !o.out && o.state !== 'dying' && !this.m.allies(f, o) && Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z) < rad).length;

    if (id === 'reaper' && f.data.hasScythe) {
      if (f.cooldowns[0] <= 0 && d < 4.5 && usePower()) { it.p1 = true; return; }
      if (f.cooldowns[1] <= 0 && d < 3 && (tg.action || this.incomingFire()) && Math.random() < L.block * 2) { it.p2 = true; return; }
    }
    if (id === 'chain') {
      if (f.cooldowns[0] <= 0 && enemiesNear(6) >= 1 && usePower()) { it.p1 = true; return; }
      if (f.cooldowns[1] <= 0 && d > 3.5 && d < 10.5 && usePower()) {
        it.p2 = true;
        this.holdP2 = 0.18 + (d - 1.4) / 13 + 0.02;
        it.p2Held = true;
        return;
      }
    }
    if (id === 'blaze') {
      if (f.cooldowns[0] <= 0 && enemiesNear(FIREBALL.burst.radius - 0.4) >= 1 && usePower()) { it.p1 = true; return; }
      if (f.cooldowns[1] <= 0 && d > 2.5 && d < FLAME_ROCKET.range - 2 && usePower()) { it.p2 = true; return; }
    }
    if (id === 'zip') {
      // the clap needs someone in line, on the ground
      if (f.cooldowns[1] <= 0 && facing && tg.onGround && d < THUNDER_CLAP.length - 2 && usePower()) { it.p2 = true; return; }
      if (f.cooldowns[0] <= 0 && facing && d > 2 && d < DASH_LENGTH && !this.smashAhead(tg.pos) && usePower()) { it.p1 = true; return; }
      // coming back from running away: turn around before striking
      if (!facing && Math.min(...f.cooldowns) <= 0) { this.aimAt = tg; return; }
    }
    if (id === 'bomby') {
      const reach = BOUNCING_BOMB.skips.map((n) => n * BOUNCING_BOMB.distance), r = BOUNCING_BOMB.hole.radius;
      if (f.cooldowns[0] <= 0 && f.onGround && tg.onGround && d > reach[0] - r && d < reach.at(-1) + r && usePower()) {
        // the bomb goes where he faces, so aim first
        this.aimAt = tg;
        it.p1 = true;
        return;
      }
      if (f.cooldowns[1] <= 0 && d < CHASING_BOMB.range && usePower()) { it.p2 = true; return; }
    }
    if (id === 'mystery') {
      // the slam needs someone in front of him, on the ground
      if (f.cooldowns[0] <= 0 && f.onGround && facing && tg.onGround && d < HEAD_SLAM.length - 1 && usePower()) { it.p1 = true; return; }
      if (f.cooldowns[1] <= 0 && f.onGround && d > 1.5 && d < SNIFF_BITE.range - 0.5 && usePower() && Math.random() < 0.6) { it.p2 = true; return; }
    }
    // long arms land a punch from farther away
    if (d < (id === 'mystery' ? 2.1 : 1.7) && Math.random() < L.attackRate) { it.attack = true; return; }
    if (tg.onGround === false && d < 2.5 && Math.random() < 0.3) it.jump = true;
    if (this.incomingFire() && Math.random() < L.block) it.jump = true;
  }

  incomingFire() {
    const f = this.f;
    for (const p of this.m.projectiles) {
      if (p.owner === f || p.dead) continue;
      const dx = f.pos.x - p.pos.x, dz = f.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 6 && (dx * p.vel.x + dz * p.vel.z) > 0) return true;
    }
    return false;
  }
}
