import * as THREE from 'three';
import { GroundSmash, TentacleShield, Vortex, ChainWrap, ShockRing, FlameRocket, Lightning, makeScythe, getGlowTex } from '../fx/vfx.js';
import { Burst } from '../fx/vfx.js';
import { TentacleCape } from '../fx/cape.js';
import { BodyChain, SlamChain } from '../fx/bodyChain.js';
import { ACTIONS, ball, lerpPose } from './poses.js';
import { ChasingBomb, SkippingBomb } from './bombs.js';
import { Crack, Scorch } from './ground.js';
import { Bite, HeadSlam } from './mystery.js';
import { Stretch } from '../fx/stretch.js';
import { Cloak, makeHood } from '../fx/cloak.js';
import { freeObject, shared } from '../util/free.js';
void getGlowTex;

// ============================================================ Ground Smash tuning
// Seconds from the start of the smash until the cracks open. A strong smash
// turns the scythe red and sounds its alarm this long before the cracks. The
// windup pose stretches to match, on weak smashes too.
export const SMASH_WARNING = 0.5;
export const SMASH_STRONG_CHANCE = 0.22;
export const SMASH_HOLE_RADIUS = 3.9;

// True from the start of a strong smash until its swing ends or is interrupted.
export const strongSmashWarning = (f) => !!f.action && f.action.strongSmash === true;

// Stretch the windup of a drawn pose, which lands at `drawn` seconds, so it lands
// at `windup` instead. The recovery after it keeps its normal speed.
const windupKeys = (name, drawn, windup) => ACTIONS[name].map(([t, pose]) => [t < drawn ? t * (windup / drawn) : t + windup - drawn, pose]);

// ============================================================ Thunder Clap tuning
// Distances in meters, times in seconds, damage in percent.
export const THUNDER_CLAP = {
  cooldown: 8, length: 14, width: 1.2, windup: 0.4, speed: 28,
  hit: { dmg: 14, kb: 7.5, up: 0.45, color: '#bff4ff' },
  colors: ['#8feaff', '#2f7bff'], split: 0.3,
};

// ============================================================ Fireball tuning
export const FIREBALL = {
  cooldown: 8,
  burst: { radius: 3.4, hit: { dmg: 7, kb: 6, up: 0.6, color: '#ffb347' } },
  crack: {
    length: 4.5, width: 2.4, windup: 0.4,
    hit: { dmg: 14, kb: 9.5, up: 0.7, color: '#ff8a30' },
    colors: ['#fff2a8', '#ff4a00'], split: 0.6,
  },
  scorch: { radius: 3.4, duration: 4, every: 0.5, dmg: 2 },
};

// ============================================================ Flame Rocket tuning
export const FLAME_ROCKET = {
  cooldown: 7, range: 13, speed: 17,
  hit: { dmg: 9, kb: 7.5, up: 0.4, radius: 0.75 },
};

// ============================================================ Bomby tuning
export const BOUNCING_BOMB = {
  cooldown: 8, skips: [3, 4, 5], distance: 2.5, speed: 13, fuse: 0.3,
  hole: { radius: 2.5, duration: 1.5, hit: { dmg: 14, kb: 9.5, up: 0.7, color: '#ff8a30' } },
};
export const CHASING_BOMB = {
  cooldown: 6, range: 14, time: 3, speed: 6.3, turn: 7,
  hit: { dmg: 8, kb: 6.5, up: 0.45, radius: 0.6 },
};

// ============================================================ the mystery fighter tuning
// Head Slam's arms grab in a wider strip than the hole, but not as far out. `time` is
// how long the drag takes. Sniff Bite locks its aim `lock` seconds before the strike.
export const HEAD_SLAM = {
  cooldown: 8, length: 5.5, width: 2.4, windup: 0.5,
  grab: { reach: 4.5, width: 5, time: 0.25 },
  hit: { dmg: 14, kb: 9.5, up: 0.6, color: '#c8ff8a' },
  colors: ['#050406', '#6fae2e'], split: 0.7,
};
export const SNIFF_BITE = {
  cooldown: 4, range: 7.5, warning: 0.5, lock: 0.15, speed: 40,
  hit: { dmg: 10, kb: 8, up: 0.4, radius: 0.5, color: '#ffffff' },
};

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

let _flameTex = null;
function flameTex() {
  if (_flameTex) return _flameTex;
  const W = 64, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  // teardrop: round at the bottom, pointed at the top
  const g = ctx.createRadialGradient(W / 2, H * 0.72, 2, W / 2, H * 0.72, W * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(W / 2, 4);
  ctx.bezierCurveTo(W * 0.62, H * 0.35, W * 0.98, H * 0.55, W * 0.82, H * 0.86);
  ctx.bezierCurveTo(W * 0.7, H * 1.0, W * 0.3, H * 1.0, W * 0.18, H * 0.86);
  ctx.bezierCurveTo(W * 0.02, H * 0.55, W * 0.38, H * 0.35, W / 2, 4);
  ctx.fill();
  _flameTex = shared(new THREE.CanvasTexture(cv));
  return _flameTex;
}

// Bomby's big jagged flame, outlined like the drawing
let _fuseFlameTex = null;
function fuseFlameTex() {
  if (_fuseFlameTex) return _fuseFlameTex;
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 160;
  const ctx = cv.getContext('2d');
  const shape = (s, color, outline) => {
    const pts = [[64, 150], [30, 142], [38, 122], [16, 112], [24, 84], [14, 60], [34, 14], [46, 40], [62, 6], [72, 40], [88, 18], [90, 50], [112, 40], [118, 84], [108, 112], [114, 142], [90, 132]];
    ctx.beginPath();
    pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](64 + (x - 64) * s, 146 + (y - 146) * s));
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    if (outline) { ctx.strokeStyle = '#141418'; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.stroke(); }
  };
  shape(1, '#ff5a12', true); shape(0.68, '#ffa01e'); shape(0.4, '#ffe66b');
  _fuseFlameTex = shared(new THREE.CanvasTexture(cv));
  _fuseFlameTex.colorSpace = THREE.SRGBColorSpace;
  return _fuseFlameTex;
}

// ============================================================ helpers
function nearestEnemy(f, range = 99, cone = Math.PI) {
  let best = null, bd = range;
  for (const o of f.match.fighters) {
    if (o === f || o.out || o.state === 'dying' || o.state === 'respawn' || f.match.allies(f, o)) continue;
    const dx = o.pos.x - f.pos.x, dz = o.pos.z - f.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > bd) continue;
    let a = Math.atan2(dx, dz) - f.yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(a) > cone) continue;
    bd = d; best = o;
  }
  return best;
}

