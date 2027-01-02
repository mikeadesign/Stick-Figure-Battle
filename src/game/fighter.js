import * as THREE from 'three';
import { StickRig, DIM } from './rig.js';
import * as Poses from './poses.js';
import { DizzyStars, makeBlobShadow } from '../fx/vfx.js';
import { clamp } from '../util/noise.js';
import { freeObject } from '../util/free.js';

const GRAVITY = 28;
// Red and Blue teams, picked to stand apart from the fighters' own colors
export const TEAM_COLORS = ['#ff2d55', '#2b5cff'];
export const TEAM_NAMES = ['Red Team', 'Blue Team'];
const _v = new THREE.Vector3();

export class Fighter {
  // opts.num is the player number shown over a human's head (P1 to P4).
  // opts.team is 0 or 1 in team mode, -1 otherwise.
  constructor(match, def, index, isPlayer, { num = 1, team = -1 } = {}) {
    this.match = match;
    this.def = def;
    this.index = index;
    this.isPlayer = isPlayer;
    this.num = num;
    this.team = team;
    const teamColor = team >= 0 ? TEAM_COLORS[team] : null;
    this.name = def.name;
    this.rig = new StickRig(def);
    match.scene.add(this.rig.root);
    match.scene.add(this.rig.cloth);
    this.rig.root.traverse((o) => { o.renderOrder = 20; });
    this.rig.scarf.mesh.renderOrder = 20;
    this.blob = makeBlobShadow();
    match.scene.add(this.blob);
    // team ring under the feet so everyone can find their fighter
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40), new THREE.MeshBasicMaterial({ color: teamColor || def.color, transparent: true, opacity: 0.85, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 2;
    match.scene.add(this.ring);

    if (isPlayer) {
      this.rig.markAsPlayer(def.color);
      // a filled glowing disc and a spinning dashed ring under the player's feet
      const dcv = document.createElement('canvas'); dcv.width = dcv.height = 256;
      const dctx = dcv.getContext('2d');
      const dg = dctx.createRadialGradient(128, 128, 20, 128, 128, 128);
      dg.addColorStop(0, 'rgba(255,255,255,0.0)'); dg.addColorStop(0.55, 'rgba(255,255,255,0.35)'); dg.addColorStop(0.8, 'rgba(255,255,255,0.75)'); dg.addColorStop(1, 'rgba(255,255,255,0)');
      dctx.fillStyle = dg; dctx.fillRect(0, 0, 256, 256);
      dctx.strokeStyle = '#ffffff'; dctx.lineWidth = 14; dctx.setLineDash([30, 18]);
      dctx.beginPath(); dctx.arc(128, 128, 112, 0, Math.PI * 2); dctx.stroke();
      const dtex = new THREE.CanvasTexture(dcv);
      this.playerDisc = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), new THREE.MeshBasicMaterial({ map: dtex, color: teamColor || def.color, transparent: true, depthWrite: false, toneMapped: false }));
      this.playerDisc.rotation.x = -Math.PI / 2;
      this.playerDisc.renderOrder = 2;
      match.scene.add(this.playerDisc);
      // a bobbing arrow over the human player's head
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
      const ctx = cv.getContext('2d');
      ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(24, 40); ctx.lineTo(104, 40); ctx.lineTo(64, 104); ctx.closePath();
      ctx.fillStyle = def.color; ctx.fill(); ctx.lineWidth = 10; ctx.strokeStyle = '#17171c'; ctx.stroke();
      ctx.font = '900 38px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#17171c'; ctx.lineWidth = 7;
      ctx.strokeText('P' + num, 64, 28); ctx.fillText('P' + num, 64, 28);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      this.marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
      this.marker.scale.setScalar(0.75);
      this.marker.renderOrder = 30;
      match.scene.add(this.marker);
    }
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.targetYaw = 0;
    this.onGround = false;
    this.airJumps = 1;
    this.hearts = 3;
    this.damage = 0;
    this.state = 'normal';
    this.t = 0;
    this.pose = Poses.stance(0);
    this.action = null;
    this.hitstun = 0;
    this.stunT = 0;
    this.trappedT = 0;
    this.invuln = 0;
    this.cooldowns = [0, 0];
    this.comboIdx = 0;
    this.comboWindow = 0;
    this.runPhase = 0;
    this.landT = 0;
    this.flipT = -1;
    this.spin = 0;
    this.spinRate = 0;
    this.respawnT = 0;
    this.lastHitBy = null;
    this.hitboxes = [];
    this.data = {};       // per character state (scythe, shield, ...)
    this.intent = null;
    this.expression = 'normal';
    this.alive = true;
    this.placeOut = 0;
  }

  get out() { return this.state === 'out'; }
  get canAct() { return this.state === 'normal' && !this.action; }
  get grounded() { return this.onGround; }
  forward(out = new THREE.Vector3()) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  headWorld(out = new THREE.Vector3()) { return this.rig.head.getWorldPosition(out); }
  chest(out = new THREE.Vector3()) { return out.copy(this.pos).add(_v.set(0, 1.25 * (this.def.scale || 1), 0)); }

  spawn(x, z, yaw) {
    this.pos.set(x, this.match.terrain.heightAt(x, z), z);
    this.vel.set(0, 0, 0);
    this.yaw = this.targetYaw = yaw;
    this.state = 'normal';
    this.onGround = true;
    this.rig.root.visible = true;
    this.rig.cloth.visible = true;
    this.rig.scarf.initialized = false;
  }

  // ---------------------------------------------------------------- actions
  startAction(name, opts = {}) {
    const keys = opts.keys || Poses.ACTIONS[name];
    const len = opts.len ?? keys[keys.length - 1][0];
    this.action = {
      name, keys, len, t: 0,
      lockMove: opts.lockMove ?? true,
      moveMult: opts.moveMult ?? 0,
      events: (opts.events || []).map(([t, fn]) => ({ t, fn, done: false })),
      onUpdate: opts.onUpdate, onEnd: opts.onEnd,
      hitboxes: (opts.hitboxes || []).map((h) => ({ ...h, hit: new Set() })),
      base: opts.base || null,
      airOk: opts.airOk,
      cancelOnLand: opts.cancelOnLand,
    };
    return this.action;
  }

  endAction() {
    const a = this.action;
    this.action = null;
    if (a && a.onEnd) a.onEnd(this);
  }

  // Turn to the nearest opponent in front of us when attacking.
  aimAssist(range = 3.6, cone = 1.9) {
    let best = null, bd = range;
    for (const o of this.match.fighters) {
      if (o === this || o.out || o.state === 'respawn') continue;
      // skip teammates, unless they're in chains and need a hit to get out
      if (this.match.allies(this, o) && o.state !== 'trapped') continue;
      const dx = o.pos.x - this.pos.x, dz = o.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > bd) continue;
      const a = Math.atan2(dx, dz) - this.yaw;
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > cone) continue;
      bd = d; best = o;
    }
    if (best) this.yaw = this.targetYaw = Math.atan2(best.pos.x - this.pos.x, best.pos.z - this.pos.z);
    return best;
  }

  basicAttack() {
    const def = this.def;
    if (!this.onGround) {
      this.startAction('airKick', {
        lockMove: false, moveMult: 0.6, airOk: true, cancelOnLand: true,
        hitboxes: [{ joint: 'rFoot', from: 0.06, to: 0.4, radius: 0.55, dmg: def.dmg * 1.3, kb: 7, up: 0.3 }],
      });
      this.match.sfx('whoosh', this.pos);
      return;
    }
    if (def.attackStyle === 'scythe' && this.data.hasScythe) {
      this.aimAssist(4.2);
      this.startAction('scytheSwing', {
        moveMult: 0.15,
        hitboxes: [{ joint: 'scythe', from: 0.12, to: 0.26, radius: 1.05, dmg: 9, kb: 9, up: 0.5 }],
        events: [[0.1, () => this.match.sfx('scythe', this.pos)]],
      });
      return;
    }
    this.aimAssist();
    const chain = ['jab', 'cross', 'kick'];
    const name = this.comboWindow > 0 ? chain[this.comboIdx % 3] : 'jab';
    this.comboIdx = this.comboWindow > 0 ? this.comboIdx + 1 : 1;
    this.comboWindow = 0.6;
    const isKick = name === 'kick';
    const joint = name === 'jab' ? 'lHand' : name === 'cross' ? 'rHand' : 'rFoot';
    const dmg = def.dmg * (isKick ? 1.6 : 1);
    const kb = isKick ? 7.5 : 3.2;
    this.startAction(name, {
      moveMult: 0.2,
      hitboxes: [{ joint, from: isKick ? 0.12 : 0.04, to: isKick ? 0.28 : 0.14, radius: isKick ? 0.55 : 0.45, dmg, kb, up: isKick ? 0.45 : 0.15, lunge: isKick ? 0 : 0 }],
      events: [[0.02, () => { this.vel.addScaledVector(this.forward(_v), isKick ? 2.5 : 3.5); this.match.sfx('whoosh', this.pos, 0.5); }]],
    });
  }

  // Where a hitbox is right now. Hands and feet are measured on the plain
  // joints, so they stay put however the fighter is drawn.
  hitboxWorld(name, out = new THREE.Vector3()) {
    const limb = { Hand: 'hand', Foot: 'foot' }[name.slice(1)];
    return limb ? this.rig.hitPoint(limb, name[0], out) : this.jointWorld(name, out);
  }

  // Where a hand or foot is drawn right now, for effects.
  jointWorld(name, out = new THREE.Vector3()) {
    const r = this.rig;
    switch (name) {
      case 'lHand': return r.arms.l.hand.getWorldPosition(out);
      case 'rHand': return r.arms.r.hand.getWorldPosition(out);
      case 'lFoot': return r.legs.l.foot.getWorldPosition(out);
      case 'rFoot': return r.legs.r.foot.getWorldPosition(out);
      case 'scythe': {
        // the blade sweeps in front: use a point ahead of the chest along facing
        this.chest(out);
        return out.addScaledVector(this.forward(_v), 1.15);
      }
      default: return this.chest(out);
    }
  }

  // ---------------------------------------------------------------- damage
  takeHit(attacker, o) {
    if (this.out || this.invuln > 0 || this.state === 'respawn' || this.state === 'holefall' || this.state === 'flung') return false;
    const wasTrapped = this.state === 'trapped';
    this.damage = Math.min(999, this.damage + o.dmg);
    this.lastHitBy = attacker;
    const weight = this.def.weight || 1;
    const kb = ((o.kb ?? 4) + this.damage * (o.growth ?? 0.13) * (o.kb > 2 ? 1 : 0.4)) / weight * (wasTrapped ? 1.2 : 1);
    const dir = o.dir.clone().setY(0).normalize();
    this.vel.copy(dir.multiplyScalar(kb));
    this.vel.y = (o.up ?? 0.3) * kb + 3;
    this.onGround = false;
    this.pos.y += 0.05;
    if (this.action) this.endAction();
    this.trappedT = 0;
    if (wasTrapped) this.trapImmuneUntil = this.t + 3;
    this.yaw = this.targetYaw = Math.atan2(-o.dir.x, -o.dir.z);
    if (o.stun) {
      this.stunT = o.stun;
    }
    if (kb > 10.5) {
      this.state = 'launched';
      this.spinRate = (8 + kb * 0.6) * (Math.random() < 0.5 ? -1 : 1);
      this.hitstun = 0.4 + kb * 0.035;
    } else {
      this.state = 'hitstun';
      this.hitstun = 0.18 + kb * 0.028;
    }
    this.setExpression('scared');
    if (this.def.onHurt) this.def.onHurt(this);
    return kb;
  }

  // Damage from standing on burning ground. It hurts without knocking anyone
  // around, so it doesn't stop what they are doing or break chains.
  burn(attacker, dmg) {
    this.damage = Math.min(999, this.damage + dmg);
    this.lastHitBy = attacker;
    this.match.particles.fire(this.pos.clone().setY(this.pos.y + 0.4), 8, 0.9);
    this.match.sfx('sizzle', this.pos);
  }

  stun(t) {
    if (this.out || this.invuln > 0 || this.state === 'respawn' || this.state === 'holefall' || this.state === 'flung') return;
    if (this.action) this.endAction();
    this.state = 'stunned';
    this.stunT = Math.max(this.stunT, t);
    if (!this.stars) {
      this.stars = this.match.fx.add(new DizzyStars(this.match.fx, this, () => (this.state === 'stunned' ? this.stunT : 0)));
      const prevUpdate = this.stars.update.bind(this.stars);
      this.stars.update = (dt) => { const r = prevUpdate(dt); if (!r) this.stars = null; return r; };
    }
  }

  trap(t) {
    if (this.out || this.invuln > 0 || this.state === 'respawn' || this.t < (this.trapImmuneUntil || 0)) return false;
    if (this.action) this.endAction();
    this.state = 'trapped';
    this.trappedT = t;
    this.vel.set(0, 0, 0);
    return true;
  }

  setExpression(e) {
    if (this.expression === e) return;
    this.expression = e;
    this.rig.setExpression(e);
  }

  loseHeart(reason) {
    this.hearts = Math.max(0, this.hearts - 1);
    this.match.onHeartLost(this, reason);
  }

  splashOut() {
    if (this.state === 'dying' || this.out) return;
    this.match.particles.splash(new THREE.Vector3(this.pos.x, this.match.terrain.water, this.pos.z), 1.2);
    this.match.sfx('splash', this.pos);
    this.match.shake(0.35, 0.4);
    this.state = 'dying';
    this.respawnT = 1.4;
    this.rig.root.visible = false;
    this.rig.cloth.visible = false;
    this.endActionSilently();
    this.loseHeart('splash');
  }

  endActionSilently() { if (this.action) this.endAction(); }

  // ---------------------------------------------------------------- update
  update(dt) {
    this.t += dt;
    if (this.state === 'out') { this.hideVisuals(); return; }

    const m = this.match;
    const T = m.terrain;
    this.invuln = Math.max(0, this.invuln - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    this.landT = Math.max(0, this.landT - dt);
    for (let i = 0; i < 2; i++) this.cooldowns[i] = Math.max(0, this.cooldowns[i] - dt * (this.cooldownMult || 1));
    if (this.def.tick) this.def.tick(this, dt);

    const intent = this.intent || {};

    // --- state timers
    switch (this.state) {
      case 'dying':
        this.respawnT -= dt;
        if (this.respawnT <= 0) {
          if (this.hearts <= 0) { this.state = 'out'; this.hideVisuals(); m.onEliminated(this); return; }
          m.respawn(this);
        }
        return;
      case 'hitstun':
        this.hitstun -= dt;
        if (this.hitstun <= 0 && this.onGround) this.recover();
        break;
      case 'launched':
        this.hitstun -= dt;
        this.spin += this.spinRate * dt;
        if (this.onGround && this.hitstun <= 0) this.recover();
        break;
      case 'stunned':
        this.stunT -= dt;
        if (this.stunT <= 0) this.recover();
        break;
      case 'trapped':
        this.trappedT -= dt;
        if (this.trappedT <= 0) { this.recover(); this.invuln = 0.4; this.trapImmuneUntil = this.t + 3; }
        break;
      case 'respawn':
        this.respawnT -= dt;
        break;
      default: break;
    }

    // --- control
    const controllable = this.state === 'normal';
    let wish = _v.set(0, 0, 0);
    if (controllable) {
      wish.set(intent.mx || 0, 0, intent.mz || 0);
      if (wish.lengthSq() > 1) wish.normalize();
      let mult = 1;
      if (this.action) mult = this.action.moveMult;
      if (this.data.shieldUp) mult = Math.min(mult, 0.45);
      if (this.data.rooted) mult = 0;
      const speed = this.def.speed * mult;
      const accel = this.onGround ? 60 : 22;
      const tx = wish.x * speed, tz = wish.z * speed;
      const k = 1 - Math.exp(-accel / Math.max(1, this.def.speed) * dt);
      if (this.onGround || wish.lengthSq() > 0.01) {
        this.vel.x += (tx - this.vel.x) * k;
        this.vel.z += (tz - this.vel.z) * k;
      }
      if (wish.lengthSq() > 0.04 && (!this.action || !this.action.lockMove || this.action.moveMult > 0) && !this.data.rooted) {
        this.targetYaw = Math.atan2(wish.x, wish.z);
      }
      // inputs
      if (!this.action) {
        if (intent.jump) this.jump();
        else if (intent.attack) this.basicAttack();
        else if (intent.p1 && this.cooldowns[0] <= 0) this.def.powers[0].use(this, m);
        else if (intent.p2 && this.cooldowns[1] <= 0) this.def.powers[1].use(this, m);
      } else if (this.action && intent.jump && this.action.name !== 'airKick' && this.action.cancelable) {
        this.endAction(); this.jump();
      }
      if (intent.p2Held !== undefined && this.def.powers[1].held) this.def.powers[1].held(this, m, intent);
    } else {
      // no control: friction on the ground, a little air drag otherwise
      if (this.onGround) { const f = Math.exp(-(this.state === 'trapped' ? 20 : 7) * dt); this.vel.x *= f; this.vel.z *= f; }
      else if (this.state === 'launched') { const f = Math.exp(-0.35 * dt); this.vel.x *= f; this.vel.z *= f; }
    }

    // turn smoothly
    let dy = this.targetYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * (1 - Math.exp(-18 * dt));

    // --- action timeline
    if (this.action) {
      const a = this.action;
      a.t += dt;
      for (const e of a.events) if (!e.done && a.t >= e.t) { e.done = true; e.fn(this); }
      if (a.onUpdate) a.onUpdate(this, dt, a.t);
      if (this.action === a && a.t >= a.len) this.endAction();
    }

    // --- physics
    if (this.state === 'holefall' || this.state === 'flung' || this.state === 'respawn') {
      this.customMotion(dt);
    } else {
      this.integrate(dt);
    }

    // fall into the sea?
    const ground = T.heightAt(this.pos.x, this.pos.z);
    const W = T.water;
    if (ground < W - 0.15 && this.pos.y < W + 0.15 && this.state !== 'flung') {
      this.splashOut();
      return;
    }
    if (Math.hypot(this.pos.x, this.pos.z) > 60) { this.splashOut(); return; }

    this.animate(dt);
  }

  recover() {
    this.state = 'normal';
    this.spin = 0;
    this.stunT = 0;
    this.setExpression('normal');
  }

  jump() {
    if (this.data.rooted) return;
    if (this.onGround) {
      this.vel.y = this.def.jump || 10.5;
      this.onGround = false;
      this.match.particles.dust(this.pos, 5, 0.6);
      this.match.sfx('jump', this.pos);
    } else if (this.airJumps > 0) {
      this.airJumps--;
      this.vel.y = (this.def.jump || 10.5) * 0.9;
      this.flipT = 0;
      this.match.sfx('jump', this.pos, 1.3);
    }
  }

  integrate(dt) {
    const T = this.match.terrain;
    if (!this.onGround) this.vel.y -= GRAVITY * dt * (this.vel.y < 0 ? 1.25 : 1);
    if (this.data.noGravity) this.vel.y = Math.max(this.vel.y, 0);

    // horizontal move with island edge clamp while in control. A fighter who
    // ends up in the shallows (knocked there, or caught by the tide) can wade
    // anywhere above the waterline, and uphill from below it, to get back.
    const nx = this.pos.x + this.vel.x * dt;
    const nz = this.pos.z + this.vel.z * dt;
    const free = this.state !== 'normal' || !this.onGround;
    const here = T.heightAt(this.pos.x, this.pos.z), dry = T.water + 0.3;
    const floor = here >= dry ? dry : Math.min(T.water, here);
    const canStep = (x, z) => T.heightAt(x, z) >= floor;
    if (free || canStep(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
    else if (canStep(nx, this.pos.z)) { this.pos.x = nx; this.vel.z = 0; }
    else if (canStep(this.pos.x, nz)) { this.pos.z = nz; this.vel.x = 0; }
    else { this.vel.x = 0; this.vel.z = 0; }

    // obstacles: trees, rocks
    for (const c of this.match.colliders) {
      const dx = this.pos.x - c.x, dz = this.pos.z - c.z;
      const d = Math.hypot(dx, dz), r = c.r + 0.35;
      if (d < r && d > 1e-4 && this.pos.y < T.heightAt(c.x, c.z) + 2.5) {
        this.pos.x = c.x + (dx / d) * r; this.pos.z = c.z + (dz / d) * r;
        if (this.state === 'launched') { this.vel.x *= -0.4; this.vel.z *= -0.4; }
      }
    }

    this.pos.y += this.vel.y * dt;
    const g = T.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y <= g && g > T.water - 0.15) {
      if (!this.onGround) this.onLand(g);
      this.pos.y = g;
      this.vel.y = 0;
      this.onGround = true;
      this.airJumps = 1;
    } else if (this.pos.y > g + 0.05) {
      this.onGround = false;
    } else if (this.onGround) {
      this.pos.y = g;
    }
  }

  onLand(g) {
    const impact = -this.vel.y;
    if (this.state === 'launched' && impact > 8) {
      // bounce off the ground once for a satisfying tumble
      this.match.particles.dust(this.pos, 10, 1.1);
      this.match.sfx('thud', this.pos);
      this.vel.y = impact * 0.35;
      this.vel.x *= 0.6; this.vel.z *= 0.6;
      this.pos.y = g + 0.02;
      this.hitstun = Math.max(this.hitstun, 0.25);
      return;
    }
    if (impact > 6) {
      this.landT = 0.13;
      this.match.particles.dust(this.pos, 6, 0.7);
      this.match.sfx('land', this.pos);
    }
    this.flipT = -1;
    if (this.action && this.action.cancelOnLand) this.endAction();
    if (this.def.onLand) this.def.onLand(this, impact);
  }

  customMotion(dt) {
    if (this.state === 'respawn') {
      // drop in from the sky on a beam of light
      this.vel.y -= GRAVITY * 0.35 * dt;
      this.pos.y += this.vel.y * dt;
      const g = this.match.terrain.heightAt(this.pos.x, this.pos.z);
      if (this.pos.y <= g) {
        this.pos.y = g; this.vel.set(0, 0, 0); this.onGround = true;
        this.state = 'normal';
        this.invuln = 1.6;
        this.match.particles.dust(this.pos, 12, 1.2, '#ffffff');
        this.match.sfx('land', this.pos);
        this.landT = 0.15;
      }
    } else if (this.def.customMotion) this.def.customMotion(this, dt);
    else if (this.motion) this.motion(this, dt);
  }

  hideVisuals() {
    if (this.marker) this.marker.visible = false;
    if (this.playerDisc) this.playerDisc.visible = false;
    this.rig.root.visible = false;
    this.rig.cloth.visible = false;
    this.ring.visible = false;
    this.blob.visible = false;
  }

  // ---------------------------------------------------------------- animation
  animate(dt) {
    const t = this.t;
    let target, rate = 16;
    const style = this.def.attackStyle === 'scythe' ? (this.data.hasScythe ? 'scythe' : 'weak') : (this.def.idle || 'fists');
    const hs = Math.hypot(this.vel.x, this.vel.z);
    switch (this.state) {
      case 'hitstun': target = Poses.hurt(t); rate = 30; break;
      case 'launched': target = Poses.tumble(t); rate = 24; break;
      case 'stunned': target = Poses.dizzy(t); rate = 10; break;
      case 'trapped': target = Poses.trapped(t); rate = 20; break;
      case 'holefall': case 'flung': target = Poses.tumble(t); rate = 20; break;
      case 'respawn': target = Poses.airborne(-1, t); break;
      case 'victory': target = Poses.victory(t); rate = 12; break;
      default:
        if (this.action) {
          const base = this.action.base ? this.action.base(this, t) : Poses.stance(t, style);
          target = Poses.sampleKeys(this.action.keys, this.action.t, base);
          rate = 40;
        } else if (!this.onGround) {
          target = Poses.airborne(this.vel.y, t);
          rate = 12;
        } else if (hs > 0.6) {
          this.runPhase += dt * (4 + hs * 1.5);
          target = Poses.run(this.runPhase, hs / this.def.speed, style);
          rate = 18;
        } else {
          target = Poses.stance(t, style);
          rate = 10;
        }
        if (this.landT > 0 && !this.action) { target = Poses.lerpPose(target, Poses.landing(), this.landT / 0.13); rate = 40; }
    }
    Poses.dampPose(this.pose, target, rate, dt);
    // whole body spins are applied directly (no damping across wraps)
    let pitch = this.pose.bodyPitch;
    if (this.state === 'launched' || this.state === 'flung') pitch = this.spin;
    if (this.flipT >= 0 && this.state === 'normal') {
      this.flipT += dt;
      const k = Math.min(1, this.flipT / 0.42);
      pitch = k * Math.PI * 2 * (this.def.flipDir || 1);
      if (k >= 1) this.flipT = -1;
    }
    if (this.data.flipAngle !== undefined) pitch = this.data.flipAngle;
    const p = this.pose;
    const saved = p.bodyPitch;
    p.bodyPitch = pitch;
    this.rig.applyPose(p);
    p.bodyPitch = saved;

    const root = this.rig.root;
    root.position.copy(this.pos);
    root.rotation.y = this.yaw;
    if (this.state === 'holefall') root.scale.setScalar((this.def.scale || 1) * Math.max(0.05, this.data.holeScale ?? 1));
    else root.scale.setScalar(this.def.scale || 1);
    // flips pivot around the pelvis; lift the body so it doesn't clip the ground
    if (Math.abs(Math.sin(pitch)) > 0.05 || Math.abs(pitch) > 0.3) this.rig.lift(Math.abs(Math.sin(pitch / 2)) * 0.25);
    if (this.onGround && this.state !== 'launched' && Math.abs(pitch) < 0.3) this.rig.plantFeet(1);

    // flash while invulnerable
    root.visible = !(this.invuln > 0 && Math.floor(this.invuln * 14) % 2 === 0);

    // scarf follows the neck
    root.updateMatrixWorld(true);
    // face turns toward the camera, within reason
    {
      const lp = this.rig.head.worldToLocal(this.match.camera.position.clone());
      let yaw = Math.atan2(lp.x, lp.z);
      yaw = Math.max(-0.85, Math.min(0.85, yaw));
      const pitch = this.rig.levelFace ? 0 : Math.max(-0.45, Math.min(0.1, -Math.atan2(lp.y, Math.hypot(lp.x, lp.z)) * 0.6));
      const face = this.rig.face;
      face.rotation.y += (yaw - face.rotation.y) * Math.min(1, dt * 10);
      face.rotation.x += (pitch - face.rotation.x) * Math.min(1, dt * 10);
    }
    const anchor = this.rig.headPivot.getWorldPosition(new THREE.Vector3());
    const back = this.forward(new THREE.Vector3()).negate();
    this.rig.scarf.update(anchor, back, dt);
    this.rig.updateTrails(dt, this.match.terrain);
    this.rig.cloth.visible = root.visible || this.invuln > 0;

    // ground marker + blob shadow
    const g = this.match.terrain.heightAt(this.pos.x, this.pos.z);
    const h = this.pos.y - g;
    const show = g > this.match.terrain.water - 0.1 && this.state !== 'holefall';
    this.blob.visible = show;
    this.ring.visible = show && this.state !== 'dying' && !this.isPlayer;
    this.blob.position.set(this.pos.x, g + 0.03, this.pos.z);
    this.blob.scale.setScalar(1.0 + h * 0.08);
    this.blob.material.opacity = clamp(0.32 - h * 0.03, 0.08, 0.32);
    this.ring.position.set(this.pos.x, g + 0.04, this.pos.z);
    this.ring.material.opacity = clamp(0.85 - h * 0.08, 0.2, 0.85);

    if (this.marker) {
      const on = this.state !== 'dying' && this.state !== 'holefall' && this.match.phase !== 'end';
      this.marker.visible = on;
      // constant size on screen no matter how far the camera pulls back
      const camD = this.match.camera.position.distanceTo(this.pos);
      const sz = camD * 0.052;
      this.marker.scale.setScalar(sz);
      this.marker.position.copy(this.pos).add(_v.set(0, 2.35 * (this.def.scale || 1) + (this.def.headroom || 0) + sz * 0.45 + Math.sin(this.t * 5) * sz * 0.08, 0));
      this.playerDisc.visible = show && on;
      this.playerDisc.position.set(this.pos.x, g + 0.05, this.pos.z);
      this.playerDisc.rotation.z = this.t * 1.2;
      const pulse = 1 + Math.sin(this.t * 6) * 0.06;
      this.playerDisc.scale.setScalar(pulse * (1 + h * 0.05));
      this.playerDisc.material.opacity = clamp(1 - h * 0.08, 0.35, 1);
    }
    // expressions follow state
    if (this.state === 'stunned' || this.state === 'trapped' && false) this.setExpression('dizzy');
    else if (this.state === 'normal' && this.action) this.setExpression('angry');
    else if (this.state === 'normal') this.setExpression('normal');
  }

  dispose() {
    const s = this.match.scene;
    for (const o of [this.rig.root, this.rig.cloth, this.blob, this.ring, this.marker, this.playerDisc, this.data.reticle]) {
      if (!o) continue;
      s.remove(o);
      freeObject(o);
    }
  }
}

export { GRAVITY, DIM };
