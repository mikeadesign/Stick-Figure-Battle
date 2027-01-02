import * as THREE from 'three';
import { Fighter } from './fighter.js';
import { CHARACTERS, attachScythe, randomLandSpot } from './characters.js';
import { Particles } from '../fx/particles.js';
import { FX, Burst, makeScythe, getGlowTex } from '../fx/vfx.js';
import { AI } from './ai.js';
import { clamp, damp } from '../util/noise.js';
import { freeObject } from '../util/free.js';

// Every fighter except the ones already taken, in random order. A match has four
// spots and there are more fighters than that, so someone sits out each time.
export function shuffledFighters(taken = []) {
  const left = CHARACTERS.map((_, i) => i).filter((i) => !taken.includes(i));
  for (let i = left.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [left[i], left[j]] = [left[j], left[i]];
  }
  return left;
}

const SPAWNS = [[0, 5.5], [5.5, 0], [0, -5.5], [-5.5, 0]];

export class Match {
  // slots: [{ ci, human, device, num, team }] in HUD order, humans first.
  // Without slots it builds the classic setup: one human (or none in the
  // demo) against three computer fighters.
  constructor(stage, { slots, playerChar = 0, difficulty = 'normal', teams = false, audio, ui, demo = false } = {}) {
    this.stage = stage;
    this.scene = stage.scene;
    this.terrain = stage.terrain;
    this.colliders = stage.colliders;
    this.camera = stage.camera;
    this.audio = audio;
    this.ui = ui;
    this.demo = demo;
    this.particles = new Particles(this.scene);
    this.fx = new FX(this.scene, this.terrain, this.particles, this.camera);
    this.fighters = [];
    this.projectiles = [];
    this.cracks = [];
    this.scorches = [];
    this.bombs = []; // skipping ones only, see bombs.js
    this.holes = [];
    this.bites = [];
    this.time = 0;
    this.dt = 0;
    this.hitstop = 0;
    this.slowmo = 0;
    this.shakeAmt = 0;
    this.shakeT = 0;
    this.quakeT = 0;
    this.phase = 'countdown';
    this.phaseT = 0;
    this.winner = null;
    this.winnerTeam = -1;
    this.difficulty = difficulty;
    this.teams = !!teams;
    this.lastCount = 4;

    if (!slots) {
      const order = [playerChar, ...shuffledFighters([playerChar])].slice(0, 4);
      slots = order.map((ci, i) => ({ ci, human: i === 0 && !demo, device: 'all', num: 1, team: i < 2 ? 0 : 1 }));
    }
    this.slots = slots;
    slots.forEach((sl, slot) => {
      const def = CHARACTERS[sl.ci];
      const f = new Fighter(this, def, slot, !!sl.human, { num: sl.num, team: this.teams ? sl.team : -1 });
      f.device = sl.device || 'all';
      if (def.accessory) def.accessory(f.rig);
      const [x, z] = SPAWNS[slot];
      f.spawn(x, z, Math.atan2(-x, -z));
      if (!f.isPlayer) f.ai = new AI(f, this, difficulty);
      this.fighters.push(f);
    });
    this.humans = this.fighters.filter((f) => f.isPlayer);
    // the first human, kept for code that only cares about one player
    this.player = this.humans[0] || this.fighters[0];

    // scythe pickup for the Reaper
    this.scythe = { cooldown: 3.5, obj: null, pos: null };

    this.camTarget = new THREE.Vector3();
    this.camPos = new THREE.Vector3(0, 22, 30);
    this.camDist = 26;
    this.camLook = new THREE.Vector3();
    this.initCamera();
  }

  // ------------------------------------------------------------ helpers used by powers
  sfx(name, pos, pitch) { if (this.audio) this.audio.play(name, pos ? this.panFor(pos) : 0, pitch); }
  panFor(pos) { const v = pos.clone().project(this.camera); return clamp(v.x, -1, 1) * 0.6; }
  shake(a, t) { this.shakeAmt = Math.max(this.shakeAmt, a); this.shakeT = Math.max(this.shakeT, t); }
  announce(text, color) { if (this.ui) this.ui.announce(text, color); }
  flash(color, t) { if (this.ui) this.ui.flash(color, t); }