function randomLandSpot(m, awayFrom, minDist) {
  for (let i = 0; i < 200; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 11.5;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (m.terrain.heightAt(x, z) < Math.max(0.8, m.terrain.water + 0.45)) continue;
    if (awayFrom && Math.hypot(x - awayFrom.x, z - awayFrom.z) < minDist) continue;
    if (m.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 1)) continue;
    return v3(x, m.terrain.heightAt(x, z), z);
  }
  return v3(0, m.terrain.heightAt(0, 0), 0);
}

// ============================================================ REAPER (the weakest one)
function attachScythe(f) {
  if (f.data.scytheMesh) return;
  const s = makeScythe();
  s.scale.setScalar(0.85);
  // grip: shaft runs across the fist, blade up and forward
  s.rotation.set(Math.PI / 2, 0, 0);
  s.position.set(0, -0.02, -0.25);
  f.rig.arms.r.hand.add(s);
  s.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  f.data.scytheMesh = s;
  f.data.hasScythe = true;
  f.data.scytheT = 20; // the scythe only holds together for a while
}
function dropScythe(f) {
  if (!f.data.scytheMesh) return;
  f.data.scytheMesh.parent.remove(f.data.scytheMesh);
  freeObject(f.data.scytheMesh);
  f.data.scytheMesh = null;
  f.data.hasScythe = false;
  f.match.scythe.cooldown = 6;
}

function captureInHole(victim, smash, strong, attacker) {
  const m = victim.match;
  if (victim.action) victim.endAction();
  victim.state = 'holefall';
  victim.data.holeScale = 1;
  victim.vel.set(0, 0, 0);
  victim.setExpression('scared');
  const center = smash.pos.clone();
  let t = 0;
  m.sfx('fall', victim.pos);
  victim.motion = (f, dt) => {
    t += dt;
    // drift toward the middle of the ring and sink
    const dx = f.pos.x - center.x, dz = f.pos.z - center.z, dd = Math.hypot(dx, dz) || 1;
    const ringMid = (smash.P + smash.holeR * 0.8) / 2;
    f.pos.x += (dx / dd) * (ringMid - dd) * Math.min(1, dt * 2);
    f.pos.z += (dz / dd) * (ringMid - dd) * Math.min(1, dt * 2);
    f.pos.y -= dt * (1.0 + t * 9);
    f.spin += dt * 9;
    f.data.holeScale = Math.max(0.4, 1 - t * 0.5);
    if (t > 0.8) {
      victim.motion = null;
      if (strong) {
        victim.hearts = 0;
        m.particles.smoke(center.clone().setY(center.y + 0.3), '#5a1f6e', 14, 1.6);
        m.announce(`${victim.name} fell into the deep hole!`, '#ff3d6e');
        m.onHeartLost(victim, 'hole');
        victim.state = 'dying';
        victim.respawnT = 0.6;
        victim.hideVisuals();
      } else {
        victim.hearts = Math.max(0, victim.hearts - 1);
        m.onHeartLost(victim, 'hole');
        if (victim.hearts <= 0) { victim.state = 'dying'; victim.respawnT = 0.6; victim.hideVisuals(); return; }
        // fling far away across the island
        const target = randomLandSpot(m, center, 11);
        const T = 1.7;
        f.pos.y = center.y - 0.2;
        f.vel.set((target.x - f.pos.x) / T, 0, (target.z - f.pos.z) / T);
        f.vel.y = (target.y - f.pos.y + 0.5 * 28 * 0.55 * T * T) / T;
        f.state = 'flung';
        f.onGround = false; // otherwise ground friction eats the throw
        f.data.holeScale = 1;
        f.spinRate = 11;
        m.sfx('boing', f.pos);
        m.particles.dust(center, 12, 1.2, '#7a6a58');
        f.motion = (ff, ddt) => {
          ff.vel.y -= 28 * 0.55 * ddt;
          ff.pos.addScaledVector(ff.vel, ddt);
          ff.spin += ff.spinRate * ddt;
          const g = m.terrain.heightAt(ff.pos.x, ff.pos.z);
          if (ff.vel.y < 0 && ff.pos.y <= g) {
            ff.pos.y = g; ff.vel.set(0, 0, 0); ff.onGround = true;
            ff.motion = null; ff.state = 'hitstun'; ff.hitstun = 0.5; ff.spin = 0;
            m.particles.dust(ff.pos, 12, 1.2);
            m.sfx('thud', ff.pos);
            m.shake(0.2, 0.25);
          }
        };
      }
    }
  };
}

function ghostCape(rig) {
  rig.cape = rig.addTrail(new TentacleCape());
}

