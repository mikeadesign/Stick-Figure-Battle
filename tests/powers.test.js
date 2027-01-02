import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { arena, distance, place, press, run, withRandom } from './helpers.js';
import { FIREBALL, FLAME_ROCKET, SMASH_STRONG_CHANCE, SMASH_WARNING, THUNDER_CLAP } from '../src/game/characters.js';
import { AI } from '../src/game/ai.js';

const RIGHT = Math.PI / 2; // facing +X
const STRONG = 0; // the roll is strong when the random number is under the chance
const WEAK = 0.99;

// Reaper in the middle with his scythe, everyone else where the test puts them.
function withScythe(options) {
  const a = arena(options);
  place(a.reaper, 0, 0, RIGHT);
  a.reaper.def.attach(a.reaper);
  return a;
}
const smash = (reaper, roll) => withRandom(roll, () => press(reaper, 'p1'));

// Chain Flip taps for the close slam. holdFor aims for that long and throws.
function chainSlam(chain, holdFor = 0) {
  chain.intent = { p2: true, p2Held: true };
  chain.match.update(1 / 60, null);
  chain.intent = { p2Held: true };
  if (holdFor) run(chain.match, holdFor);
  chain.intent = { p2Held: false };
}

describe('Ground Smash', () => {
  test('is strong 22 percent of the time', () => {
    expect(SMASH_STRONG_CHANCE).toBe(0.22);
    for (const [roll, strong] of [[0.219, true], [0.221, false]]) {
      const { reaper } = withScythe();
      smash(reaper, roll);
      expect(reaper.action.strongSmash).toBe(strong);
    }
  });

  test('strong takes all three hearts', () => {
    const { m, reaper, zip } = withScythe();
    place(zip, 2, 0);
    smash(reaper, STRONG);
    run(m, 4);
    expect(zip.hearts).toBe(0);
    expect(zip.out).toBe(true);
    expect(reaper.hearts).toBe(3);
  });

  test('weak takes one heart and flings them at least 11 m from the hole', () => {
    const { m, reaper, zip } = withScythe();
    // from the edge of the island, so there is room to land that far away
    place(reaper, -8, 0, RIGHT);
    place(zip, -6, 0);
    smash(reaper, WEAK);
    run(m, 4, () => zip.state === 'flung');
    expect(zip.state).toBe('flung');
    run(m, 3, () => zip.state !== 'flung');
    expect(zip.hearts).toBe(2);
    expect(distance(zip.pos, { x: -8, z: 0 })).toBeGreaterThanOrEqual(10.8);
  });

  test('strong warns with three beeps for half a second, weak only whooshes', () => {
    expect(SMASH_WARNING).toBe(0.5);
    for (const [roll, beeps] of [[STRONG, 3], [WEAK, 0]]) {
      const { m, reaper } = withScythe();
      smash(reaper, roll);
      const waited = run(m, 2, () => m.heard.includes('crack'));
      expect(waited).toBeCloseTo(0.5, 1);
      expect(m.heard.filter((s) => s === 'smashWarn')).toHaveLength(beeps);
      expect(m.heard.includes('whoosh')).toBe(!beeps);
    }
  });

  test('hitting the Reaper before the scythe lands stops it', () => {
    const { m, reaper, zip } = withScythe();
    place(zip, 2, 0);
    smash(reaper, STRONG);
    run(m, 0.3);
    m.hit(zip, reaper, { dmg: 3, kb: 3 });
    run(m, 4);
    expect(m.heard).not.toContain('crack');
    expect(zip.hearts).toBe(3);
  });

  test('jumping in place does not save you, leaving the ring does', () => {
    const jumper = withScythe();
    place(jumper.zip, 2, 0);
    smash(jumper.reaper, STRONG);
    run(jumper.m, 0.9);
    jumper.zip.intent = { jump: true };
    run(jumper.m, 3);
    expect(jumper.zip.hearts).toBe(0);

    const runner = withScythe();
    place(runner.zip, 2, 0);
    smash(runner.reaper, STRONG);
    run(runner.m, 0.2);
    runner.zip.intent = { mx: 1 };
    run(runner.m, 0.8);
    runner.zip.intent = {};
    run(runner.m, 3);
    expect(runner.zip.hearts).toBe(3);
  });

  test('leaves a teammate in the ring alone', () => {
    const { m, reaper, chain } = withScythe({ teams: true });
    place(chain, 2, 0);
    smash(reaper, STRONG);
    run(m, 4);
    expect(chain.hearts).toBe(3);
  });

  test('computer fighters notice the warning more often on harder levels', () => {
    const { m, zip } = arena();
    const notice = (level) => new AI(zip, m, level).L.smashNotice;
    expect([notice('easy'), notice('normal'), notice('hard')]).toEqual([0.1, 0.6, 0.95]);
  });
});