  // Teammates can't hurt each other. Outside team mode nobody is an ally.
  allies(a, b) { return this.teams && a !== b && a.team === b.team; }

  hit(attacker, target, o) {
    if (target.out || target === attacker) return 0;
    if (this.allies(attacker, target)) {
      // a teammate's hit breaks you out of chains instead of hurting you
      if (target.state === 'trapped' && target.trappedT > 0.05) {
        target.trappedT = 0.001;
        this.particles.hitSpark(target.chest(), '#9fd2ff', 10);
        this.sfx('clank', target.pos, 1.2);
        this.announce(`${attacker.name} freed ${target.name}!`, '#9fd2ff');
      }
      return 0;
    }
    if (target.invuln > 0 || ['respawn', 'holefall', 'flung', 'dying'].includes(target.state)) return 0;
    const sh = target.data.shield;
    // where the attack came from, for moves that can carry the attacker past the target
    const from = o.from || attacker.pos;
    if (!o.noBlock && sh && sh.blocks(from)) {
      // tentacles slap the attacker back
      const away = from.clone().sub(target.pos).setY(0).normalize();
      attacker.vel.addScaledVector(away, 7);
      attacker.vel.y = 3;
      attacker.onGround = false;
      if (attacker.action) attacker.endAction();
      attacker.state = 'hitstun'; attacker.hitstun = 0.35;
      const p = target.chest().addScaledVector(away, 1.1);
      this.particles.hitSpark(p, '#d9a6ff', 10);
      this.fx.add(new Burst(this.fx, p, { color: '#c48bff', size: 1.0 }));
      this.sfx('block', p);
      this.hitstop = 0.05;
      return 0;
    }
    const dir = o.dir ? o.dir.clone() : target.pos.clone().sub(attacker.pos);
    dir.y = 0;
    if (dir.lengthSq() < 1e-4) dir.copy(attacker.forward());
    const kb = target.takeHit(attacker, { ...o, dir: dir.normalize() });
    if (!kb) return 0;
    const p = target.chest();
    if (o.at) p.lerp(o.at, 0.6);
    const big = kb > 10.5;
    this.particles.hitSpark(p, o.color || '#fff6c2', big ? 16 : 8, big ? 1.4 : 1);
    this.fx.add(new Burst(this.fx, p, { color: o.color || (big ? '#ffffff' : '#ffd84a'), size: big ? 1.35 : 0.8, dur: big ? 0.24 : 0.16 }));
    this.sfx(big ? 'smash' : 'hit', p, 0.9 + Math.random() * 0.2);
    this.shake(big ? 0.55 : 0.18, big ? 0.3 : 0.12);
    this.hitstop = Math.max(this.hitstop, big ? 0.11 : 0.055);
    if (target.isPlayer || attacker.isPlayer) this.shake(big ? 0.7 : 0.22, big ? 0.35 : 0.14);
    return kb;
  }

  addProjectile(p, opts) { p.opts = opts; this.projectiles.push(p); this.fx.add(p); }

  onHeartLost(f, reason) {
    if (f.def.onHeartLost) f.def.onHeartLost(f);
    if (this.ui) this.ui.heartLost(f);
    this.sfx('heart', f.pos);
    if (f.hearts > 0) this.announce(`${f.name} lost a heart!`, f.def.color);
    void reason;
  }

  onEliminated(f) {
    this.announce(`${f.name} is OUT!`, f.def.color);
    this.sfx('out');
    const alive = this.fighters.filter((x) => !x.out);
    const over = this.teams ? new Set(alive.map((x) => x.team)).size <= 1 : alive.length <= 1;
    if (over && this.phase === 'fight') {
      this.phase = 'end';
      this.phaseT = 0;
      // in team mode the camera follows the winning team's best placed fighter
      this.winner = alive.find((x) => x.isPlayer) || alive[0] || null;
      this.winnerTeam = this.teams && this.winner ? this.winner.team : -1;
      this.slowmo = 1.2;
    }
  }

  respawn(f) {
    const spot = randomLandSpot(this, null, 0);
    f.pos.set(spot.x, spot.y + 10, spot.z);
    f.vel.set(0, -2, 0);
    f.damage = 0;
    f.state = 'respawn';
    f.onGround = false;
    f.rig.root.visible = true;
    f.rig.cloth.visible = true;
    f.rig.scarf.initialized = false;
    f.spin = 0;
    f.setExpression('normal');
    this.particles.emit({ pos: spot.clone().setY(spot.y + 0.2), size: 3, sizeEnd: 0.5, life: 1.2, color: f.def.color, alpha: 0.7, alphaEnd: 0, kind: 3, additive: true });
  }