const REAPER = {
  id: 'reaper', name: 'Reaper', title: 'The Weakest... until he finds his scythe',
  color: '#7b3fe4', scarfColor2: '#2a1240', speed: 6.6, weight: 0.85, jump: 10.2, dmg: 2.5, scale: 0.94, thin: true,
  attackStyle: 'scythe', flipDir: 1,
  // look only: long, curved legs that are always a little bent
  legLength: 1.3, hoseLegs: true,
  drawPose: (p) => { p.lhF += 0.24; p.rhF += 0.24; p.lk += 0.42; p.rk += 0.42; p.lhO += 0.1; p.rhO += 0.1; return p; },
  blurb: 'Super weak with bare fists. Grab the glowing scythe to unlock his powers.',
  powers: [
    {
      name: 'Ground Smash', key: 'smash', cd: 10, locked: (f) => !f.data.hasScythe,
      desc: 'Slam the scythe down. Cracks open a hole. Weak: they lose a heart and fly away. Strong: they are out!',
      use(f, m) {
        if (!f.data.hasScythe) { m.sfx('locked', f.pos); f.cooldowns[0] = 0.5; return; }
        f.cooldowns[0] = this.cd;
        f.aimAssist(6, 1.2);
        // rolled up front so a strong smash can warn everyone before it lands
        const strong = Math.random() < SMASH_STRONG_CHANCE;
        // strong: three rising alarm beeps. Weak: only a soft whoosh.
        const sounds = strong
          ? [0, 1, 2].map((i) => [SMASH_WARNING * i / 3, () => m.sfx('smashWarn', f.pos, 1 + i * 0.2)])
          : [[SMASH_WARNING * 0.6, () => m.sfx('whoosh', f.pos, 0.5)]];
        const action = f.startAction('groundSmash', {
          keys: windupKeys('groundSmash', 0.5, SMASH_WARNING),
          events: [
            ...sounds,
            [SMASH_WARNING, () => {
              const p = f.pos.clone();
              p.y = m.terrain.heightAt(p.x, p.z);
              const smash = m.fx.add(new GroundSmash(m.fx, p, { radius: 5.0, holeRadius: SMASH_HOLE_RADIUS, strong, pillarRadius: 0.75 }));
              smash.owner = f;
              smash.captured = new Set();
              f.data.smash = smash;
              m.shake(0.7, 0.5);
              m.sfx('crack', p);
              m.particles.dust(p, 18, 1.6, '#8d7b60');
              m.fx.add(new Burst(m.fx, p.clone().setY(p.y + 0.4), { color: strong ? '#ff3d6e' : '#ffb02e', size: 2.2, dur: 0.3 }));
              m.announce(strong ? 'MEGA SMASH!!' : 'Weak smash!', strong ? '#ff3d6e' : '#ffb02e');
            }],
          ],
        });
        action.strongSmash = strong;
      },
    },
    {
      name: 'Swing Shield', key: 'shield', cd: 7, locked: (f) => !f.data.hasScythe,
      desc: 'Swing the scythe and his ghostly cape sweeps forward into a wall of tentacles that blocks attacks from the front.',
      use(f, m) {
        if (!f.data.hasScythe) { m.sfx('locked', f.pos); f.cooldowns[1] = 0.5; return; }
        f.cooldowns[1] = this.cd;
        f.startAction('shieldSwing', {
          events: [[0.14, () => {
            const sh = m.fx.add(new TentacleShield(m.fx, f, 3.2));
            f.data.shield = sh;
            m.sfx('tentacle', f.pos);
          }]],
        });
      },
    },
  ],
  tick(f, dt) {
    if (f.data.hasScythe && f.match.phase === 'fight') {
      f.data.scytheT -= dt;
      if (f.data.scytheT <= 0 && !f.action) {
        f.match.particles.smoke(f.jointWorld('rHand'), '#6a4a8a', 8, 0.8);
        f.match.announce('The scythe crumbled to dust!', '#c79bff');
        f.match.sfx('locked', f.pos);
        dropScythe(f);
      }
    }
    const sh = f.data.shield;
    f.data.shieldUp = !!(sh && sh.up);
    if (sh && !sh.up && sh.t > sh.dur + 0.3) f.data.shield = null;
    // scythe edge glows brighter right after a power
    if (f.data.scytheMesh) {
      const { glow, setRed } = f.data.scytheMesh.userData;
      const red = strongSmashWarning(f);
      if (red) glow.color.set('#ff1a1a');
      else glow.color.setHSL(0.78, 1, 0.6 + Math.sin(f.t * 6) * 0.1);
      setRed(red, Math.sin(f.t * 40));
    }
    // hole capture
    const s = f.data.smash;
    if (s) {
      const r = s.holeRadiusNow;
      if (r > 0.6) {
        for (const o of f.match.fighters) {
          if (o === f || o.out || s.captured.has(o) || f.match.allies(f, o)) continue;
          if (!['normal', 'hitstun', 'stunned', 'trapped'].includes(o.state)) continue;
          if (!o.onGround && o.pos.y > f.match.terrain.heightAt(o.pos.x, o.pos.z) + 0.6) continue;
          if (o.invuln > 0) continue;
          const dd = Math.hypot(o.pos.x - s.pos.x, o.pos.z - s.pos.z);
          if (dd < r * 0.88 && dd > s.P + 0.15) {
            s.captured.add(o);
            captureInHole(o, s, s.strong, f);
          }
        }
      }
      // stand on the pillar while the hole is open
      f.data.rooted = s.holeOpen > 0.05 || (s.t > 0.45 && s.t < 1);
      if (f.data.rooted) { f.pos.x = s.pos.x; f.pos.z = s.pos.z; f.vel.x = 0; f.vel.z = 0; }
      if (s.t > 4) { f.data.smash = null; f.data.rooted = false; }
    }
  },
  onHeartLost(f) { dropScythe(f); if (f.data.shield) f.data.shield.t = f.data.shield.dur; },
  accessory: ghostCape,
  attach: attachScythe,
};

// ============================================================ CHAIN FLIP
function chainAccessory(rig) {
  rig.tuck = 0;       // how tightly he is curled up, 0 to 1
  rig.chain = rig.addTrail(new BodyChain());
}

// Send the chain from his body to a spot. It reaches it after `time` seconds.
function shootChain(f, m, target, time) {
  if (f.data.chainLine) f.data.chainLine.reel();
  f.data.chainLine = m.fx.add(new SlamChain(m.fx, f, target, time));
}

