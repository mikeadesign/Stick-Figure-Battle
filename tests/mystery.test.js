import { describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import { arena, makeStage, place, press, run } from './helpers.js';
import { CHARACTERS, HEAD_SLAM, SNIFF_BITE } from '../src/game/characters.js';
import { Match, shuffledFighters } from '../src/game/match.js';
import { AI } from '../src/game/ai.js';

const RIGHT = Math.PI / 2; // facing +X
const WITH_HIM = ['mystery', 'reaper', 'chain', 'zip'];

// Him at the left facing right, the others at the back out of reach.
function setup(options) {
  const a = arena({ fighters: WITH_HIM, ...options });
  place(a.mystery, -6, 0, RIGHT);
  return a;
}
const hover = (f, height) => { f.pos.y = f.match.terrain.heightAt(f.pos.x, f.pos.z) + height; f.vel.y = 0; f.onGround = false; };
// Press Head Slam straight ahead, wherever the aim help turned him.
function slam(a) {
  press(a.mystery, 'p1');
  a.mystery.yaw = a.mystery.targetYaw = RIGHT;
  expect(a.m.cracks).toHaveLength(1);
  return a.m.cracks[0];
}
const shieldUp = (a, yaw) => {
  a.reaper.yaw = a.reaper.targetYaw = yaw;
  a.reaper.def.attach(a.reaper);
  press(a.reaper, 'p2');
  run(a.m, 0.5);
};

test('his card gives no name and calls him unknown', () => {
  const def = CHARACTERS.find((c) => c.id === 'mystery');
  expect(def.name).toBe('???');
  expect(def.title).toMatch(/unknown/i);
  expect(def.title).toMatch(/no one knows his name/i);
});

test('both powers have the numbers in docs/design.md', () => {
  expect(HEAD_SLAM).toMatchObject({ cooldown: 8, length: 5.5, width: 2.4, windup: 0.5, grab: { reach: 4.5, width: 5, time: 0.25 }, hit: { dmg: 14 } });
  expect(SNIFF_BITE).toMatchObject({ cooldown: 4, range: 7.5, warning: 0.5, lock: 0.15, speed: 40, hit: { dmg: 10 } });
});

test.each(['p1', 'p2'])('his hood goes with his head and his cloak stays on his shoulders during %s', (power) => {
  const a = setup();
  place(a.zip, -1, 0, -RIGHT);
  press(a.mystery, power);
  const { rig } = a.mystery, neck = new Vector3(), head = new Vector3(), hood = new Vector3(), top = new Vector3();
  let farthest = 0;
  for (let i = 0; i < 90; i++) {
    run(a.m, 1 / 60);
    rig.root.updateMatrixWorld(true);
    rig.spine.getWorldPosition(neck);
    rig.headMesh.getWorldPosition(head);
    rig.hood.getWorldPosition(hood);
    top.fromBufferAttribute(rig.cloak.geo.attributes.position, 12);
    expect(hood.distanceTo(head)).toBeLessThan(0.3);
    expect(top.distanceTo(neck)).toBeLessThan(1);
    farthest = Math.max(farthest, head.distanceTo(top));
  }
  expect(farthest).toBeGreaterThan(2);
});

test('his hood and cloak are solid cloth', () => {
  const { rig } = setup().mystery;
  for (const cloth of [rig.hood, rig.cloak.object]) cloth.traverse((o) => { if (o.material) expect(o.material).toMatchObject({ transparent: false, opacity: 1 }); });
});

describe('Head Slam', () => {
  // What a fighter at x, z from him takes.
  function slammed(x, z, { height = 0, teams = false } = {}) {
    const a = setup({ teams, red: ['mystery', 'reaper'] });
    place(a.reaper, -6 + x, z);
    slam(a);
    let grabbed = false, mid = null;
    run(a.m, 1.2, () => {
      if (height && !a.m.heard.includes('crack')) hover(a.reaper, height);
      grabbed ||= a.m.heard.includes('tentacle');
      if (a.reaper.damage && !mid) mid = a.reaper.pos.z;
    });
    expect(a.reaper.hearts).toBe(3);
    return { damage: a.reaper.damage, grabbed, z: mid };
  }

  test('opens a hole in a short lane in front of him', () => {
    for (const [x, z] of [[1, 0], [3, 1], [5.2, 0], [5.2, -1]]) expect(slammed(x, z)).toMatchObject({ damage: 14, grabbed: false });
    for (const [x, z] of [[-1.2, 0], [6, 0], [5.2, 1.5]]) expect(slammed(x, z)).toMatchObject({ damage: 0, grabbed: false });
  });

  test('his arms drag enemies beside the lane into it', () => {
    for (const [x, z] of [[2, 2.2], [3, -2.2], [4.2, 1.8]]) {
      const r = slammed(x, z);
      expect(r).toMatchObject({ damage: 14, grabbed: true });
      expect(Math.abs(r.z)).toBeLessThan(0.3); // hit in the middle of the lane
    }
    expect(slammed(2, 2.8)).toMatchObject({ damage: 0, grabbed: false }); // out of his reach
  });

  test('a jump saves you from the hole and from his arms', () => {
    expect(slammed(3, 0, { height: 0.5 }).damage).toBe(0);
    expect(slammed(2, 2.2, { height: 0.5 })).toMatchObject({ damage: 0, grabbed: false });
    for (const z of [0, 2]) {
      const a = setup();
      place(a.reaper, -3, z);
      slam(a);
      run(a.m, 0.3);
      press(a.reaper, 'jump');
      run(a.m, 1.5);
      expect(a.reaper.damage).toBe(0);
      expect(a.reaper.onGround).toBe(true);
    }
  });

  test('never hurts or grabs a teammate', () => {
    expect(slammed(3, 0, { teams: true }).damage).toBe(0);
    expect(slammed(2, 2.2, { teams: true })).toMatchObject({ damage: 0, grabbed: false });
  });

  test('a hit before it lands stops it, and a hit during the drag makes him let go', () => {
    const early = setup();
    place(early.reaper, -3, 0);
    slam(early);
    run(early.m, 0.3);
    early.m.hit(early.chain, early.mystery, { dmg: 3, kb: 3 });
    run(early.m, 1.5);
    expect(early.reaper.damage).toBe(0);
    expect(early.m.heard).not.toContain('crack');
    expect(early.m.cracks).toEqual([]);

    const late = setup();
    place(late.reaper, -4, 2);
    const s = slam(late);
    run(late.m, 1, () => s.held.length > 0);
    run(late.m, 0.05);
    late.m.hit(late.chain, late.mystery, { dmg: 3, kb: 3 });
    run(late.m, 1);
    expect(late.reaper.damage).toBe(0);
    expect(late.reaper.state).toBe('normal');
  });

  test('goes through Swing Shield, his arms too', () => {
    for (const z of [0, 2]) {
      const a = setup();
      place(a.reaper, -3, z);
      shieldUp(a, Math.atan2(-3, -z));
      expect(a.reaper.data.shield.blocks(a.mystery.pos)).toBe(true);
      slam(a);
      run(a.m, 1.5);
      expect(a.reaper.damage).toBe(14);
    }
  });
});

describe('Sniff Bite', () => {
  const bite = (a) => { press(a.mystery, 'p2'); expect(a.m.bites).toHaveLength(1); return a.m.bites[0]; };
  const until = (a, done) => run(a.m, 2, done);

  test('smells the closest enemy, also behind him, warns, then bites for 10', () => {
    const a = setup();
    place(a.mystery, 0, 0, RIGHT); place(a.reaper, -4, 0); place(a.zip, 6, 0);
    const b = bite(a);
    expect(b.target).toBe(a.reaper);
    expect(run(a.m, 2, () => a.reaper.damage > 0)).toBeGreaterThan(0.5);
    run(a.m, 1);
    expect([a.reaper.damage, a.zip.damage]).toEqual([10, 0]);
    expect(a.m.heard.indexOf('sniff')).toBeLessThan(a.m.heard.indexOf('bite'));
  });

  test('bites only the first enemy in line', () => {
    const a = setup();
    place(a.reaper, -2, 0); place(a.zip, 0, 0);
    bite(a);
    run(a.m, 1);
    expect([a.reaper.damage, a.zip.damage]).toEqual([10, 0]);
  });

  test('stepping aside or jumping after the aim locks dodges it', () => {
    const side = setup();
    place(side.zip, 0, 0);
    side.zip.intent = { mz: 1 };
    bite(side);
    side.zip.intent = { mz: 1 };
    run(side.m, 1);
    expect(side.zip.damage).toBe(0);

    const up = setup();
    place(up.zip, 0, 0);
    const b = bite(up);
    until(up, () => b.wait < 0.2);
    press(up.zip, 'jump');
    run(up.m, 1);
    expect(up.zip.damage).toBe(0);
  });

  test('with nobody in range it strikes straight ahead, 7.5 m and no farther', () => {
    const a = setup();
    place(a.reaper, 2, 0);
    const b = bite(a);
    expect(b.target).toBe(null);
    until(a, () => b.done);
    expect(b.reach).toBe(7.5);
    expect(b.dir.x).toBeCloseTo(1, 5);
    expect(a.reaper.damage).toBe(0);
  });

  test('stops at a tree', () => {
    const a = setup();
    a.m.colliders = [{ x: -3, z: 0, r: 0.6 }];
    place(a.reaper, 0, 0);
    const b = bite(a);
    until(a, () => b.done);
    expect(b.reach).toBeCloseTo(2.4, 1);
    expect(a.reaper.damage).toBe(0);
  });

  test('Swing Shield blocks it from the front only', () => {
    for (const [facing, damage] of [[-RIGHT, 0], [RIGHT, 10]]) {
      const a = setup();
      place(a.reaper, -2, 0);
      shieldUp(a, facing);
      bite(a);
      let pushed = false;
      run(a.m, 1.2, () => { pushed ||= a.mystery.state === 'hitstun'; });
      expect(a.reaper.damage).toBe(damage);
      expect(pushed).toBe(!damage);
    }
  });

  test('never smells or bites a teammate, even one in the way', () => {
    const a = setup({ teams: true, red: ['mystery', 'reaper'] });
    place(a.reaper, -4, 0); place(a.zip, -1, 0);
    expect(bite(a).target).toBe(a.zip);
    run(a.m, 1);
    expect([a.reaper.damage, a.zip.damage]).toEqual([0, 10]);
  });

  test('a hit while he smells stops it', () => {
    const a = setup();
    place(a.reaper, -2, 0);
    const b = bite(a);
    run(a.m, 0.2);
    a.m.hit(a.chain, a.mystery, { dmg: 3, kb: 3 });
    run(a.m, 1);
    expect(b.done).toBe(true);
    expect(a.reaper.damage).toBe(0);
  });
});

test('his neck and arms stretch for the powers and snap back, also when he is hit', () => {
  for (const [button, hit] of [['p1', false], ['p2', false], ['p1', true]]) {
    const a = setup();
    const { stretch, head, arms } = a.mystery.rig, rest = head.position.toArray();
    press(a.mystery, button);
    let far = 0;
    run(a.m, 0.6, () => { far = Math.max(far, a.mystery.headWorld().distanceTo(a.mystery.chest())); });
    expect(far).toBeGreaterThan(2);
    if (hit) a.m.hit(a.chain, a.mystery, { dmg: 3, kb: 3 });
    run(a.m, 1.5);
    expect(stretch.out).toBe(false);
    expect(head.position.toArray()).toEqual(rest);
    expect(arms.l.sh.visible && arms.r.sh.visible).toBe(true);
  }
});

test('six fighters, four spots: two sit out, and anyone can', () => {
  const missing = new Set();
  for (let i = 0; i < 20; i++) {
    const m = new Match(makeStage(), { playerChar: 5 });
    const ids = m.fighters.map((f) => f.def.id);
    expect(ids[0]).toBe('mystery');
    expect(new Set(ids).size).toBe(4);
    for (const c of CHARACTERS) if (!ids.includes(c.id)) missing.add(c.id);
    m.dispose();
  }
  expect(CHARACTERS).toHaveLength(6);
  expect([...missing].sort()).toEqual(['blaze', 'bomby', 'chain', 'reaper', 'zip']);
  expect(shuffledFighters([1, 5]).sort()).toEqual([0, 2, 3, 4]);
}, 20000);

describe('computer fighters', () => {
  const alert = (f, m, notice = 1) => { f.ai = new AI(f, m, 'hard'); f.ai.L = { ...f.ai.L, smashNotice: notice }; f.ai.plan = () => ({ mx: 0, mz: 0 }); };

  test('get away from Head Slam, in the lane or beside it, when they notice it', () => {
    for (const z of [0, 2]) for (const notice of [1, 0]) {
      const a = setup();
      place(a.reaper, -3, z);
      alert(a.reaper, a.m, notice);
      slam(a);
      run(a.m, 1.5);
      expect(a.reaper.damage).toBe(notice ? 0 : 14);
    }
  });

  test('dodge the bite when the scent trail is on them and they notice it', () => {
    for (const notice of [1, 0]) {
      const a = setup();
      place(a.reaper, -1, 0);
      alert(a.reaper, a.m, notice);
      press(a.mystery, 'p2');
      run(a.m, 1.2);
      expect(a.reaper.damage).toBe(notice ? 0 : 10);
    }
  });

  test('can use both of his powers', () => {
    const a = setup();
    place(a.zip, -2, 0);
    a.mystery.ai = new AI(a.mystery, a.m, 'hard');
    run(a.m, 14);
    expect(a.m.heard).toContain('crack');
    expect(a.m.heard).toContain('sniff');
  });
});
