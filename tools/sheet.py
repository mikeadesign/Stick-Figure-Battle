import sys, glob
from PIL import Image
prefix, out = sys.argv[1], sys.argv[2]
files = sorted(glob.glob(prefix + '[0-9]*.jpg'), key=lambda f: int(f[len(prefix):].split('.')[0]))
W, H = 640, 360
cols = 2
for sheet in range(0, len(files), 8):
    chunk = files[sheet:sheet+8]
    rows = (len(chunk) + 1) // 2
    s = Image.new('RGB', (W*cols, H*rows), 'white')
    for k, f in enumerate(chunk):
        s.paste(Image.open(f).resize((W, H)), ((k % 2) * W, (k // 2) * H))
    s.save(f'{out}{sheet//8}.jpg', quality=85)
    print(f'{out}{sheet//8}.jpg', len(chunk))