const CHAIN = {
  id: 'chain', name: 'Chain Flip', title: 'Backflips that shake the world',
  color: '#2fa3e6', scarfColor2: '#0f4a73', speed: 7.0, weight: 1.05, jump: 10.6, dmg: 4.2, scale: 1.0,
  attackStyle: 'fists', idle: 'chain', flipDir: -1,
  // look only: curl into a ball for Backflip Quake
  hoseBack: true,
  drawPose: (p, rig) => (rig.tuck > 0 ? { ...lerpPose(p, ball(), rig.tuck), bodyPitch: p.bodyPitch, hipY: p.hipY, curl: rig.tuck } : p),
  blurb: 'Backflip to shake the whole island. Throw his chain to trap anyone nearby.',
  powers: [
    {
      name: 'Backflip Quake', key: 'quake', cd: 8,
      desc: 'A huge backflip. When he lands the whole island shakes and everyone standing gets dizzy.',
      use(f, m) {
        if (!f.onGround) return;
        f.cooldowns[0] = this.cd;
        f.vel.y = 12.5; f.vel.x *= 0.3; f.vel.z *= 0.3;
        f.onGround = false;
        f.data.quakePending = true;
        m.sfx('jump', f.pos, 0.8);
        f.startAction('backflip', {
          keys: [[0, { lhF: 1.6, lk: 2.2, rhF: 1.6, rk: 2.2, lsF: 1.2, rsF: 1.2, le: 1.5, re: 1.5, lean: 0.4 }], [2, { lhF: 1.6, lk: 2.2, rhF: 1.6, rk: 2.2, lsF: 1.2, rsF: 1.2, le: 1.5, re: 1.5, lean: 0.4 }]],
          len: 2.5, cancelOnLand: true, airOk: true,
          onUpdate: (ff, dt, t) => { ff.data.flipAngle = -Math.min(1, t / 0.78) * Math.PI * 2; },
          onEnd: (ff) => { ff.data.flipAngle = undefined; },
        });
      },
    },
    {
      name: 'Chain Slam', key: 'chain', cd: 7, holdable: true,
      desc: 'Tap: slam the chain down close (careful, it can pull you in too!). Hold: aim and throw it far, then hold on.',
      use(f, m) {
        // begin aiming; released in held()
        f.data.aim = { t: 0, dist: 1.4 };
        f.data.rooted = true;
        f.startAction('aim', {
          keys: [[0, { rsF: -0.4, rsO: 0.6, re: 1.4, twist: 0.6, lsF: 1.1, le: 1.0 }], [9, { rsF: -0.4, rsO: 0.6, re: 1.4, twist: 0.6, lsF: 1.1, le: 1.0 }]],
          len: 9, moveMult: 0,
          onEnd: (ff) => { if (ff.data.aim) { ff.data.aim = null; ff.data.rooted = false; } },
        });
        if (!f.data.reticle) {
          const ret = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32), new THREE.MeshBasicMaterial({ color: '#cfe3ff', transparent: true, opacity: 0.9, depthWrite: false }));
          ret.rotation.x = -Math.PI / 2;
          ret.renderOrder = 4;
          f.data.reticle = ret;
          m.scene.add(ret);
        }
        f.data.reticle.visible = true;
      },
      held(f, m, intent) {
        const aim = f.data.aim;
        if (!aim) return;
        aim.t += m.dt;
        // turning while aiming
        if (Math.abs(intent.mx || 0) + Math.abs(intent.mz || 0) > 0.2) f.targetYaw = Math.atan2(intent.mx, intent.mz);
        if (aim.t > 0.18) aim.dist = Math.min(11, aim.dist + m.dt * 13);
        const p = f.pos.clone().addScaledVector(f.forward(), aim.dist);
        p.y = Math.max(m.terrain.heightAt(p.x, p.z), 0) + 0.06;
        f.data.reticle.position.copy(p);
        f.data.reticle.scale.setScalar(1 + Math.sin(f.t * 12) * 0.08);
        f.data.reticle.material.color.set(m.terrain.isLand(p.x, p.z, 0.2) ? '#cfe3ff' : '#ff6b6b');
        if (!intent.p2Held) {
          const quick = aim.t < 0.2;
          f.data.aim = null;
          f.data.reticle.visible = false;
          f.endAction();
          f.cooldowns[1] = CHAIN.powers[1].cd;
          if (quick) slamClose(f, m); else throwChain(f, m, p);
        }
      },
    },
  ],
  onLand(f) {
    if (!f.data.quakePending) return;
    f.data.quakePending = false;
    f.data.flipAngle = undefined;
    const m = f.match;
    m.shake(1.1, 0.9);
    m.sfx('quake', f.pos);
    m.fx.add(new ShockRing(m.fx, f.pos, { radius: 10, color: '#fff2c8', duration: 0.8, width: 0.35 }));
    m.fx.add(new ShockRing(m.fx, f.pos, { radius: 5.5, color: '#f4ecd8', duration: 0.5, width: 0.35, dust: false }));
    m.particles.dust(f.pos, 24, 1.8);
    m.quakeT = 0.9;
    f.landT = 0.2;
    for (const o of m.fighters) {
      if (o === f || o.out || !o.onGround || m.allies(f, o)) continue;
      const d = Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z);
      if (d < 5.5) m.hit(f, o, { dmg: 7, kb: 6, up: 0.9, dir: o.pos.clone().sub(f.pos), stun: 0, noBlock: true });
      o.stun(1.1);
    }
  },
  tick(f, dt) {
    const m = f.match;
    // what he looks like: tucked in during the backflip, and his chain shows
    // what it is doing and how close Chain Slam is to being ready
    const { rig } = f, flipping = !!f.action && f.action.name === 'backflip';
    rig.tuck = Math.min(1, Math.max(0, rig.tuck + (flipping ? dt / 0.14 : -dt / 0.12)));
    if (f.data.chainLine && f.data.chainLine.home) f.data.chainLine = null;
    rig.chain.quake = flipping;
    rig.chain.away = !!f.data.chainLine;
    rig.chain.ready = 1 - f.cooldowns[1] / CHAIN.powers[1].cd;
    // vortex physics
    const vx = f.data.vortex;
    if (vx) {
      if (!vx.active) {
        f.data.vortex = null;
        if (f.data.chainLine) f.data.chainLine.reel();
        f.data.rooted = false;
        if (f.action && f.action.name === 'hold') f.endAction();
      } else {
        for (const o of m.fighters) {
          if (o.out || o.invuln > 0 || m.allies(f, o)) continue;
          if (o === f && (!vx.selfRisk || vx.t < 0.45)) continue;
          if (o.t < (o.trapImmuneUntil || 0)) continue;
          if (!['normal', 'hitstun', 'stunned'].includes(o.state)) continue;
          const dx = vx.pos.x - o.pos.x, dz = vx.pos.z - o.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > vx.radius) continue;
          if (d < 0.75) {
            if (o.trap(2.6)) {
              m.fx.add(new ChainWrap(m.fx, o, 2.6));
              m.sfx('clank', o.pos);
              m.announce(o === f ? `${f.name} trapped himself!` : `${o.name} is trapped!`, '#9fd2ff');
              o.pos.x = vx.pos.x; o.pos.z = vx.pos.z;
            }
            continue;
          }
          const pull = 3 + (1 - d / vx.radius) * 9;
          o.vel.x += (dx / d) * pull * dt * 6;
          o.vel.z += (dz / d) * pull * dt * 6;
          const sp = Math.hypot(o.vel.x, o.vel.z);
          const max = pull + 2;
          if (sp > max) { o.vel.x *= max / sp; o.vel.z *= max / sp; }
        }
      }
    }
  },
  accessory: chainAccessory,
};