  // ------------------------------------------------------------ scythe pickup
  removeScythe() {
    const S = this.scythe;
    if (!S.obj) return;
    this.scene.remove(S.obj);
    freeObject(S.obj);
    S.obj = null;
  }

  updateScythe(dt) {
    const reaper = this.fighters.find((f) => f.def.id === 'reaper');
    const S = this.scythe;
    if (!reaper || reaper.out) { this.removeScythe(); return; }
    if (reaper.data.hasScythe) return;
    if (!S.obj) {
      S.cooldown -= dt;
      if (S.cooldown <= 0) {
        const spot = randomLandSpot(this, reaper.pos, 5);
        const g = new THREE.Group();
        const sc = makeScythe();
        sc.scale.setScalar(0.9);
        g.add(sc);
        const bcv = document.createElement('canvas'); bcv.width = 4; bcv.height = 128;
        const bctx = bcv.getContext('2d');
        const bg = bctx.createLinearGradient(0, 0, 0, 128);
        bg.addColorStop(0, 'rgba(255,255,255,0)'); bg.addColorStop(0.7, 'rgba(255,255,255,0.5)'); bg.addColorStop(1, 'rgba(255,255,255,1)');
        bctx.fillStyle = bg; bctx.fillRect(0, 0, 4, 128);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 7, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#8a50f0', map: new THREE.CanvasTexture(bcv), transparent: true, opacity: 0.1, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        beam.position.y = 3.5;
        g.add(beam);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTex(), color: '#b37aff', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
        glow.scale.setScalar(2.6);
        glow.position.y = 1.3;
        g.add(glow);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.9, 40), new THREE.MeshBasicMaterial({ color: '#c79bff', transparent: true, opacity: 0.9, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06;
        g.add(ring);
        g.position.copy(spot);
        g.userData = { sc, beam, ring, glow };
        this.scene.add(g);
        S.obj = g; S.pos = spot;
        this.particles.smoke(spot, '#7a4aa8', 8, 1.0);
        this.sfx('appear', spot);
        this.announce('A scythe appeared!', '#c79bff');
      }
      return;
    }
    const u = S.obj.userData;
    u.sc.position.y = 1.0 + Math.sin(this.time * 2.5) * 0.15;
    u.sc.rotation.y += dt * 1.8;
    u.ring.scale.setScalar(1 + Math.sin(this.time * 4) * 0.08);
    u.beam.material.opacity = 0.08 + Math.sin(this.time * 3) * 0.025;
    if (Math.random() < dt * 6) this.particles.emit({ pos: S.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.1, (Math.random() - 0.5) * 1.2)), vel: new THREE.Vector3(0, 1.5 + Math.random(), 0), life: 1, size: 0.2, sizeEnd: 0, color: '#d6b4ff', alpha: 1, alphaEnd: 0, kind: 1, additive: true });
    if (reaper.state === 'normal' && Math.hypot(reaper.pos.x - S.pos.x, reaper.pos.z - S.pos.z) < 1.1 && reaper.pos.y < S.pos.y + 1.5) {
      this.removeScythe();
      attachScythe(reaper);
      reaper.startAction('pickup', { len: 0.8 });
      this.particles.smoke(S.pos, '#7a4aa8', 10, 1.2);
      this.particles.hitSpark(reaper.chest(), '#d6b4ff', 24, 1.4);
      this.sfx('powerup', reaper.pos);
      this.announce(`${reaper.name} has the SCYTHE!`, '#c79bff');
      this.flash('#b37aff', 0.25);
    }
  }

  // ------------------------------------------------------------ update
  // intents is either one intent for this.player (single human, and the test
  // scripts) or an array of intents indexed by fighter slot.
  update(rawDt, intents) {
    let dt = Math.min(rawDt, 1 / 20);
    // time effects
    if (this.hitstop > 0) { this.hitstop -= dt; dt *= 0.04; }
    if (this.slowmo > 0) { this.slowmo -= rawDt; dt *= 0.3; }
    this.dt = dt;
    this.time += dt;
    this.phaseT += rawDt;

    if (this.phase === 'countdown') {
      const n = Math.ceil(2.4 - this.phaseT);
      if (n !== this.lastCount && n > 0) { this.lastCount = n; if (this.ui) this.ui.countdown(String(n)); this.sfx('tick'); }
      if (this.phaseT >= 2.4) { this.phase = 'fight'; this.phaseT = 0; if (this.ui) this.ui.countdown('FIGHT!'); this.sfx('go'); }
    }

    // late in the match the tide comes in and the island shrinks
    if (this.phase === 'fight') {
      this.fightT = (this.fightT || 0) + dt;
      if (this.fightT > 100 && !this.tideAnnounced) { this.tideAnnounced = true; this.announce('The tide is rising!', '#7fdcff'); this.sfx('appear'); }
      if (this.fightT > 100) this.terrain.water = Math.min(1.75, (this.fightT - 100) / 70 * 0.85);
    }
    const fighting = this.phase === 'fight' || this.phase === 'end';
    for (const f of this.fighters) {
      if (!fighting) { f.intent = {}; }
      else if (f.isPlayer) f.intent = (Array.isArray(intents) ? intents[f.index] : f === this.player ? intents : null) || {};
      else if (f.ai) f.intent = f.ai.think(dt);
      const won = f === this.winner || (this.winnerTeam >= 0 && f.team === this.winnerTeam && !f.out);
      if (this.phase === 'end' && won && this.phaseT > 1.2) {
        f.intent = {};
        if (f.state === 'normal' && f.onGround && !f.action) f.state = 'victory';
        // turn to face the camera for the victory pose
        f.targetYaw = Math.atan2(this.camera.position.x - f.pos.x, this.camera.position.z - f.pos.z);
      }
      f.update(dt);
    }

    this.resolveHitboxes();
    this.resolveProjectiles();
    this.cracks = this.cracks.filter((c) => c.update(this, dt));
    this.scorches = this.scorches.filter((s) => s.update(this, dt));
    this.bombs = this.bombs.filter((b) => b.update(this, dt));
    this.holes = this.holes.filter((h) => h.update(this, dt));
    this.bites = this.bites.filter((b) => b.update(this, dt));
    this.separate();
    if (fighting) this.updateScythe(dt);

    this.particles.update(dt);
    this.fx.update(dt);
    this.quakeT = Math.max(0, this.quakeT - dt);
    this.updateCamera(rawDt);
    if (this.ui) this.ui.updateHud(this);
  }

  resolveHitboxes() {
    const tmp = new THREE.Vector3();
    for (const a of this.fighters) {
      const act = a.action;
      if (!act || !act.hitboxes.length || a.state !== 'normal') continue;
      for (const hb of act.hitboxes) {
        if (act.t < hb.from || act.t > hb.to) continue;
        a.hitboxWorld(hb.joint, tmp);
        for (const t of this.fighters) {
          if (t === a || t.out || hb.hit.has(t)) continue;
          // distance from hitbox to target's body (vertical segment)
          const s = t.def.scale || 1;
          const y0 = t.pos.y + 0.25 * s, y1 = t.pos.y + 2.0 * s;
          const cy = clamp(tmp.y, y0, y1);
          const d = Math.hypot(tmp.x - t.pos.x, tmp.y - cy, tmp.z - t.pos.z);
          if (d < hb.radius + 0.3) {
            hb.hit.add(t);
            this.hit(a, t, { dmg: hb.dmg, kb: hb.kb, up: hb.up, at: tmp.clone(), dir: t.pos.clone().sub(a.pos).add(a.forward().multiplyScalar(0.8)) });
          }
        }
      }
    }
  }

  resolveProjectiles() {
    this.projectiles = this.projectiles.filter((p) => {
      if (p.dead) return false;
      for (const t of this.fighters) {
        if (t === p.owner || t.out || t.invuln > 0 || this.allies(p.owner, t)) continue;
        const c = t.chest();
        if (c.distanceTo(p.pos) < (p.opts.radius || 0.7) + 0.3 * (t.def.scale || 1)) {
          // shield blocks projectiles too
          if (t.data.shield && t.data.shield.blocks(p.pos)) {
            this.particles.hitSpark(p.pos, '#d9a6ff', 12);
            this.sfx('block', p.pos);
            p.explode();
            return false;
          }
          this.hit(p.owner, t, { ...p.opts, dir: p.vel.clone() });
          p.explode();
          this.sfx('boom', p.pos, 1.3);
          return false;
        }
      }
      return !p.dead;
    });
  }

  separate() {
    const F = this.fighters;
    for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) {
      const a = F[i], b = F[j];
      if (a.out || b.out || a.state === 'dying' || b.state === 'dying' || a.state === 'trapped' || b.state === 'trapped') continue;
      if (Math.abs(a.pos.y - b.pos.y) > 1.4) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      const r = 0.95;
      if (d < r && d > 1e-4) {
        const push = (r - d) * 0.5;
        a.pos.x -= (dx / d) * push; a.pos.z -= (dz / d) * push;
        b.pos.x += (dx / d) * push; b.pos.z += (dz / d) * push;
      }
    }
  }

  // ------------------------------------------------------------ camera
  initCamera() {
    this.updateCamera(1, true);
  }

  updateCamera(dt, snap = false) {
    const alive = this.fighters.filter((f) => !f.out && f.state !== 'dying');
    const pts = alive.length ? alive : this.fighters;
    const c = new THREE.Vector3();
    let wsum = 0;
    for (const f of pts) { const w = f.isPlayer ? 1.6 : 1; c.addScaledVector(f.pos, w); wsum += w; }
    c.divideScalar(wsum || 1);
    let spread = 0;
    for (const f of pts) spread = Math.max(spread, Math.hypot(f.pos.x - c.x, (f.pos.z - c.z) * 1.25));
    // keep the island center in view
    c.lerp(new THREE.Vector3(0, c.y, 0), 0.25);
    c.y = Math.max(c.y, 0.8) + 0.5;
    // fighters sit a little above screen center, clear of the HUD
    const aspect = this.camera.aspect || 1.6;
    c.z += aspect > 1.9 ? 2.0 : aspect < 1 ? 0.6 : 1.4;
    let dist = clamp(12.5 + spread * 1.25, 16, 31);
    // tall screens show less width, so pull back to keep everyone in view
    const asp = this.camera.aspect || 1.6;
    if (asp < 1.3) dist *= Math.pow(1.3 / asp, 0.68);
    if (this.phase === 'end' && this.winner && this.phaseT > 1.2) {
      // winner sits left of center, the results panel takes the right
      c.copy(this.winner.pos).add(new THREE.Vector3(asp < 1 ? 0 : 1.6, asp < 1 ? 0.4 : 1.0, 0));
      dist = asp < 1 ? 11 : 7.5;
    }
    const k = snap ? 1 : 1 - Math.exp(-3 * dt);
    this.camTarget.lerp(c, k);
    this.camDist += (dist - this.camDist) * (snap ? 1 : 1 - Math.exp(-2 * dt));
    const pitch = this.phase === 'end' && this.phaseT > 1.2 ? 0.3 : 0.62;
    const dir = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
    const pos = this.camTarget.clone().addScaledVector(dir, this.camDist);
    // shake
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      // smooth layered sines read as a jolt instead of a buzz
      const a = this.shakeAmt * Math.min(1, this.shakeT * 4) * 0.22;
      const t = this.time * 38;
      pos.x += (Math.sin(t * 1.0 + 1.3) + Math.sin(t * 2.31 + 0.4) * 0.5) * a;
      pos.y += (Math.sin(t * 1.17 + 2.1) + Math.sin(t * 2.7 + 3.3) * 0.5) * a;
      pos.z += Math.sin(t * 0.93 + 0.7) * a * 0.5;
      if (this.shakeT <= 0) this.shakeAmt = 0;
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(this.camTarget);
    if (this.quakeT > 0) this.camera.rotation.z += Math.sin(this.time * 60) * this.quakeT * 0.03;
    this.particles.setScale(this.stage.renderer.domElement.height * 0.9);
  }

  dispose() {
    this.terrain.water = 0;
    for (const f of this.fighters) f.dispose();
    this.fx.clear();
    this.particles.dispose(this.scene);
    this.removeScythe();
  }
}

export { CHARACTERS, damp };