test('both Reaper powers are locked without the scythe', () => {
  const { m, reaper } = arena();
  for (const button of ['p1', 'p2']) {
    press(reaper, button);
    expect(reaper.action).toBe(null);
    run(m, 1);
  }
  expect(m.heard.filter((s) => s === 'locked')).toHaveLength(2);
});

describe('Swing Shield', () => {
  // Everything the shield blocks, and how far away it is used from.
  const attacks = {
    punch: { who: 'zip', from: 1.6, button: 'attack' },
    'Flame Rocket': { who: 'blaze', from: 5, button: 'p2' },
    'Lightning Dash': { who: 'zip', from: 4, button: 'p1' },
  };
  function attack({ who, from, button }, { shield, side = 1 }) {
    const a = withScythe();
    const { m, reaper } = a, f = a[who];
    if (shield) press(reaper, 'p2');
    run(m, 0.6);
    place(f, side * from, 0, side > 0 ? -RIGHT : RIGHT);
    press(f, button);
    let pushed = false;
    run(m, 1.6, () => { pushed ||= f.state === 'hitstun'; });
    return { damage: reaper.damage, pushed, end: f.pos.x };
  }

  test.each(Object.keys(attacks))('blocks %s from the front only', (name) => {
    expect(attack(attacks[name], { shield: false }).damage).toBeGreaterThan(0);
    const front = attack(attacks[name], { shield: true });
    expect(front.damage).toBe(0);
    expect(front.pushed).toBe(name !== 'Flame Rocket'); // a blocked rocket doesn't push back
    expect(attack(attacks[name], { shield: true, side: -1 }).damage).toBeGreaterThan(0);
  });

  // The dash covers about a meter each frame, so where Zip is at the moment of
  // the hit depends on how far away he started. The block must not.
  const dashFrom = [];
  for (let from = 1.5; from <= 7; from += 0.25) dashFrom.push(from);

  test('blocks Lightning Dash from every distance and pushes Zip back', () => {
    for (const from of dashFrom) {
      const { damage, pushed, end } = attack({ who: 'zip', from, button: 'p1' }, { shield: true });
      expect(damage, `from ${from} m`).toBe(0);
      expect(pushed, `from ${from} m`).toBe(true);
      expect(end, `from ${from} m`).toBeGreaterThan(1.5); // still in front of the Reaper
    }
  });

  test('never blocks Lightning Dash from behind', () => {
    for (const from of dashFrom) {
      const { damage } = attack({ who: 'zip', from, button: 'p1' }, { shield: true, side: -1 });
      expect(damage, `from ${from} m`).toBeGreaterThan(0);
    }
  });

  // Ground powers go through it, also straight from the front.
  test.each([
    ['Backflip Quake', 'chain', 'p1', 3, 7],
    ['Thunder Clap', 'zip', 'p2', 3, 14],
    ['the Fireball crack', 'blaze', 'p1', 2, 14],
    ['the Fireball burst', 'blaze', 'p1', -2, 7],
  ])('does not block %s', (name, who, button, from, damage) => {
    const a = withScythe();
    const { m, reaper } = a;
    if (from < 0) reaper.yaw = reaper.targetYaw = -RIGHT; // Blaze has his back to him, he faces Blaze
    press(reaper, 'p2');
    run(m, 0.6);
    place(a[who], from, 0, -RIGHT);
    if (from < 0) a[who].aimAssist = () => {};
    press(a[who], button);
    run(m, 1.5, () => reaper.damage > 0);
    expect(reaper.data.shield.up).toBe(true);
    expect(reaper.data.shield.blocks(a[who].pos)).toBe(true);
    expect(reaper.damage).toBe(damage);
  });

  test('lasts 3.2 seconds', () => {
    const { m, reaper } = withScythe();
    press(reaper, 'p2');
    run(m, 1, () => reaper.data.shieldUp);
    expect(run(m, 5, () => !reaper.data.shieldUp)).toBeCloseTo(3.2, 1);
  });
});