function slamClose(f, m) {
  f.startAction('slamDown', {
    events: [[0.05, () => shootChain(f, m, () => (f.data.vortex ? f.data.vortex.pos : f.pos.clone().addScaledVector(f.forward(), 1.2)), 0.09)], [0.14, () => {
      const p = f.pos.clone().addScaledVector(f.forward(), 1.2);
      p.y = m.terrain.heightAt(p.x, p.z);
      const vx = m.fx.add(new Vortex(m.fx, p, { radius: 3.4, duration: 2.2 }));
      vx.selfRisk = true;
      f.data.vortex = vx;
      m.shake(0.35, 0.25);
      m.sfx('clank', p);
      m.particles.dust(p, 10, 1);
    }]],
  });
}

function throwChain(f, m, target) {
  const m2 = m;
  f.data.rooted = true;
  let flying = true;
  f.startAction('throwR', {
    events: [[0.22, () => {
      m2.sfx('whoosh', f.pos);
      shootChain(f, m2, () => target, 0.3);
      let t = 0;
      const fly = {
        update(dt) {
          t += dt;
          const k = Math.min(1, t / 0.3);
          if (k >= 1 && flying) {
            flying = false;
            const vx = m2.fx.add(new Vortex(m2.fx, target, { radius: 3.3, duration: 2.6 }));
            vx.selfRisk = false;
            f.data.vortex = vx;
            m2.shake(0.3, 0.2);
            m2.sfx('clank', target);
            m2.particles.dust(target, 10, 1);
            if (!m2.terrain.isLand(target.x, target.z, 0)) { m2.particles.splash(target.clone().setY(0), 0.4); }
            return false;
          }
          return true;
        },
      };
      m2.fx.add(fly);
    }]],
    onEnd: (ff) => {
      // keep holding the chain while the vortex lasts
      if (ff.data.vortex || flying) {
        ff.startAction('hold', {
          keys: [[0, { rsF: 1.2, re: 0.3, lsF: 1.2, le: 0.4, lean: -0.35, lhF: 0.7, lk: 0.6, rhF: -0.5, rk: 0.2, hipY: -0.12 }], [5, { rsF: 1.2, re: 0.3, lsF: 1.2, le: 0.4, lean: -0.35, lhF: 0.7, lk: 0.6, rhF: -0.5, rk: 0.2, hipY: -0.12 }]],
          len: 3.2,
          onEnd: (f3) => { f3.data.rooted = false; },
        });
      } else ff.data.rooted = false;
    },
  });
}

// ============================================================ BLAZE
function flameHair(rig) {
  // a small tongue of fire licking up from the top of the head
  const mk = (color, sx, sy, y) => {
    const m = new THREE.SpriteMaterial({ map: flameTex(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const s = new THREE.Sprite(m);
    s.position.set(0, y, -0.03);
    s.scale.set(sx, sy, 1);
    rig.head.add(s);
    return s;
  };
  rig.userFlame = mk('#ff5a12', 0.32, 0.5, 0.48);
  rig.userFlameCore = mk('#ffd27a', 0.16, 0.28, 0.4);
  // little ink spikes for hair
  const ink = new THREE.MeshStandardMaterial({ color: '#17171c', roughness: 0.4 });
  for (let i = 0; i < 5; i++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 6), ink);
    const a = (i / 4 - 0.5) * 1.3;
    c.position.set(Math.sin(a) * 0.17, 0.27, Math.cos(a) * 0.02 - 0.03);
    c.rotation.z = -a * 0.8;
    rig.head.add(c);
  }
}

const BLAZE = {
  id: 'blaze', name: 'Blaze', title: 'Hot headed and proud of it',
  color: '#ff5a2c', scarfColor2: '#ffc23d', speed: 7.2, weight: 1.0, jump: 10.6, dmg: 4.4, scale: 1.0,
  attackStyle: 'fists', idle: 'blaze', flipDir: 1,
  blurb: 'Sets the ground on fire up close and throws flame rockets from far away.',
  powers: [
    {
      name: 'Fireball', key: 'fire', cd: FIREBALL.cooldown,
      desc: 'Fire bursts out all around him and cracks the ground in front. The ground keeps burning for a while.',
      use(f, m) {
        if (!f.onGround) return;
        f.cooldowns[0] = this.cd;
        const { burst, crack, scorch } = FIREBALL;
        f.aimAssist(crack.length, 1.2);
        f.vel.x = 0; f.vel.z = 0;
        m.sfx('charge', f.pos, 0.6);
        const action = f.startAction('slamDown', {
          keys: windupKeys('slamDown', 0.16, crack.windup),
          onUpdate: (ff, dt, t) => { if (t < crack.windup) m.particles.fire(ff.jointWorld('rHand'), 1, 0.9); },
        });
        m.cracks.push(new Crack(f, action, crack, (c) => {
          m.shake(0.6, 0.4);
          m.sfx('fireball', f.pos);
          m.sfx('crack', f.pos);
          m.fx.add(new ShockRing(m.fx, f.pos, { radius: burst.radius, color: '#ffb347', duration: 0.35, width: 0.6, dust: false }));
          for (let i = 0; i < 28; i++) {
            const a = (i / 28) * Math.PI * 2, r = burst.radius * (0.35 + Math.random() * 0.6);
            const p = v3(f.pos.x + Math.cos(a) * r, 0, f.pos.z + Math.sin(a) * r);
            m.particles.fire(p.setY(m.terrain.heightAt(p.x, p.z) + 0.3), 2, 1.7);
          }
          m.particles.smoke(f.pos, '#4a4040', 6, 1.3);
          m.scorches.push(new Scorch(m, f, scorch));
          // the burst catches everyone the crack didn't, in the air too
          for (const o of m.fighters) {
            if (o === f || o.out || c.struck.has(o) || m.allies(f, o)) continue;
            if (o.pos.distanceTo(f.pos) < burst.radius) m.hit(f, o, { ...burst.hit, dir: o.pos.clone().sub(f.pos), noBlock: true });
          }
        }));
      },
    },
    {
      name: 'Flame Rocket', key: 'rocket', cd: FLAME_ROCKET.cooldown,
      desc: 'Throw a flaming rocket straight ahead.',
      use(f, m) {
        f.cooldowns[1] = this.cd;
        const tgt = nearestEnemy(f, FLAME_ROCKET.range - 1, 0.6);
        if (tgt) f.yaw = f.targetYaw = Math.atan2(tgt.pos.x - f.pos.x, tgt.pos.z - f.pos.z);
        f.startAction('throwR', {
          events: [[0.22, () => {
            const p = f.jointWorld('rHand');
            const dir = f.forward().multiplyScalar(FLAME_ROCKET.speed);
            m.addProjectile(new FlameRocket(m.fx, p, dir, f, { range: FLAME_ROCKET.range }), { ...FLAME_ROCKET.hit });
            m.sfx('rocket', p);
          }]],
        });
      },
    },
  ],
  tick(f, dt) {
    const fl = f.rig.userFlame;
    if (fl) {
      fl.scale.set(0.3 + Math.sin(f.t * 23) * 0.03, 0.48 + Math.sin(f.t * 17) * 0.07, 1);
      fl.position.y = 0.47 + Math.sin(f.t * 19) * 0.02;
      f.rig.userFlameCore.scale.set(0.15 + Math.sin(f.t * 29) * 0.02, 0.26 + Math.sin(f.t * 13) * 0.04, 1);
      fl.material.opacity = 0.8 + Math.sin(f.t * 31) * 0.15;
      if (Math.random() < dt * 9 && f.rig.root.visible) f.match.particles.fire(f.headWorld().add(v3(0, 0.35, 0)), 1, 0.55);
    }
  },
  accessory: flameHair,
};

// ============================================================ ZIP
function boltBand(rig) {
  const s = new THREE.Shape();
  const pts = [[0, 0.2], [0.09, 0.02], [0.03, 0.02], [0.1, -0.2], [-0.04, 0.03], [0.02, 0.03], [-0.05, 0.2]];
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
  g.center();
  const mat = new THREE.MeshStandardMaterial({ color: '#ffe14a', emissive: '#ffcc00', emissiveIntensity: 0.6, roughness: 0.4 });
  const b = new THREE.Mesh(g, mat);
  b.position.set(0.3, 0.12, -0.02);
  b.rotation.set(0, Math.PI / 2, -0.3);
  rig.head.add(b);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.025, 6, 32), new THREE.MeshStandardMaterial({ color: '#16c7c7', roughness: 0.5 }));
  band.rotation.x = Math.PI / 2 - 0.12;
  band.position.y = 0.1;
  rig.head.add(band);
}

