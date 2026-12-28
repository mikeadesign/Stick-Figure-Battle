# Measure Ground Smash with the real game code, no drawing. Needs the dev server.
# Usage: python3 tools/smash_sim.py rolls [count]   odds, glow and sound for every roll
#        python3 tools/smash_sim.py escape [smashes] [url] [seed]
#                                       how often computer fighters get out
#                                       of a strong smash, per difficulty
# The escape run forces every roll strong, so it needs far fewer smashes. It plays normal
# computer matches, but refills hearts, holds back the tide, and always gives the Reaper a
# scythe, so one match gives many smashes.
import sys, json, asyncio
from playwright.async_api import async_playwright

SETUP = """(seed) => {
  // repeatable random numbers
  let a = seed >>> 0;
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const G = window.__game;
  window.__newMatch = (diff, teams) => {
    const slots = [0, 1, 2, 3].map((ci, i) => ({ ci, human: false, num: 1, team: i < 2 ? 0 : 1 }));
    G.startConfig({ slots, teams, difficulty: diff });
    const m = G.match;
    m.phase = 'fight';
    // skip work that only matters on screen
    m.ui = null; m.audio = null; m.particles.update = () => {}; m.particles.emit = () => {}; m.updateCamera = () => {};
    for (const f of m.fighters) f.rig.scarf.update = () => {};
    const add = m.fx.add.bind(m.fx);
    m.fx.add = (e) => { if (e.buildPit) e.buildPit = () => {}; return add(e); };
    return m;
  };
}"""

ROLLS = """(n) => {
  const m = window.__newMatch('normal', false), r = m.fighters.find((f) => f.def.id === 'reaper');
  // the other fighters stay out of it, so nothing interrupts the smash
  for (const f of m.fighters) { f.ai = null; if (f !== r) f.state = 'out'; }
  m.updateScythe = () => {};
  r.def.attach(r);
  const heard = []; m.sfx = (name) => heard.push(name);
  const isRed = () => { let red = false; r.data.scytheMesh.traverse((o) => { const c = o.isMesh && o.material.emissive; if (c && c.r > 0.5 && c.g + c.b < 0.1 && o.material.emissiveIntensity > 0.3) red = true; }); return red; };
  const out = { rolls: 0, strong: 0, strongWithGlow: 0, strongWithSound: 0, weakWithGlow: 0, weakWithSound: 0, warnSeconds: [9, 0] };
  for (let i = 0; i < n; i++) {
    r.data.smash = null; r.data.rooted = false; r.data.scytheT = 99; r.cooldowns[0] = 0; r.action = null; r.state = 'normal';
    m.fx.clear(); heard.length = 0;
    r.def.powers[0].use(r, m);
    let red = 0, t = 0;
    while (!r.data.smash && t < 5) { m.fightT = 0; m.update(1 / 60, null); t += 1 / 60; if (!r.data.smash && isRed()) red += 1 / 60; }
    const sound = heard.indexOf('smashWarn'), crack = heard.indexOf('crack'), strong = r.data.smash.strong;
    out.rolls++;
    // a weak smash is watched to its end, in case the red shows up late
    if (!strong) for (let k = 0; k < 60; k++) { m.update(1 / 60, null); if (isRed()) red += 1 / 60; }
    if (strong) {
      out.strong++;
      if (red > 0) out.strongWithGlow++;
      if (sound >= 0 && sound < crack) out.strongWithSound++;
      out.warnSeconds = [Math.min(out.warnSeconds[0], red), Math.max(out.warnSeconds[1], red)];
    } else { if (red > 0) out.weakWithGlow++; if (heard.includes('smashWarn')) out.weakWithSound++; }
  }
  out.strongPercent = +(100 * out.strong / out.rolls).toFixed(2);
  return out;
}"""