describe('Backflip Quake', () => {
  test('dizzies everyone on the ground, hurts the close ones, and misses the air', () => {
    const { m, reaper, chain, blaze, zip } = arena();
    place(chain, 0, 0);
    place(zip, 3, 0);
    place(blaze, 10, 0);
    press(chain, 'p1');
    // the Reaper is in the air when Chain Flip lands
    run(m, 3, () => { if (chain.vel.y < -8) { reaper.pos.y = 6; reaper.onGround = false; } return m.heard.includes('quake'); });
    expect([zip.damage, blaze.damage, reaper.damage, chain.damage]).toEqual([7, 0, 0, 0]);
    expect([zip.state, blaze.state]).toEqual(['stunned', 'stunned']);
    expect([reaper.state, chain.state]).toEqual(['normal', 'normal']);
    expect(run(m, 3, () => blaze.state === 'normal')).toBeCloseTo(1.1, 1);
  });
});

// Hold a fighter in the air for as long as the test runs.
const hover = (f, height) => { f.pos.y = f.match.terrain.heightAt(f.pos.x, f.pos.z) + height; f.vel.y = 0; f.onGround = false; };

describe('Thunder Clap', () => {
  // Zip in the middle claps to the right. Returns what a fighter at x, z takes.
  function clap(x, z, { height = 0, teams = false } = {}) {
    const a = arena({ teams, red: ['zip', 'reaper'] });
    const { m, zip, reaper } = a;
    place(zip, -6, 0, RIGHT);
    place(reaper, -6 + x, z);
    press(zip, 'p2');
    zip.yaw = zip.targetYaw = RIGHT; // straight ahead, wherever the aim help turned him
    run(m, 1.5, () => { if (height) hover(reaper, height); });
    return reaper.damage;
  }

  test('has the numbers in docs/design.md', () => {
    expect(THUNDER_CLAP).toMatchObject({ cooldown: 8, length: 14, width: 1.2, windup: 0.4, speed: 28, hit: { dmg: 14 } });
  });

  test('hits only enemies standing on its line', () => {
    expect([clap(1.5, 0), clap(7, 0.5), clap(13.5, 0)]).toEqual([14, 14, 14]);
    expect([clap(7, 0.8), clap(7, -0.8), clap(14.6, 0), clap(-1.5, 0)]).toEqual([0, 0, 0, 0]);
  });

  test('misses anyone in the air, and a real jump clears it', () => {
    expect(clap(7, 0, { height: 0.5 })).toBe(0);
    const { m, zip, reaper } = arena();
    place(zip, -6, 0, RIGHT);
    place(reaper, 1, 0);
    press(zip, 'p2');
    run(m, 0.4);
    press(reaper, 'jump');
    run(m, 1.5);
    expect(reaper.damage).toBe(0);
    expect(reaper.onGround).toBe(true);
  });

  test('never hurts a teammate', () => {
    expect(clap(3, 0, { teams: true })).toBe(0);
  });

  test('a hit before the clap lands stops it', () => {
    const { m, zip, reaper, chain } = arena();
    place(zip, -6, 0, RIGHT);
    place(reaper, 1, 0);
    press(zip, 'p2');
    run(m, 0.2);
    m.hit(chain, zip, { dmg: 3, kb: 3 });
    run(m, 1.5);
    expect(reaper.damage).toBe(0);
    expect(m.cracks).toEqual([]);
  });
});