export const DASH_LENGTH = 7;
const ZIP = {
  id: 'zip', name: 'Zip', title: 'Fastest stick on the island',
  color: '#ffd21f', scarfColor2: '#16c7c7', speed: 8.6, weight: 0.95, jump: 11.2, dmg: 3.8, scale: 0.98,
  attackStyle: 'fists', idle: 'zip', flipDir: 1,
  blurb: 'Zips through enemies with a lightning dash and claps so hard that the ground splits open.',
  powers: [
    {
      name: 'Lightning Dash', key: 'dash', cd: 3.2,
      desc: 'Zap forward in a flash and shock anyone in the way.',
      use(f, m) {
        f.cooldowns[0] = this.cd;
        const tgt = nearestEnemy(f, 8, 0.7);
        if (tgt) f.yaw = f.targetYaw = Math.atan2(tgt.pos.x - f.pos.x, tgt.pos.z - f.pos.z);
        const start = f.pos.clone();
        const dir = f.forward();
        // Stop at the water's edge. Starting over the water, go as far as the land on
        // the other side, and with none in reach stay put, still in the air.
        let dist = 0, dry = m.terrain.isLand(start.x, start.z, 0.35);
        for (let d = 0.25; d <= DASH_LENGTH; d += 0.25) {
          const p = start.clone().addScaledVector(dir, d);
          if (m.terrain.isLand(p.x, p.z, 0.35)) { dry = true; dist = d; } else if (dry) { dist = Math.max(0, dist - 0.25); break; }
        }
        const end = start.clone().addScaledVector(dir, dist);
        m.sfx('zap', f.pos);
        const hitSet = new Set();
        f.startAction('dash', {
          len: 0.28,
          onUpdate: (ff, dt, t) => {
            const k = Math.min(1, t / 0.12);
            const prev = ff.pos.clone();
            ff.pos.x = start.x + (end.x - start.x) * k;
            ff.pos.z = start.z + (end.z - start.z) * k;
            // above the waves on the way back to land, or he would sink halfway
            if (dist > 0) ff.pos.y = Math.max(m.terrain.heightAt(ff.pos.x, ff.pos.z), m.terrain.water + 0.2);
            ff.vel.set(0, 0, 0);
            if (k < 1) {
              m.fx.add(new Lightning(m.fx, prev.clone().setY(prev.y + 1), ff.pos.clone().setY(ff.pos.y + 1), { width: 0.34, dur: 0.3, jag: 0.6 }));
              m.particles.hitSpark(ff.pos.clone().setY(ff.pos.y + 1), '#bff4ff', 3, 0.5);
            }
            for (const o of m.fighters) {
              if (o === ff || o.out || hitSet.has(o) || m.allies(ff, o)) continue;
              const toO = o.pos.clone().sub(start); toO.y = 0;
              const along = toO.dot(dir);
              if (along < -0.3 || along > Math.hypot(ff.pos.x - start.x, ff.pos.z - start.z) + 0.6) continue;
              const perp = toO.clone().addScaledVector(dir, -along);
              if (perp.length() < 1.1) {
                hitSet.add(o);
                const side = perp.lengthSq() > 0.001 ? perp.normalize() : new THREE.Vector3(-dir.z, 0, dir.x);
                m.hit(ff, o, { dmg: 8, kb: 6.5, up: 0.5, from: start, dir: side.add(dir.clone().multiplyScalar(0.6)), color: '#bff4ff' });
                if (ff.state === 'hitstun') {
                  // blocked: stop in front of the shield, however far this frame carried him
                  ff.pos.copy(start).addScaledVector(dir, Math.max(0, along - 0.8));
                  ff.pos.y = Math.max(m.terrain.heightAt(ff.pos.x, ff.pos.z), m.terrain.water + 0.2);
                }
              }
            }
          },
        });
      },
    },
    {
      name: 'Thunder Clap', key: 'clap', cd: THUNDER_CLAP.cooldown,
      desc: 'Clap so hard that a long crack shoots through the ground ahead. Jump over it!',
      use(f, m) {
        if (!f.onGround) return;
        f.cooldowns[1] = this.cd;
        const { length, windup } = THUNDER_CLAP;
        const tgt = nearestEnemy(f, length, 0.6);
        if (tgt) f.yaw = f.targetYaw = Math.atan2(tgt.pos.x - f.pos.x, tgt.pos.z - f.pos.z);
        f.vel.x = 0; f.vel.z = 0;
        m.sfx('charge', f.pos, 1.4);
        const action = f.startAction('clap', {
          keys: windupKeys('clap', 0.28, windup),
          onUpdate: (ff, dt, t) => { if (t < windup) m.particles.hitSpark(ff.jointWorld('rHand'), '#bff4ff', 1, 0.3); },
        });
        m.cracks.push(new Crack(f, action, THUNDER_CLAP, () => {
          m.shake(0.5, 0.35);
          m.sfx('thunder', f.pos);
          m.sfx('crack', f.pos);
          const hand = f.jointWorld('rHand');
          m.particles.hitSpark(hand, '#e6ffff', 20, 1.5);
          m.fx.add(new Burst(m.fx, hand, { color: '#bff4ff', size: 1.6 }));
          m.fx.add(new Lightning(m.fx, hand, f.pos.clone().addScaledVector(f.forward(), 1), { width: 0.3, dur: 0.24, jag: 0.4 }));
          m.flash('#cffaff', 0.35);
        }));
      },
    },
  ],
  tick(f, dt) {
    if (Math.hypot(f.vel.x, f.vel.z) > 6 && f.onGround && Math.random() < dt * 20) {
      f.match.particles.emit({ pos: f.pos.clone().add(v3(0, 0.1, 0)), vel: v3((Math.random() - 0.5), 0.6, (Math.random() - 0.5)), life: 0.3, size: 0.25, sizeEnd: 0, color: '#fff7a0', alpha: 1, alphaEnd: 0, kind: 1, additive: true });
    }
  },
  accessory: boltBand,
};

