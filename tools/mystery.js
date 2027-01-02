// Close ups of the mystery fighter's look and both of his powers. Run it with
// shots.py while the dev server is up. This size is a phone held sideways:
//   mkdir -p shots && python3 tools/shots.py shots/mystery 740 360 tools/mystery.js 'http://localhost:5173/?test=1&q=low&touch'
// Shots, in order: standing from the front and the side, running, jumping,
// from behind, and next to the Reaper, Head Slam going
// up, coming over, landing, dragging, and after, a jump over it, then Sniff Bite
// smelling, aim locked, striking, and biting, and the bite stopped by Swing Shield.
(() => {
  const G = window.__game, shots = [], id = (name) => G.CHARACTERS.findIndex((c) => c.id === name);
  G.startConfig({ slots: ['mystery', 'reaper', 'zip', 'blaze'].map((name, i) => ({ ci: id(name), human: i === 0, device: 'all', num: 1, team: i < 2 ? 0 : 1 })), teams: false, difficulty: 'easy' });
  const m = G.match, [f, r, z, b] = m.fighters;
  for (const o of m.fighters) o.ai = null; // before anyone starts a power
  G.step(160);
  m.updateScythe = () => {};
  m.colliders = [];
  const face = (o, x, zz, yaw = 0) => { o.pos.set(x, m.terrain.heightAt(x, zz), zz); o.vel.set(0, 0, 0); o.yaw = o.targetYaw = yaw; o.onGround = true; o.damage = 0; o.rig.scarf.initialized = false; };
  const RIGHT = Math.PI / 2;
  const reset = () => { G.step(90); f.cooldowns = [0, 0]; face(f, -3, 1, RIGHT); face(r, 8, -6); face(z, 9, -6); face(b, 10, -6); G.step(20); };
  const step = (n, intent = {}) => { for (let i = 0; i < n; i++) G.step(1, 1 / 60, () => (i ? {} : intent)); };
  const snap = (x = 0, dist = 11, angle = 0.25, up = 3) => {
    const cam = G.stage.camera;
    cam.position.set(x + Math.sin(angle) * dist, f.pos.y + 1.2 + up, 1 + Math.cos(angle) * dist);
    cam.lookAt(x, f.pos.y + 1.3, 1);
    shots.push(G.shot());
  };

  reset(); f.yaw = f.targetYaw = 0.3; step(50); snap(-3, 6.5, 0, 0.8);
  f.yaw = f.targetYaw = RIGHT; step(40); snap(-3, 6.5, 0.2, 0.8);
  G.step(20, 1 / 60, () => ({ mx: 1 })); snap(f.pos.x, 6.5, 0.2, 0.8);
  reset(); step(20, { mx: 1 }); G.step(16, 1 / 60, (i) => ({ mx: 1, jump: i === 0 })); snap(f.pos.x, 6.5, 0.2, 0.8);
  reset(); f.yaw = f.targetYaw = 2.6; step(40); snap(-3, 6.5, 0, 0.8);
  reset(); f.yaw = f.targetYaw = 0.3; face(r, -1, 1, 0.3); step(50); snap(-2, 7.5, 0, 0.8);

  reset(); face(z, 0.4, 2.6); face(r, 1.2, 0.9);
  step(1, { p1: true }); f.yaw = f.targetYaw = RIGHT;
  const crack = m.cracks[0];
  for (const wait of [0.24, 0.1]) { while (crack.wait > wait) step(1); snap(); }
  while (!crack.open) step(1);
  step(4); snap(); step(7); snap(); step(24); snap();

  reset(); face(z, 1, 1);
  step(1, { p1: true });
  while (m.cracks[0].wait > 0.2) step(1);
  z.ai = { think: () => ({ jump: true }) }; step(1); z.ai = null; z.intent = {};
  step(14); snap();

  reset(); face(z, 2.5, 2);
  step(1, { p2: true }); step(18); snap();
  step(10); snap();
  const bite = m.bites[0];
  while (bite.reach < 3) step(1);
  snap(); while (m.bites.length) step(1);
  step(5); snap();

  reset(); face(r, 2.5, 1, -RIGHT); r.def.attach(r); step(5);
  r.def.powers[1].use(r, m); step(40);
  step(1, { p2: true });
  while (m.bites.length) step(1);
  step(2); snap();
  return { shots, info: { reaper: r.damage, blocked: f.state } };
})()
