"""Makes Gebeta-mobile.html: the whole app in one small file for phones (works offline).

    npm run build:mobile        (runs `vite build --mode file`, then this)

Compared with Gebeta.com.html (about 8.5 MB):
* photos are re-encoded for phone screens (WebP, at most 480 px wide) instead of full-size JPEGs;
* no embedded web fonts and no Google Fonts link: phones use their own fonts (iPhones and Android
  phones both have fonts for Amharic), so nothing is downloaded and nothing waits on the network.

The photos are taken from Gebeta.com.html, which keeps the full-size originals.
Needs Python with Pillow (pip install pillow).
"""

import base64
import io
import json
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / 'dist-file' / 'index.html'
SOURCE = ROOT / 'Gebeta.com.html'
OUT = ROOT / 'Gebeta-mobile.html'
# The same file alone in a folder, ready to be served to a phone (nothing else in the folder is shared)
SERVE = ROOT / 'mobile' / 'index.html'
MAX_W, QUALITY = 480, 58


def shrink(data_url):
    raw = base64.b64decode(data_url.split(',', 1)[1])
    img = Image.open(io.BytesIO(raw))
    img = img.convert('RGB')
    if img.width > MAX_W:
        img = img.resize((MAX_W, round(img.height * MAX_W / img.width)), Image.LANCZOS)
    out = io.BytesIO()
    img.save(out, 'WEBP', quality=QUALITY, method=6)
    return 'data:image/webp;base64,' + base64.b64encode(out.getvalue()).decode()


def main():
    app = APP.read_text(encoding='utf-8')
    src = SOURCE.read_text(encoding='utf-8')
    start = src.index('<script>window.__GEBETA_PHOTOS')
    body = src[start + len('<script>window.__GEBETA_PHOTOS='):src.index('</script>', start)].strip().rstrip(';')
    photos = json.loads(body)
    small = {k: shrink(v) for k, v in photos.items()}

    # Fonts: drop the Google Fonts link and its preconnects (phones use their own fonts)
    app = re.sub(r'\s*<link rel="preconnect"[^>]*>', '', app)
    app = re.sub(r'\s*<link[^>]*fonts\.googleapis\.com[^>]*>', '', app, flags=re.S)
    script = '<script>window.__GEBETA_PHOTOS=' + json.dumps(small, separators=(',', ':')) + '</script>'
    app = app.replace('<head>', '<head>' + script, 1)
    OUT.write_text(app, encoding='utf-8')
    SERVE.parent.mkdir(exist_ok=True)
    SERVE.write_text(app, encoding='utf-8')

    before = sum(len(v) for v in photos.values())
    after = sum(len(v) for v in small.values())
    print(f'Gebeta-mobile.html written: {OUT.stat().st_size / 1e6:.2f} MB '
          f'({len(small)} photos {before / 1e6:.1f} MB -> {after / 1e6:.2f} MB, no embedded fonts)')


if __name__ == '__main__':
    sys.exit(main())
