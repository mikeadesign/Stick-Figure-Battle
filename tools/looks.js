// Close ups of the Reaper and Chain Flip for comparing their look before and
// after a change. Run it with shots.py while the dev server is up:
//   mkdir -p shots && python3 tools/shots.py shots/look 960 540 tools/looks.js
// Shots, in order: Reaper idle, with scythe, from behind, running, jumping,
// shield at 0.1, 0.25, 1.5 seconds, 1.5 from behind and the side, and closing.
// Then Chain Flip idle, four moments of Backflip Quake, just landed, and settled,
// and Chain Slam: tapped, thrown far, and its cooldown early, late, and ready.
(() => {
  const G = window.__game, shots = [];
  G.start(0, 'easy');
  const m = G.match, by = {};
  for (const f of m.fighters) f.ai = null; // before anyone starts a power
  G.step(160);
  m.updateScythe = () => {};
  m.fighters.forEach((f, i) => {
    f.pos.set([0, 4, 7, 9][i], 0, -4);
    f.pos.y = m.terrain.heightAt(f.pos.x, f.pos.z);
    by[f.def.id] = f;
  });
  const { reaper: r, chain: c } = by;
  const face = (f, x, z) => { f.pos.set(x, m.terrain.heightAt(x, z), z); f.vel.set(0, 0, 0); f.yaw = f.targetYaw = 0; f.rig.scarf.initialized = false; };
  const step = (n, f, intent = {}) => {
    for (let i = 0; i < n; i++) {
      m.fighters.forEach((o) => { o.intent = {}; });
      const list = []; list[f.index] = intent;
      if (!f.isPlayer) f.ai = { think: () => intent };
      G.step(1, 1 / 60, () => list);
      f.ai = null;
    }
  };
  // angle is measured around the fighter from the front, in radians
  const snap = (f, angle = 0.6, dist = 6.5, up = 1.1) => {
    const cam = G.stage.camera, a = f.yaw + angle;
    cam.position.set(f.pos.x + Math.sin(a) * dist, f.pos.y + 1.2 + up, f.pos.z + Math.cos(a) * dist);
    cam.lookAt(f.pos.x, f.pos.y + 1.15, f.pos.z);
    shots.push(G.shot());
  };

  face(r, 0, 1); step(60, r); snap(r);
  r.def.attach(r); step(40, r); snap(r);
  snap(r, 2.7);
  face(r, -4, 1); step(40, r, { mx: 1 }); snap(r, 1.2);
  face(r, 0, 1); step(20, r); step(1, r, { jump: true }); step(12, r, { mz: 1 }); snap(r, 1.3);
  face(r, 0, 1); step(60, r); step(1, r, { p2: true });
  step(14, r); snap(r);
  step(9, r); snap(r);
  step(75, r); snap(r); snap(r, 2.7); snap(r, 1.57);
  while (r.data.shield && r.data.shield.up) step(1, r);
  step(9, r); snap(r);

  face(r, 7, -4); face(c, 0, 1); step(60, c); snap(c);
  step(1, c, { p1: true });
  for (const n of [10, 14, 12, 8]) { step(n, c); snap(c, 1.2, 9); }
  while (!c.onGround) step(1, c);
  step(4, c); snap(c, 1.2, 8);
  step(40, c); snap(c);

  const slam = (hold) => { c.cooldowns = [0, 0]; face(c, 0, 1); step(40, c); step(hold, c, { p2: true, p2Held: true }); step(1, c, { p2Held: false }); };
  slam(1); step(22, c); snap(c, 1.2, 8);
  step(200, c); slam(30); step(50, c); snap(c, 1.2, 11);
  while (c.cooldowns[1] > 3.9) step(1, c);
  step(15, c); snap(c);
  while (c.cooldowns[1] > 1) step(1, c);
  snap(c);
  while (c.cooldowns[1] > 0) step(1, c);
  step(20, c); snap(c);
  return { shots };
})()