// ============================================================ BOMBY
// Everything that makes him look like the drawing: a crossed out face, a crooked
// fuse with a big flame, thin arms, and a thick body and legs.
function bombyLook(rig) {
  const ink = new THREE.MeshBasicMaterial({ color: '#141418' });
  // the X replaces the face, so the eyes and brows go
  for (const o of [...rig.eyes, ...rig.brows, rig.xEyes]) { rig.face.remove(o); freeObject(o); }
  rig.eyes = []; rig.brows = [];
  // a marker line across the front of the head that sticks out past both edges
  const line = (angle, r, shift = 0) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const s = (i / 12 * 2 - 1) * 0.43;
      const z = Math.sqrt(Math.max(0, 0.325 ** 2 - s * s - shift * shift));
      pts.push(v3(Math.cos(angle) * s - Math.sin(angle) * shift, Math.sin(angle) * s + Math.cos(angle) * shift, z));
    }
    rig.face.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 6), ink));
  };
  line(-1.05, 0.046);
  line(0.2, 0.026, 0.04); line(0.08, 0.026); line(0.26, 0.026, -0.035);

  const fuse = new THREE.CatmullRomCurve3([v3(0.1, 0.28), v3(0.17, 0.36), v3(0.2, 0.46), v3(0.2, 0.56)]);
  rig.head.add(new THREE.Mesh(new THREE.TubeGeometry(fuse, 12, 0.022, 6), ink));
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: fuseFlameTex(), depthWrite: false, transparent: true, toneMapped: false }));
  flame.center.set(0.5, 0.08);
  flame.position.set(0.2, 0.54, 0);
  flame.scale.set(0.38, 0.48, 1);
  rig.head.add(flame);
  rig.fuseFlame = flame;

  for (const part of rig.parts.arms) part.scale.set(0.72, BOMBY.armReach, 0.72);
  for (const part of rig.parts.legs) part.scale.set(1.35, BOMBY.legReach, 1.35);
  rig.parts.torso.scale.set(1.5, 1, 1.5);
}

const BOMBY = {
  id: 'bomby', name: 'Bomby', title: 'Short fuse, big boom',
  color: '#14c4a2', scarfColor2: '#17171c', speed: 7.0, weight: 0.95, jump: 10.6, dmg: 4.2, scale: 1.0,
  attackStyle: 'fists', idle: 'bomby', flipDir: 1,
  armReach: 1.22, legReach: 1.12, // long limbs, and his punches and kicks reach as far
  headroom: 0.75, // the fuse and flame stand this far above his head
  blurb: 'Skips a flat bomb along the ground to blow a hole, and throws one that chases you.',
  powers: [
    {
      name: 'Bouncing Bomb', key: 'mine', cd: BOUNCING_BOMB.cooldown,
      desc: 'Skip a flat bomb along the ground. Nobody knows how many times it skips before it blows a hole!',
      use(f, m) {
        if (!f.onGround) return;
        f.cooldowns[0] = this.cd;
        f.yaw = f.targetYaw; // straight where he is aiming, with no aim help
        f.vel.x = 0; f.vel.z = 0;
        f.startAction('throwR', {
          events: [[0.22, () => {
            m.bombs.push(new SkippingBomb(m, f, BOUNCING_BOMB));
            m.sfx('whoosh', f.pos);
          }]],
        });
      },
    },
    {
      name: 'Chasing Bomb', key: 'bomb', cd: CHASING_BOMB.cooldown,
      desc: 'Throw a bomb that chases the closest enemy for a few seconds. Run!',
      use(f, m) {
        f.cooldowns[1] = this.cd;
        const tgt = nearestEnemy(f, CHASING_BOMB.range);
        if (tgt) f.yaw = f.targetYaw = Math.atan2(tgt.pos.x - f.pos.x, tgt.pos.z - f.pos.z);
        f.startAction('throwR', {
          events: [[0.22, () => {
            const p = f.jointWorld('rHand');
            m.addProjectile(new ChasingBomb(m, f, p, tgt, CHASING_BOMB), { ...CHASING_BOMB.hit });
            m.sfx('whoosh', p, 1.3);
          }]],
        });
      },
    },
  ],
  tick(f, dt) {
    const flame = f.rig.fuseFlame;
    if (!flame) return;
    flame.scale.set(0.38 + Math.sin(f.t * 23) * 0.03, 0.48 + Math.sin(f.t * 17) * 0.06, 1);
    if (Math.random() < dt * 6 && f.rig.root.visible) f.match.particles.hitSpark(flame.getWorldPosition(v3()), '#ffd27a', 1, 0.15);
  },
  accessory: bombyLook,
};

