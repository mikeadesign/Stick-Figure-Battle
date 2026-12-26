# Run a JS snippet that returns a list of data URLs; save them as numbered files.
import sys, asyncio, base64
from playwright.async_api import async_playwright
async def main():
    prefix = sys.argv[1]; w = int(sys.argv[2]); h = int(sys.argv[3]); script = open(sys.argv[4]).read()
    url = sys.argv[5] if len(sys.argv) > 5 else 'http://localhost:5173/?test=1'
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': w, 'height': h})
        logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.goto(url)
        try:
            await pg.wait_for_function('window.__ready === true', timeout=180000)
            res = await pg.evaluate(script)
        except Exception as e:
            print('EXC', e); res = None
        if res:
            for i, d in enumerate(res['shots']):
                ext = 'jpg' if d.startswith('data:image/jpeg') else 'png'
                open(f'{prefix}{i}.{ext}', 'wb').write(base64.b64decode(d.split(',')[1]))
            if res.get('info') is not None: print('info:', res['info'])
        if res is None or '--ui' in sys.argv:
            await pg.screenshot(path=f'{prefix}ui.png')
        seen=set()
        for l in logs:
            if l in seen: continue
            seen.add(l); print(l[:300])
        await b.close()
asyncio.run(main())