describe('Fireball', () => {
  // Blaze in the middle faces right. Damage from the first hit on a fighter at x, z.
  function fireball(x, z, { height = 0, teams = false } = {}) {
    const { m, blaze, reaper } = arena({ teams, red: ['blaze', 'reaper'] });
    place(blaze, 0, 0, RIGHT);
    place(reaper, x, z);
    blaze.aimAssist = () => {};
    press(blaze, 'p1');
    run(m, 0.46, () => { if (height) hover(reaper, height); });
    return reaper.damage;
  }

  // Someone who stays put on the burning ground, whatever hits them.
  function burning({ teams = false, height = 0, seconds = 6 } = {}) {
    const { m, blaze, reaper } = arena({ teams, red: ['blaze', 'reaper'] });
    place(blaze, 0, 0, RIGHT);
    press(blaze, 'p1');
    run(m, 0.5);
    expect(m.scorches).toHaveLength(1);
    const ticks = [];
    let was = 0;
    run(m, seconds, () => {
      place(reaper, 2, 0);
      if (height) hover(reaper, height);
      if (reaper.damage > was) ticks.push(reaper.damage - was);
      was = reaper.damage;
    });
    return { m, blaze, reaper, ticks };
  }

  test('has the numbers in docs/design.md', () => {
    expect(FIREBALL).toMatchObject({
      cooldown: 8,
      burst: { radius: 3.4, hit: { dmg: 7 } },
      crack: { length: 4.5, width: 2.4, windup: 0.4, hit: { dmg: 14 } },
      scorch: { radius: 3.4, duration: 4, every: 0.5, dmg: 2 },
    });
  });

  test('bursts all around him, and the crack in front hits twice as hard', () => {
    expect([fireball(-3, 0), fireball(0, 3), fireball(0, -3), fireball(2, 1.6)]).toEqual([7, 7, 7, 7]);
    expect([fireball(1.5, 0), fireball(3, 1), fireball(4.3, 0)]).toEqual([14, 14, 14]);
    expect([fireball(-3.8, 0), fireball(0, 3.8), fireball(4.9, 0)]).toEqual([0, 0, 0]);
  });

  test('a jump avoids the crack but not the burst', () => {
    expect(fireball(2, 0, { height: 0.8 })).toBe(7);
    expect(fireball(4.2, 0, { height: 0.8 })).toBe(0);
  });

  test('the ground burns for 4 seconds, 2 percent every half second', () => {
    const { m, ticks } = burning();
    expect(ticks).toEqual(Array(8).fill(2));
    expect(m.scorches).toEqual([]);
  });

  test('burning ground spares Blaze, teammates, and anyone in the air or off it', () => {
    const { blaze } = burning();
    expect(blaze.damage).toBe(0);
    expect(burning({ height: 0.5 }).ticks).toEqual([]);
    expect(burning({ teams: true }).ticks).toEqual([]);
  });

  test('stops hurting someone who walks off it, and does not break chains', () => {
    const { m, blaze, reaper } = arena();
    place(blaze, 0, 0, RIGHT);
    press(blaze, 'p1');
    run(m, 0.5);
    place(reaper, 2, 0);
    reaper.trap(2.6);
    run(m, 1.1);
    expect(reaper.damage).toBe(4);
    expect(reaper.state).toBe('trapped');
    place(reaper, 4.5, 0);
    run(m, 4);
    expect(reaper.damage).toBe(4);
  });

  test('never hurts a teammate', () => {
    expect([fireball(1.5, 0, { teams: true }), fireball(-2, 0, { teams: true })]).toEqual([0, 0]);
  });
});

test('Flame Rocket flies 13 m and can be thrown every 7 seconds', () => {
  expect(FLAME_ROCKET).toMatchObject({ cooldown: 7, range: 13, hit: { dmg: 9 } });
  const shoot = (x) => {
    const { m, blaze, zip } = arena();
    expect(blaze.def.powers[1].cd).toBe(7);
    place(blaze, -9, 0, RIGHT);
    place(zip, -9 + x, 0);
    press(blaze, 'p2');
    run(m, 2);
    return zip.damage;
  };
  expect([shoot(12), shoot(15)]).toEqual([9, 0]);
});

describe('computer fighters and the ground', () => {
  const alert = (f, m) => { f.ai = new AI(f, m, 'hard'); f.ai.L = { ...f.ai.L, smashNotice: 1 }; f.ai.plan = () => ({ mx: 0, mz: 0 }); };

  test('step out of a Thunder Clap when there is time, and jump it when there is not', () => {
    for (const [away, jumps] of [[10, false], [2, true]]) {
      const { m, zip, reaper } = arena();
      place(zip, -6, 0, RIGHT);
      place(reaper, -6 + away, 0);
      alert(reaper, m);
      if (jumps) reaper.def = { ...reaper.def, speed: 1 }; // too slow to get clear
      press(zip, 'p2');
      let jumped = false;
      run(m, 1.5, () => { jumped ||= !reaper.onGround; });
      expect(reaper.damage).toBe(0);
      expect(jumped).toBe(jumps);
    }
  });

  test('walk off burning ground and do not walk back in', () => {
    const { m, blaze, reaper } = arena();
    place(blaze, 0, 0, RIGHT);
    press(blaze, 'p1');
    run(m, 0.5);
    place(reaper, 2, 0);
    alert(reaper, m);
    reaper.ai.plan = () => ({ mx: -1, mz: 0 }); // it wants to go to Blaze
    run(m, 0.6);
    const after = reaper.damage;
    run(m, 3);
    expect(m.scorches).toHaveLength(1);
    expect(m.scorches[0].covers(reaper.pos)).toBe(false);
    expect(reaper.damage).toBe(after);
  });
});

