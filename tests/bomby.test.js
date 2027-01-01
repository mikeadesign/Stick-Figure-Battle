import { describe, expect, test } from 'vitest';
import { arena, distance, makeStage, place, press, run, withRandom } from './helpers.js';
import { BOUNCING_BOMB, CHARACTERS, CHASING_BOMB } from '../src/game/characters.js';
import { Match, shuffledFighters } from '../src/game/match.js';
import { AI } from '../src/game/ai.js';

const RIGHT = Math.PI / 2; // facing +X
const WITH_BOMBY = ['bomby', 'reaper', 'chain', 'zip'];

// Bomby at the left edge of the plateau facing right, the others at the back.
function setup(options) {
  const a = arena({ fighters: WITH_BOMBY, ...options });
  place(a.bomby, -7, 0, RIGHT);
  return a;
}
// The roll picks from the three skip counts: 0 is 3 skips, 0.5 is 4, 0.99 is 5.
function skip(a, roll = 0) {
  press(a.bomby, 'p1');
  withRandom(roll, () => run(a.m, 0.4, () => a.m.bombs.length > 0));
  expect(a.m.bombs).toHaveLength(1);
  return a.m.bombs[0];
}
const untilHole = (m, each = () => {}) => run(m, 3, () => { each(); return m.holes.length > 0; });
const hover = (f, height) => { f.pos.y = f.match.terrain.heightAt(f.pos.x, f.pos.z) + height; f.vel.y = 0; f.onGround = false; };

test('both bombs have the numbers in docs/design.md', () => {
  expect(BOUNCING_BOMB).toMatchObject({ cooldown: 8, skips: [3, 4, 5], distance: 2.5, fuse: 0.3, hole: { radius: 2.5, duration: 1.5, hit: { dmg: 14 } } });
  expect(CHASING_BOMB).toMatchObject({ cooldown: 5, range: 14, time: 3, speed: 6.3, hit: { dmg: 8 } });
  const slowest = Math.min(...CHARACTERS.map((c) => c.speed));
  expect(CHASING_BOMB.speed).toBeLessThan(slowest);
});

describe('Bouncing Bomb', () => {
  test('skips 3, 4, or 5 times in a low straight line, then blows a hole there', () => {
    for (const [roll, skips] of [[0, 3], [0.5, 4], [0.99, 5]]) {
      const a = setup();
      const { m } = a;
      const bomb = skip(a, roll);
      a.bomby.intent = { mz: 1, p1: true }; // moving and holding the button change nothing
      untilHole(m, () => {
        expect(bomb.pos.z).toBeCloseTo(0, 5);
        expect(bomb.pos.y - m.terrain.heightAt(bomb.pos.x, bomb.pos.z)).toBeLessThan(1.2);
      });
      expect(m.heard.filter((s) => s === 'skip')).toHaveLength(skips);
      expect(m.holes[0].pos.x).toBeCloseTo(-7 + skips * 2.5, 5);
    }
  });

  test('passes through fighters, and its cracks hurt nobody', () => {
    const a = setup();
    place(a.reaper, -4.5, 0); // on the first skip
    place(a.zip, -3.2, 0);
    skip(a);
    run(a.m, 3);
    expect([a.reaper.damage, a.zip.damage]).toEqual([0, 0]);
    expect(a.m.heard).toContain('boom');
  });

  test('the hole hurts everyone standing in it once, and takes no heart', () => {
    const a = setup();
    const { m, reaper, chain, zip } = a;
    place(reaper, 0.5, 1); place(chain, 2.5, 0); place(zip, 3.3, 0); // the hole is at 0.5, 0
    skip(a);
    untilHole(m);
    expect([reaper.damage, chain.damage, zip.damage, a.bomby.damage]).toEqual([14, 14, 0, 0]);
    place(reaper, 0.5, 0);
    run(m, 0.5);
    expect(reaper.damage).toBe(14);
    expect(reaper.hearts).toBe(3);
  });

  test('stays open for 1.5 seconds and catches anyone who comes down in it', () => {
    const a = setup();
    const { m, reaper } = a;
    place(reaper, 0.5, 0.5);
    skip(a);
    untilHole(m, () => hover(reaper, 1));
    expect(reaper.damage).toBe(0); // the jump avoided the blast
    run(m, 0.6, () => reaper.damage > 0);
    expect(reaper.damage).toBe(14);
    expect(run(m, 3, () => m.holes.length === 0)).toBeLessThan(1.5);

    const late = setup();
    skip(late);
    untilHole(late.m);
    expect(run(late.m, 3, () => late.m.holes.length === 0)).toBeCloseTo(1.5, 1);
    place(late.reaper, 0.5, 0);
    run(late.m, 0.5);
    expect(late.reaper.damage).toBe(0);
  });

  test('sinks without a hole when it reaches the water', () => {
    const a = setup();
    place(a.bomby, 13, 0, RIGHT);
    skip(a, 0.99);
    run(a.m, 3, () => a.m.bombs.length === 0);
    expect(a.m.heard).toContain('splash');
    expect(a.m.holes).toEqual([]);
  });

  test('goes under Swing Shield', () => {
    const a = setup();
    const { m, reaper } = a;
    place(reaper, 1.5, 0, -RIGHT);
    reaper.def.attach(reaper);
    press(reaper, 'p2');
    run(m, 0.6);
    skip(a);
    untilHole(m);
    expect(reaper.data.shield.blocks(a.bomby.pos)).toBe(true);
    expect(reaper.damage).toBe(14);
  });

  test('does not hurt a teammate', () => {
    const a = setup({ teams: true, red: ['bomby', 'reaper'] });
    place(a.reaper, 0.5, 0.5); place(a.zip, 0.5, -1);
    skip(a);
    run(a.m, 3);
    expect([a.reaper.damage, a.zip.damage]).toEqual([0, 14]);
  });
});