// ============================================================ THE MYSTERY FIGHTER
// The mouth from the drawing: no lips, only jagged teeth from the top and bottom.
let _mouthTex = null;
function mouthTex() {
  if (_mouthTex) return _mouthTex;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 192;
  const ctx = cv.getContext('2d');
  ctx.lineJoin = ctx.lineCap = 'round'; ctx.strokeStyle = '#141418';
  const mouth = () => { ctx.beginPath(); ctx.ellipse(128, 96, 118, 84, 0, 0, Math.PI * 2); };
  mouth(); ctx.fillStyle = '#3a0d16'; ctx.fill();
  ctx.save(); mouth(); ctx.clip();
  ctx.fillStyle = '#fffdf4'; ctx.lineWidth = 9;
  for (const [edge, pts] of [[-20, [[0, 70], [22, 30], [52, 88], [84, 26], [118, 92], [150, 28], [184, 90], [214, 30], [256, 72]]], [212, [[0, 120], [34, 162], [62, 112], [96, 164], [132, 108], [166, 164], [198, 112], [226, 160], [256, 122]]]]) {
    ctx.beginPath(); ctx.moveTo(-10, edge);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.lineTo(266, edge); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  mouth(); ctx.lineWidth = 11; ctx.stroke();
  _mouthTex = shared(new THREE.CanvasTexture(cv));
  _mouthTex.colorSpace = THREE.SRGBColorSpace;
  return _mouthTex;
}

// Egg shaped green head, a mouth full of teeth, no eyes, and a hooded cloak.
function mysteryLook(rig) {
  for (const o of [...rig.eyes, ...rig.brows, rig.xEyes]) { rig.face.remove(o); freeObject(o); }
  rig.eyes = []; rig.brows = [];
  // tall, and a little narrower at the chin
  const egg = (geo) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), w = 0.95 + 0.35 * Math.max(-0.3, Math.min(0.3, y));
      p.setXYZ(i, p.getX(i) * w, y * 1.28 + 0.07, p.getZ(i) * w);
    }
    geo.computeVertexNormals();
    return geo;
  };
  egg(rig.headMesh.geometry); // the outlines share it
  const wide = 2.1, tall = 1.25;
  const mouth = egg(new THREE.SphereGeometry(0.308, 24, 16, Math.PI / 2 - wide / 2, wide, 1.85 - tall / 2, tall));
  rig.face.add(new THREE.Mesh(mouth, new THREE.MeshBasicMaterial({ map: mouthTex(), transparent: true, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false })));

  rig.headMesh.material = rig.headMesh.material.clone(); // his own green skin
  rig.headMesh.material.uniforms.uBase.value.set('#d3ecb0');
  rig.headMesh.material.uniforms.uShade.value.set('#a9c985');
  rig.hood = makeHood();
  rig.face.add(rig.hood);
  rig.levelFace = true; // an egg can't tip its face up without the mouth sinking in

  for (const part of rig.parts.arms) part.scale.set(1, MYSTERY.armReach, 1);
  for (const part of rig.parts.legs) part.scale.set(1.1, MYSTERY.legReach, 1.1);
  rig.scarf.mesh.visible = false; // its tails would poke through the cloak
  rig.cloak = rig.addTrail(new Cloak());
  rig.stretch = rig.addTrail(new Stretch());
}

const MYSTERY = {
  // Nobody knows his name. Once he has one, change these two and it shows everywhere.
  id: 'mystery', name: '???', title: 'Unknown. No one knows his name.',
  color: '#7ac72e', scarfColor2: '#24331a', speed: 7.0, weight: 1.08, jump: 10.6, dmg: 4.2, scale: 0.98, thin: true,
  attackStyle: 'fists', idle: 'mystery', flipDir: 1,
  armReach: 1.55, legReach: 1.35, // long limbs, and his punches and kicks reach as far
  headroom: 0.65,
  blurb: 'Slams his head into the ground and drags you in. He can smell you, and he bites.',
  powers: [
    {
      name: 'Head Slam', key: 'headslam', cd: HEAD_SLAM.cooldown,
      desc: 'His head arcs up high and smashes a hole in the ground, and his arms drag enemies into it. Jump!',
      use(f, m) {
        if (!f.onGround) return;
        f.cooldowns[0] = this.cd;
        const tgt = nearestEnemy(f, HEAD_SLAM.length, 1.2);
        if (tgt) f.yaw = f.targetYaw = Math.atan2(tgt.pos.x - f.pos.x, tgt.pos.z - f.pos.z);
        f.vel.x = 0; f.vel.z = 0;
        m.sfx('charge', f.pos, 0.8);
        const action = f.startAction('headSlam', { keys: windupKeys('headSlam', 0.55, HEAD_SLAM.windup), onEnd: letGo });
        m.cracks.push(new HeadSlam(f, action, HEAD_SLAM, (c) => {
          m.shake(0.6, 0.4);
          m.sfx('crack', f.pos);
          m.sfx('thud', f.pos);
          const p = c.spot(m, c.length * 0.6, 0, 0.3);
          m.particles.dust(p, 16, 1.5, '#8d7b60');
          m.fx.add(new ShockRing(m.fx, p, { radius: 2.4, color: '#dfffb0', duration: 0.35, width: 0.4, dust: false }));
        }));
      },
    },
    {
      name: 'Sniff Bite', key: 'sniffbite', cd: SNIFF_BITE.cooldown,
      desc: 'He smells the closest enemy. Then his neck shoots out like a snake and he bites!',
      use(f, m) {
        if (!f.onGround) return;
        f.cooldowns[1] = this.cd;
        const { range, warning, speed } = SNIFF_BITE;
        f.yaw = f.targetYaw;
        f.vel.x = 0; f.vel.z = 0;
        m.sfx('sniff', f.pos);
        const action = f.startAction('sniff', { keys: windupKeys('sniff', 0.6, warning), len: warning + range / speed + 0.25, onEnd: letGo });
        m.bites.push(new Bite(m, f, action, nearestEnemy(f, range), SNIFF_BITE));
      },
    },
  ],
  accessory: mysteryLook,
};
const letGo = (f) => { if (f.rig.stretch) f.rig.stretch.release(); };

export const CHARACTERS = [REAPER, CHAIN, BLAZE, ZIP, BOMBY, MYSTERY];
export { attachScythe, dropScythe, nearestEnemy, randomLandSpot };
