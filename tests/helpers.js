import * as THREE from 'three';
import { Terrain } from '../src/world/terrain.js';
import { createFoliage } from '../src/world/foliage.js';
import { Match } from '../src/game/match.js';
import { Burst } from '../src/fx/vfx.js';
import { CHARACTERS } from '../src/game/characters.js';

export const FRAME = 1 / 60;
// The design has matches end in about 3.5 minutes. Anything past this is a stuck match.
export const LONGEST_MATCH = 5 * 60;

// Repeatable random numbers.
export function seed(n) {
  let a = n >>> 0;
  Math.random = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Run fn with every random number equal to value.
export function withRandom(value, fn) {
  const real = Math.random;
  Math.random = () => value;
  try { return fn(); } finally { Math.random = real; }
}

// The island is slow to build and only its water level changes, so share one.
let island = null;

// Everything a match needs from the real stage, minus the drawing.
export function makeStage() {
  if (!island) {
    const terrain = new Terrain();
    island = { terrain, water: terrain.water, colliders: createFoliage(terrain, 'low').colliders };
  }
  island.terrain.water = island.water;
  return {
    scene: new THREE.Scene(), terrain: island.terrain, colliders: island.colliders,
    camera: new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 2000),
    renderer: { domElement: { height: 300 } },
  };
}

// Four computer fighters. In teams, Reaper and Chain Flip play Blaze and Zip,
// unless red names two other fighters. Bomby and the mystery
// fighter sit out unless fighters names them.
export const FIRST_FOUR = ['reaper', 'chain', 'blaze', 'zip'];
export function computerSlots(red = ['reaper', 'chain'], fighters = FIRST_FOUR) {
  return fighters.map((id) => ({ ci: CHARACTERS.findIndex((c) => c.id === id), human: false, num: 1, team: red.includes(id) ? 0 : 1 }));
}

// The first match builds a few shared textures, and three.js spends random
// numbers on naming them. Build them up front so a seed always means the same match.
export function warmUp(stage) {
  const m = new Match(stage, { slots: computerSlots() });
  m.fx.add(new Burst(m.fx, new THREE.Vector3()));
  m.dispose();
}

// A quiet fight for testing one rule: nobody moves unless the test sets their
// intent, there are no trees or rocks, and no scythe appears unless asked for.
// Fighters wait in a row at the back. Returns the match with each fighter by id.
export function arena({ teams = false, red, fighters, scythe = false } = {}) {
  seed(1);
  const stage = makeStage();
  stage.colliders = [];
  const m = new Match(stage, { slots: computerSlots(red, fighters), teams });
  m.phase = 'fight';
  if (!scythe) m.updateScythe = () => {};
  m.heard = [];
  m.sfx = (name) => m.heard.push(name);
  const by = {};
  m.fighters.forEach((f, i) => {
    f.ai = null;
    f.intent = {};
    by[f.def.id] = f;
    place(f, [-9, -3, 3, 9][i], -7);
  });
  // three.js spends random numbers on naming every object it builds, so start the
  // luck over here. Then how a fighter is drawn can't change how a test plays out.
  seed(1);
  return { m, ...by };
}

export function place(f, x, z, yaw = 0) {
  f.pos.set(x, f.match.terrain.heightAt(x, z), z);
  f.vel.set(0, 0, 0);
  f.yaw = f.targetYaw = yaw;
  f.onGround = true;
}

export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Step the match for some seconds of game time, or until done() is true.
// Returns how much game time went by. Hits freeze the game for a moment, so
// this counts the game's own clock and not frames.
export function run(m, seconds, done = () => false) {
  const start = m.time;
  while (m.time - start < seconds - 1e-6) {
    m.update(FRAME, null);
    if (done()) break;
  }
  return m.time - start;
}

// Press a button for one frame.
export function press(f, button) {
  f.intent = { [button]: true };
  f.match.update(FRAME, null);
  f.intent = {};
}

// Play a whole match between computer fighters and check, every frame, that
// nothing impossible happens. The same seed always plays the same match.
export function playMatch({ seed: n, difficulty, teams, fighters, red }) {
  const stage = makeStage();
  warmUp(stage);
  seed(n);
  const m = new Match(stage, { slots: computerSlots(red, fighters), difficulty, teams });
  const problems = new Set();
  const seen = m.fighters.map((f) => ({ hearts: f.hearts, state: f.state, since: 0, action: null, actionSince: 0 }));
  let frames = 0;
  while (m.phase !== 'end' && m.time < LONGEST_MATCH) {
    m.update(FRAME, null);
    frames++;
    m.fighters.forEach((f, i) => {
      const was = seen[i];
      const numbers = [f.pos.x, f.pos.y, f.pos.z, f.vel.x, f.vel.y, f.vel.z, f.damage, f.yaw];
      if (!numbers.every(Number.isFinite)) problems.add(`${f.name} has a broken position, speed, or damage`);
      if (f.hearts < 0 || f.hearts > was.hearts) problems.add(`${f.name} went from ${was.hearts} to ${f.hearts} hearts`);
      was.hearts = f.hearts;
      if (f.state !== was.state) { was.state = f.state; was.since = m.time; }
      if (!['normal', 'out'].includes(f.state) && m.time - was.since > 8) problems.add(`${f.name} is stuck in ${f.state}`);
      if (f.action !== was.action) { was.action = f.action; was.actionSince = m.time; }
      if (f.action && m.time - was.actionSince > 10) problems.add(`${f.name} never finishes ${f.action.name}`);
    });
  }
  const result = {
    ended: m.phase === 'end', minutes: m.time / 60, frames, problems: [...problems],
    standing: m.fighters.filter((f) => !f.out).map((f) => f.def.id), winner: m.winner && m.winner.def.id,
    teamsLeft: new Set(m.fighters.filter((f) => !f.out).map((f) => f.team)).size,
    places: m.fighters.map((f) => f.pos.toArray()),
  };
  m.dispose();
  return result;
}