describe('Chasing Bomb', () => {
  const chase = (a) => { press(a.bomby, 'p2'); run(a.m, 0.5, () => a.m.projectiles.length > 0); return a.m.projectiles[0]; };

  test('goes for the closest enemy, also behind him, and hits for 8', () => {
    const a = setup();
    place(a.bomby, 0, 0, RIGHT); place(a.reaper, -4, 0); place(a.zip, 6, 0);
    expect(chase(a).target).toBe(a.reaper);
    run(a.m, 3);
    expect([a.reaper.damage, a.zip.damage]).toEqual([8, 0]);
  });

  test('follows a fighter who steps aside, but never catches one who runs', () => {
    const a = setup();
    place(a.reaper, 0, 0);
    chase(a);
    a.reaper.intent = { mz: 1 };
    run(a.m, 0.4);
    a.reaper.intent = {};
    run(a.m, 3);
    expect(a.reaper.damage).toBe(8);

    const b = setup();
    place(b.reaper, -3, 0); // the slowest fighter
    const bomb = chase(b);
    b.reaper.intent = { mx: 1 };
    expect(run(b.m, 5, () => bomb.dead)).toBeCloseTo(3, 1);
    expect(b.reaper.damage).toBe(0);
  });

  test('gives up after 3 seconds without hurting anyone', () => {
    const a = setup();
    place(a.reaper, 5, 0);
    const bomb = chase(a);
    expect(run(a.m, 5, () => { place(a.reaper, bomb.pos.x + 3, bomb.pos.z * 0.9); return bomb.dead; })).toBeCloseTo(3, 1);
    run(a.m, 0.1);
    expect(a.reaper.damage).toBe(0);
    expect(a.m.projectiles).toHaveLength(0);
  });

  test('pops on a tree and sinks in the water', () => {
    const a = setup();
    a.m.colliders = [{ x: -2, z: 0, r: 0.6 }];
    place(a.reaper, 3, 0);
    const bomb = chase(a);
    expect(run(a.m, 3, () => bomb.dead)).toBeLessThan(1);
    expect(a.reaper.damage).toBe(0);

    const b = setup();
    place(b.bomby, 13, 0, RIGHT);
    for (const f of [b.reaper, b.chain, b.zip]) place(f, -9, 0);
    const lost = chase(b); // nobody within 14 m, so it flies straight out to sea
    expect(lost.target).toBe(null);
    run(b.m, 3, () => lost.dead);
    expect(b.m.heard).toContain('splash');
  });

  test('Swing Shield blocks it from the front only', () => {
    for (const [facing, damage] of [[-RIGHT, 0], [RIGHT, 8]]) {
      const a = setup();
      place(a.reaper, -2, 0, facing);
      a.reaper.def.attach(a.reaper);
      press(a.reaper, 'p2');
      run(a.m, 0.5);
      chase(a);
      run(a.m, 1.5);
      expect(a.reaper.damage).toBe(damage);
    }
  });

  test('passes through a teammate on the way to an enemy', () => {
    const a = setup({ teams: true, red: ['bomby', 'reaper'] });
    place(a.reaper, -5, 0); place(a.zip, -2, 0);
    expect(chase(a).target).toBe(a.zip);
    run(a.m, 2);
    expect([a.reaper.damage, a.zip.damage]).toEqual([0, 8]);
  });
});

describe('five fighters, four spots', () => {
  test('a match has four different fighters, and anyone can sit out', () => {
    const missing = new Set();
    for (let i = 0; i < 40; i++) {
      const m = new Match(makeStage(), { playerChar: 4 });
      const ids = m.fighters.map((f) => f.def.id);
      expect(ids[0]).toBe('bomby');
      expect(new Set(ids).size).toBe(4);
      missing.add(CHARACTERS.find((c) => !ids.includes(c.id)).id);
      m.dispose();
    }
    expect([...missing].sort()).toEqual(['blaze', 'chain', 'reaper', 'zip']);
    expect(shuffledFighters([1, 4]).sort()).toEqual([0, 2, 3]);
  }, 20000);
});

describe('computer fighters', () => {
  const alert = (f, m) => { f.ai = new AI(f, m, 'hard'); f.ai.L = { ...f.ai.L, smashNotice: 1 }; f.ai.plan = () => ({ mx: 0, mz: 0 }); };

  test('get out of the way of the skipping bomb', () => {
    const a = setup();
    place(a.reaper, 1, 0.5);
    alert(a.reaper, a.m);
    skip(a);
    run(a.m, 3);
    expect(a.reaper.damage).toBe(0);
  });

  test('stay out of an open hole', () => {
    const a = setup();
    skip(a);
    untilHole(a.m);
    place(a.reaper, 4, 0);
    alert(a.reaper, a.m);
    a.reaper.ai.plan = () => ({ mx: -1, mz: 0 });
    run(a.m, 1.4);
    expect(a.reaper.damage).toBe(0);
    expect(distance(a.reaper.pos, a.m.holes[0].pos)).toBeGreaterThan(2.5);
  });

  test('can use both of his powers', () => {
    const a = setup();
    place(a.zip, 1, 0);
    a.bomby.ai = new AI(a.bomby, a.m, 'hard');
    run(a.m, 12);
    expect(a.m.heard).toContain('skip');
    expect(a.m.heard.filter((s) => s === 'whoosh').length).toBeGreaterThan(1);
  });
});
