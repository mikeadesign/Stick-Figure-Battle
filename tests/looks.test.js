import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { StickRig } from '../src/game/rig.js';
import { CHARACTERS } from '../src/game/characters.js';
import * as Poses from '../src/game/poses.js';
import { arena, press, run } from './helpers.js';

const at = (v) => v.toArray().map((n) => +n.toFixed(6));

describe('a look never changes a hitbox', () => {
  const poses = { standing: Poses.stance(0.4), running: Poses.run(1, 1), kicking: Poses.sampleKeys(Poses.ACTIONS.kick, 0.2, Poses.stance(0)) };
  const limbs = (def, pose) => {
    const rig = new StickRig(def);
    if (def.accessory) def.accessory(rig);
    rig.tuck = 1; // Chain Flip curled all the way up
    rig.applyPose({ ...pose });
    rig.plantFeet();
    return ['l', 'r'].flatMap((side) => ['hand', 'foot'].map((limb) => at(rig.hitPoint(limb, side))));
  };
  for (const def of CHARACTERS) for (const name in poses) {
    test(`${def.name}, ${name}`, () => {
      expect(limbs(def, poses[name])).toEqual(limbs({ color: def.color, scale: def.scale, armReach: def.armReach, legReach: def.legReach }, poses[name]));
    });
  }
});

test("Bomby's arms and legs are drawn as long as his hits reach", () => {
  const def = CHARACTERS.find((c) => c.id === 'bomby'), rig = new StickRig(def);
  def.accessory(rig);
  rig.applyPose(Poses.stance(0.4, 'bomby'));
  rig.plantFeet();
  for (const side of ['l', 'r']) for (const [limb, part] of [['hand', rig.arms[side].hand], ['foot', rig.legs[side].foot]]) {
    expect(at(rig.hitPoint(limb, side))).toEqual(at(part.getWorldPosition(new THREE.Vector3())));
  }
  expect(rig.hitPoint('hand', 'l').distanceTo(rig.arms.l.sh.getWorldPosition(new THREE.Vector3()))).toBeGreaterThan(0.6);
});

test('the Swing Shield wall is his cape, moved in front of him and back again', () => {
  const { m, reaper } = arena();
  reaper.def.attach(reaper);
  const { cape } = reaper.rig;
  // the farthest each tentacle gets in front of him
  const reach = () => {
    const ahead = reaper.forward(), p = new THREE.Vector3(), n = cape.drawn.length / 9 / 3;
    return Array.from({ length: 9 }, (_, i) => {
      let most = -Infinity;
      for (let j = 0; j < n; j++) most = Math.max(most, p.fromArray(cape.drawn, (i * n + j) * 3).sub(reaper.pos).dot(ahead));
      return most;
    });
  };
  run(m, 1);
  expect(Math.max(...reach())).toBeLessThan(0.5);
  press(reaper, 'p2');
  run(m, 1);
  expect(Math.min(...reach())).toBeGreaterThan(0.8);
  run(m, 4);
  expect(cape.shield).toBe(0);
  expect(Math.max(...reach())).toBeLessThan(0.5);
  expect(cape.drawn.every(Number.isFinite)).toBe(true);
});

test('Chain Flip curls up with his chain streaming above him during Backflip Quake, then settles', () => {
  const { m, chain } = arena();
  const { rig } = chain, top = () => Math.max(...rig.chain.pts.filter((_, i) => i % 3 === 1)) - chain.pos.y;
  run(m, 0.5);
  expect(top()).toBeLessThan(1.6);
  press(chain, 'p1');
  run(m, 0.5);
  expect(rig.tuck).toBe(1);
  expect(top()).toBeGreaterThan(3);
  run(m, 2, () => chain.onGround);
  run(m, 0.6);
  expect(rig.tuck).toBe(0);
  expect(top()).toBeLessThan(1.6);
});

describe("Chain Flip's chain is only fully wrapped when Chain Slam is ready", () => {
  for (const [name, holdFor] of [['tapped', 0], ['held', 0.6]]) {
    test(name, () => {
      const { m, chain } = arena();
      const { rig } = chain;
      run(m, 0.5);
      expect(rig.chain.wound).toBe(1);
      chain.intent = { p2: true, p2Held: true };
      m.update(1 / 60, null);
      chain.intent = { p2Held: true };
      run(m, holdFor);
      chain.intent = { p2Held: false };
      m.update(1 / 60, null);
      chain.intent = {};
      let straight = false, last = 0;
      while (chain.cooldowns[1] > 0) {
        m.update(1 / 60, null);
        // the chain is out for as long as the pull lasts, and back after it
        if (chain.data.vortex) { straight = true; expect(rig.chain.away).toBe(true); }
        if (chain.cooldowns[1] > 0 && chain.cooldowns[1] < 6.5) {
          expect(rig.chain.wound).toBeLessThan(0.8);
          expect(rig.chain.wound).toBeGreaterThanOrEqual(last);
          last = rig.chain.wound;
        }
      }
      expect(straight).toBe(true);
      expect(rig.chain.away).toBe(false);
      run(m, 0.3);
      expect(rig.chain.wound).toBe(1);
    });
  }
});

test('the chain comes back when Chain Flip is hit before Chain Slam lands', () => {
  const { m, chain, zip } = arena();
  chain.intent = { p2: true, p2Held: true };
  m.update(1 / 60, null);
  chain.intent = { p2Held: false };
  run(m, 0.1);
  expect(chain.data.chainLine).toBeTruthy();
  m.hit(zip, chain, { dmg: 3, kb: 3 });
  run(m, 0.7);
  expect(chain.data.vortex).toBeFalsy();
  expect(chain.data.chainLine).toBeNull();
});
