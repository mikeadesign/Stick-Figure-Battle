# Usage: python3 tools/shot.py out.png [w h] -- js expression to run before capture
import sys, asyncio, json
from playwright.async_api import async_playwright
async def main():
    out = sys.argv[1]; w = int(sys.argv[2]); h = int(sys.argv[3]); script = sys.argv[4]
    url = sys.argv[5] if len(sys.argv) > 5 else 'http://localhost:5173/?test=1'
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': w, 'height': h})
        logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text))
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.goto(url)
        await pg.wait_for_function('window.__ready === true', timeout=180000)
        outs = out.split(',')
        res = await pg.evaluate(script)
        if isinstance(res, list) and res and isinstance(res[0], str) and res[0].startswith('data:'):
            import base64
            for i, d in enumerate(res):
                open(outs[i], 'wb').write(base64.b64decode(d.split(',')[1]))
        else:
            await pg.screenshot(path=outs[0])
            if res is not None: print('result:', json.dumps(res)[:2000])
        for l in logs[-30:]: print(l)
        await b.close()
asyncio.run(main())
