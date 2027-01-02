import { describe, expect, test } from 'vitest';
import { CHARACTERS, DASH_LENGTH } from '../src/game/characters.js';
import { AI } from '../src/game/ai.js';
import { FRAME, arena, distance, place, press, run } from './helpers.js';

const RIGHT = Math.PI / 2;

test('weights match docs/design.md', () => {
  expect(Object.fromEntries(CHARACTERS.map((c) => [c.id, c.weight]))).toEqual({
    reaper: 0.85, chain: 1.05, blaze: 1.0, zip: 0.95, bomby: 0.95, mystery: 1.08,
  });
});

describe('Lightning Dash and the water', () => {
  // Zip dashes from x meters past the shore on the right, `height` above the water.
  function dash(x, yaw, height = 0) {
    const { m, zip } = arena();
    let shore = 10;
    while (m.terrain.isLand(shore, 0, 0)) shore += 0.1;
    place(zip, shore + x, 0, yaw);
    if (height) { zip.pos.y = m.terrain.water + height; zip.onGround = false; }
    press(zip, 'p1');
    expect(zip.action.name).toBe('dash');
    run(m, 1, () => !zip.action);
    return { zip, m, moved: shore + x - zip.pos.x };
  }

  test('reaches 7 m on land', () => {
    expect(DASH_LENGTH).toBe(7);
    expect(dash(-9, -RIGHT).moved).toBeCloseTo(7, 0);
  });

  test('stops at the edge', () => {
    for (const back of [0.5, 2, 4, 6]) {
      const { zip, m } = dash(-back, RIGHT);
      expect(zip.state, `from ${back} m`).toBe('normal');
      expect(m.terrain.isLand(zip.pos.x, zip.pos.z, 0), `from ${back} m`).toBe(true);
    }
  });

  test('from over the sea, carries him back to land or leaves him in the air', () => {
    const back = dash(3, -RIGHT, 1.5);
    expect(back.zip.state).toBe('normal');
    expect(back.m.terrain.isLand(back.zip.pos.x, back.zip.pos.z, 0)).toBe(true);
    const out = dash(3, RIGHT, 1.5);
    expect(out.zip.state).toBe('normal');
    expect(out.zip.pos.y).toBeGreaterThan(out.m.terrain.water + 0.5);
  });
});

describe('a computer Zip', () => {
  function versus(distanceAway, cooldowns) {
    const a = arena();
    place(a.zip, 0, 0, RIGHT);
    place(a.chain, distanceAway, 0, -RIGHT);
    a.zip.cooldowns = cooldowns;
    a.zip.ai = new AI(a.zip, a.m, 'hard');
    a.zip.ai.target = a.chain;
    a.zip.ai.retargetT = 99;
    return a;
  }

  test('runs out of reach while both powers recharge, then comes back to strike', () => {
    const { m, zip, chain } = versus(1.5, [3, 7]);
    run(m, 1.5);
    expect(distance(zip.pos, chain.pos)).toBeGreaterThan(4.5);
    expect(chain.damage).toBe(0);
    run(m, 4, () => chain.damage > 0);
    expect(chain.damage).toBeGreaterThan(0);
  });

  test('does not dash into ground a Ground Smash is opening', () => {
    for (const smashing of [false, true]) {
      const { m, zip, chain } = versus(4.5, [0, 7]);
      if (smashing) chain.data.smash = { pos: chain.pos, t: 1, holeR: 0 };
      let dashed = false;
      for (let t = 0; t < 1; t += FRAME) { m.update(FRAME, null); dashed ||= zip.action?.name === 'dash'; }
      expect(dashed).toBe(!smashing);
    }
  });
});
