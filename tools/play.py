# Drive a match with a scripted player and capture full-page screenshots (HUD included).
import sys, asyncio
from playwright.async_api import async_playwright
async def main():
    prefix = sys.argv[1]; ci = int(sys.argv[2]); n = int(sys.argv[3]); every = int(sys.argv[4])
    w = int(sys.argv[5]) if len(sys.argv) > 5 else 1280; h = int(sys.argv[6]) if len(sys.argv) > 6 else 720
    url = sys.argv[7] if len(sys.argv) > 7 else 'http://localhost:5173/?test=1'
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': w, 'height': h})
        logs = []
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        pg.on('console', lambda m: logs.append(m.text) if m.type == 'error' else None)
        await pg.goto(url)
        await pg.wait_for_function('window.__ready === true', timeout=180000)
        await pg.evaluate(f"window.__game.start({ci}, 'normal')")
        # scripted player: chase nearest enemy, attack in range, use powers sometimes
        await pg.evaluate("""window.__bot = (i, m) => {
          const f = m.player; let best = null, bd = 99;
          for (const o of m.fighters) { if (o === f || o.out) continue; const d = Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z); if (d < bd) { bd = d; best = o; } }
          if (!best) return {};
          const dx = best.pos.x - f.pos.x, dz = best.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
          const it = { mx: d > 1.2 ? dx / d : 0, mz: d > 1.2 ? dz / d : 0 };
          if (d < 1.6 && i % 9 === 0) it.attack = true;
          if (i % 150 === 40) it.p1 = true;
          if (i % 210 === 100) { it.p2 = true; }
          it.p2Held = (i % 210) >= 100 && (i % 210) < 125;
          if (i % 97 === 0) it.jump = true;
          return it; }; 0""")
        for k in range(n):
            await pg.evaluate(f"window.__game.step({every}, 1/60, (i, m) => window.__bot(i + {k*every}, m)); window.__game.stage.render();")
            await pg.screenshot(path=f'{prefix}{k}.jpg', quality=85, type='jpeg')
        info = await pg.evaluate("window.__game.match.fighters.map(f => [f.name, f.state, Math.round(f.damage), f.hearts].join(' '))")
        print(info)
        for l in logs[:10]: print(l[:300])
        await b.close()
asyncio.run(main())