describe('Chain Slam', () => {
  test('the close pull lasts 2.2 seconds and the thrown one 2.6', () => {
    for (const [hold, seconds] of [[0, 2.2], [0.5, 2.6]]) {
      const { m, chain, zip } = arena();
      place(chain, -6, 0, RIGHT);
      place(zip, 9, 6);
      chainSlam(chain, hold);
      run(m, 2, () => chain.data.vortex);
      expect(chain.data.vortex).toBeTruthy();
      expect(run(m, 5, () => !chain.data.vortex)).toBeCloseTo(seconds, 1);
    }
  });

  test('a long hold throws no farther than 11 m', () => {
    const { m, chain } = arena();
    place(chain, -9, 0, RIGHT);
    chainSlam(chain, 3);
    run(m, 2, () => chain.data.vortex);
    expect(distance(chain.data.vortex.pos, chain.pos)).toBeCloseTo(11, 0);
  });

  test('traps for 2.6 seconds, costs no heart, and then cannot trap for 3 seconds', () => {
    const { m, zip } = arena();
    zip.trap(2.6);
    expect(run(m, 5, () => zip.state !== 'trapped')).toBeCloseTo(2.6, 1);
    expect(zip.hearts).toBe(3);
    run(m, 2.8);
    expect(zip.trap(2.6)).toBe(false);
    run(m, 0.3);
    expect(zip.trap(2.6)).toBe(true);
  });

  test('pulls in and traps an enemy but not a teammate', () => {
    for (const teams of [false, true]) {
      const { m, chain, reaper } = arena({ teams });
      place(chain, -4, 0, RIGHT);
      place(reaper, 2, 0);
      chainSlam(chain, 0.5);
      run(m, 2.5, () => reaper.state === 'trapped');
      expect(reaper.state === 'trapped').toBe(!teams);
    }
  });

  test('the close slam can trap Chain Flip himself', () => {
    const { m, chain } = arena();
    place(chain, 0, 0, RIGHT);
    chainSlam(chain);
    run(m, 2.5, () => chain.state === 'trapped');
    expect(chain.state).toBe('trapped');
  });

  test('an enemy hit frees a trapped fighter', () => {
    const { m, blaze, zip } = arena();
    zip.trap(2.6);
    m.hit(blaze, zip, { dmg: 2, kb: 3, dir: new THREE.Vector3(1, 0, 0) });
    expect(zip.state).not.toBe('trapped');
  });
});

describe('teams', () => {
  // each power, used right next to one teammate and one enemy
  const powers = [['chain', 'p1'], ['blaze', 'p1'], ['blaze', 'p2'], ['zip', 'p1'], ['zip', 'p2']];
  test.each(powers)('%s %s hits enemies and passes through teammates', (who, button) => {
    for (const friendly of [true, false]) {
      const mate = 'reaper';
      const a = arena({ teams: true, red: friendly ? [who, mate] : [who, 'nobody'] });
      const f = a[who], other = a[mate];
      place(f, 0, 0, RIGHT);
      place(other, 2.5, 0);
      if (friendly) other.trap(2.6);
      press(f, button);
      run(a.m, 1.8, () => other.damage > 0);
      expect(other.damage > 0).toBe(!friendly);
      if (friendly) expect(other.state).toBe('trapped'); // powers don't free a teammate
    }
  });

  test('a basic attack frees a chained teammate without hurting them', () => {
    const { m, reaper, chain } = arena({ teams: true });
    place(chain, 0, 0, RIGHT);
    place(reaper, 1.1, 0);
    reaper.trap(2.6);
    run(m, 0.1);
    press(chain, 'attack');
    run(m, 0.4);
    expect(reaper.state).toBe('normal');
    expect(reaper.damage).toBe(0);
  });
});