ESCAPE = """([diff, teams, want]) => {
  const m = window.__newMatch(diff, teams), r = m.fighters.find((f) => f.def.id === 'reaper');
  // the roll is the first random number used by the power or by one of its timed events
  const forced = (fn) => (...args) => { const real = Math.random; let used = false; Math.random = () => { if (used) return real(); used = true; return 0; }; try { return fn(...args); } finally { Math.random = real; } };
  const start = r.startAction.bind(r);
  let cur = null; const out = { smashes: 0, canceled: 0, inRing: 0, escaped: 0, teammatesHit: 0, stranded: 0 };
  r.startAction = (name, opts = {}) => {
    if (name !== 'groundSmash') return start(name, opts);
    r.data.smash = null;
    const near = m.fighters.filter((o) => o !== r && !m.allies(r, o) && ['normal', 'hitstun', 'stunned', 'trapped'].includes(o.state) && o.invuln <= 0 && Math.hypot(o.pos.x - r.pos.x, o.pos.z - r.pos.z) < 3.9 * 0.88);
    cur = { near, t: 0 };
    opts.events = opts.events.map(([t, fn]) => [t, forced(fn)]);
    return start(name, opts);
  };
  const p = r.def.powers[0], use = p.use;
  p.use = forced(use.bind(p));
  let frames = 0;
  while (out.smashes < want && frames < 2e6) {
    frames++;
    m.fightT = 0;
    for (const f of m.fighters) f.hearts = 3;
    // the Reaper always has a scythe, so smashes come as fast as the cooldown allows
    if (!r.data.hasScythe && r.state === 'normal' && !r.action) r.def.attach(r);
    m.update(1 / 60, null);
    // Computer fighters can get stuck standing in the shallows. Drop them back in after 3
    // seconds, or the rest of the run goes by with nobody near the Reaper.
    for (const f of m.fighters) {
      const stuck = f.state === 'normal' && f.onGround && !m.terrain.isLand(f.pos.x, f.pos.z, 0.3);
      f.stuckT = stuck ? (f.stuckT || 0) + m.dt : 0;
      if (f.stuckT > 3) { f.stuckT = 0; out.stranded++; m.respawn(f); }
    }
    if (!cur) continue;
    cur.t += m.dt;
    if (r.data.smash) cur.smash = r.data.smash;
    if (!cur.smash && !(r.action && r.action.name === 'groundSmash')) { out.canceled++; cur = null; continue; }
    if (cur.t > 3.9) {
      if (!cur.smash.strong) throw new Error('a roll was not forced strong');
      out.smashes++;
      for (const o of cur.near) { out.inRing++; if (!cur.smash.captured.has(o)) out.escaped++; }
      for (const o of cur.smash.captured) if (m.allies(r, o)) out.teammatesHit++;
      cur = null;
    }
  }
  p.use = use;
  out.escapedPercent = +(100 * out.escaped / out.inRing).toFixed(1);
  return out;
}"""

async def main():
    mode = sys.argv[1]; n = int(sys.argv[2]) if len(sys.argv) > 2 else (2000 if mode == 'rolls' else 250)
    url = sys.argv[3] if len(sys.argv) > 3 else 'http://localhost:5173/?test=1&q=low'
    seed = int(sys.argv[4]) if len(sys.argv) > 4 else 7
    async with async_playwright() as p:
        async def run(js, arg):
            # one browser each, so the runs don't slow each other down
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
            pg = await b.new_page(viewport={'width': 400, 'height': 300})
            pg.on('pageerror', lambda e: print('PAGEERROR:', e))
            await pg.goto(url)
            await pg.wait_for_function('window.__ready === true', timeout=180000)
            await pg.evaluate(f'({SETUP})({seed})')
            res = await pg.evaluate(js, arg)
            await b.close()
            return res
        if mode == 'rolls':
            print(json.dumps(await run(ROLLS, n), indent=1))
            return
        for t in (False, True):
            levels = ('easy', 'normal', 'hard')
            for d, r in zip(levels, await asyncio.gather(*[run(ESCAPE, [d, t, n]) for d in levels])):
                print('teams' if t else 'free for all', d, json.dumps(r), flush=True)
asyncio.run(main())
