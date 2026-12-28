import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { arena, distance, place, run } from './helpers.js';
import { CHARACTERS } from '../src/game/characters.js';
import { AI } from '../src/game/ai.js';

const RIGHT = new THREE.Vector3(1, 0, 0);
const drown = (f) => { f.pos.set(30, f.match.terrain.water - 0.2, 0); };

describe('hearts', () => {
  test('falling in the ocean costs one of three hearts and resets damage', () => {
    const { m, zip } = arena();
    expect(zip.hearts).toBe(3);
    zip.damage = 80;
    drown(zip);
    run(m, 0.1);
    expect(zip.hearts).toBe(2);
    run(m, 6, () => zip.state === 'normal');
    expect(zip.state).toBe('normal');
    expect(zip.damage).toBe(0);
    expect(m.terrain.isLand(zip.pos.x, zip.pos.z)).toBe(true);
  });

  test('the last fighter standing wins', () => {
    const { m, reaper, chain, blaze, zip } = arena();
    for (const f of [reaper, chain, blaze]) {
      expect(m.phase).toBe('fight');
      f.hearts = 1;
      drown(f);
      run(m, 2);
      expect(f.out).toBe(true);
    }
    expect(m.phase).toBe('end');
    expect(m.winner).toBe(zip);
  });

  test('a team wins once both fighters on the other team are out', () => {
    const { m, reaper, blaze, zip } = arena({ teams: true });
    reaper.hearts = blaze.hearts = zip.hearts = 1;
    drown(reaper); drown(blaze);
    run(m, 2);
    expect(m.phase).toBe('fight');
    drown(zip);
    run(m, 2);
    expect(m.phase).toBe('end');
    expect(m.winnerTeam).toBe(0);
  });
});

describe('hits', () => {
  test('more damage means bigger knockback', () => {
    const thrown = (damage) => {
      const { m, blaze, zip } = arena();
      place(zip, -4, 0);
      zip.damage = damage;
      zip.takeHit(blaze, { dmg: 5, kb: 5, dir: RIGHT });
      run(m, 0.5);
      return zip.pos.x + 4;
    };
    expect(thrown(60)).toBeGreaterThan(thrown(0) * 1.3);
  });

  test('a punch lands on an enemy but not on a teammate', () => {
    for (const teams of [false, true]) {
      const { m, reaper, chain } = arena({ teams });
      place(chain, 0, 0, Math.PI / 2);
      place(reaper, 1, 0);
      chain.intent = { attack: true };
      run(m, 0.3);
      expect(reaper.damage > 0).toBe(!teams);
    }
  });
});

describe('the island', () => {
  test('the tide starts to rise after 100 seconds of fighting', () => {
    const { m } = arena();
    const before = m.terrain.water;
    m.fightT = 99;
    run(m, 0.5);
    expect(m.terrain.water).toBe(before);
    run(m, 20);
    expect(m.terrain.water).toBeGreaterThan(before + 0.1);
  });

  test('walking never takes a fighter off dry land into the sea', () => {
    for (let k = 0; k < 8; k++) {
      const { m, zip } = arena();
      place(zip, 0, 0);
      const a = (k / 8) * Math.PI * 2;
      zip.intent = { mx: Math.cos(a), mz: Math.sin(a) };
      run(m, 6);
      expect(zip.hearts).toBe(3);
      expect(Math.hypot(zip.pos.x, zip.pos.z)).toBeGreaterThan(8); // he did get to the edge
      expect(m.terrain.heightAt(zip.pos.x, zip.pos.z)).toBeGreaterThanOrEqual(m.terrain.water);
    }
  });

  test('a fighter in the shallows can wade back but not farther out', () => {
    const wade = (toward) => {
      const { m, zip } = arena();
      let x = 0;
      while (m.terrain.heightAt(x, 0) > m.terrain.water + 0.1) x += 0.05;
      place(zip, x, 0);
      zip.intent = { mx: toward, mz: 0 };
      run(m, 3);
      return { m, zip };
    };
    const back = wade(-1);
    expect(back.m.terrain.isLand(back.zip.pos.x, back.zip.pos.z, 0.3)).toBe(true);
    const out = wade(1);
    expect(out.zip.hearts).toBe(3);
    expect(out.m.terrain.heightAt(out.zip.pos.x, out.zip.pos.z)).toBeGreaterThanOrEqual(out.m.terrain.water);
  });
});

describe('the scythe', () => {
  test('first appears about 3.5 seconds in, at least 5 m from the Reaper', () => {
    const { m, reaper } = arena({ scythe: true });
    const waited = run(m, 6, () => m.scythe.obj);
    expect(waited).toBeCloseTo(3.5, 1);
    expect(distance(m.scythe.pos, reaper.pos)).toBeGreaterThanOrEqual(5);
  });

  test('lasts 20 seconds, and the next one comes about 6 seconds later', () => {
    const { m, reaper } = arena({ scythe: true });
    reaper.def.attach(reaper);
    expect(run(m, 25, () => !reaper.data.hasScythe)).toBeCloseTo(20, 1);
    expect(run(m, 10, () => m.scythe.obj)).toBeCloseTo(6, 1);
  });

  test('is gone when the Reaper loses a heart', () => {
    const { m, reaper } = arena();
    reaper.def.attach(reaper);
    drown(reaper);
    run(m, 0.1);
    expect(reaper.data.hasScythe).toBe(false);
  });
});

test('every fighter has two powers and a name of their own', () => {
  for (const c of CHARACTERS) expect(c.powers).toHaveLength(2);
  expect(new Set(CHARACTERS.map((c) => c.name)).size).toBe(CHARACTERS.length);
});

test('a jump is about as high on a slow phone as on a fast screen', () => {
  const height = (fps) => {
    const { m, zip } = arena();
    zip.intent = { jump: true };
    const ground = zip.pos.y;
    let top = 0;
    for (let i = 0; i < fps; i++) {
      m.update(1 / fps, null);
      zip.intent = {};
      top = Math.max(top, zip.pos.y - ground);
    }
    return top;
  };
  expect(height(30) / height(120)).toBeGreaterThan(0.9);
});

test('a computer teammate runs over and frees a chained fighter', () => {
  const { m, reaper, chain } = arena({ teams: true });
  place(reaper, 0, 0);
  place(chain, 5, 0);
  chain.ai = new AI(chain, m, 'hard');
  reaper.trap(2.6);
  const took = run(m, 2.5, () => reaper.state !== 'trapped');
  expect(took).toBeLessThan(2.4);
  expect(m.heard).toContain('clank');
  expect(reaper.damage).toBe(0);
});
