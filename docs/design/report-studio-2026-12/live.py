"""Baut die Live-Seite des Prototyps in einen Ordner (zum Veröffentlichen als eine Seite mit eigenen Dateien).

    python3 docs/design/report-studio-2026-12/live.py --out=<ordner>

Unterschiede zur Fassung im Repo: Die Firmenlogos liegen als ein Bild bei (logos.webp), Themenbilder im Ordner themen/,
die Navigation kommt ohne Adresszeile aus und „PDF sichern“ zeigt einen Hinweis (Drucken ist dort gesperrt).
"""
import json
import math
import re
import shutil
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
out = next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--out=')), None)
if not out:
    sys.exit('--out=<ordner> fehlt')
OUT = Path(out)
(OUT / 'themen').mkdir(parents=True, exist_ok=True)
(OUT / 'fonts').mkdir(exist_ok=True)

for f in ['pdf.css', 'reports.css', 'data.js', 'studio.js', 'reports.js']:
    shutil.copy(HERE / f, OUT / f)
shutil.copy(HERE / 'fonts/inter-latin.woff2', OUT / 'fonts/inter-latin.woff2')
for m in re.finditer(r"'(\d\d-[a-z-]+)'\]", (HERE / 'reports.js').read_text(encoding='utf8')):
    shutil.copy(ROOT / 'assets/themen' / (m.group(1) + '.webp'), OUT / 'themen' / (m.group(1) + '.webp'))

# Logos der Aktien im Datenschnappschuss als ein Bild (Kacheln 64 px, weißer Grund)
data = json.loads((HERE / 'data.js').read_text(encoding='utf8').split('=', 1)[1].rstrip().rstrip(';'))
have = [t for t in data['cols']['s'] if (ROOT / 'discover/logos/files' / (t + '.png')).exists()]
COLS, T = 50, 64
rows = math.ceil(len(have) / COLS)
sheet = Image.new('RGB', (COLS * T, rows * T), 'white')
for k, t in enumerate(have):
    im = Image.open(ROOT / 'discover/logos/files' / (t + '.png')).convert('RGBA')
    im.thumbnail((T, T), Image.LANCZOS)
    tile = Image.new('RGBA', (T, T), 'white')
    tile.alpha_composite(im, ((T - im.width) // 2, (T - im.height) // 2))
    sheet.paste(tile.convert('RGB'), ((k % COLS) * T, (k // COLS) * T))
sheet.save(OUT / 'logos.webp', quality=82, method=6)

live_js = (
    'window.VUR_LIVE=true;window.VUR_EMBED=true;window.VUR_THEMEN="themen/";window.VUR_AKTIE="https://research.visionuniverse.de/aktie/#/";'
    '(function(){var L=' + json.dumps({t: k for k, t in enumerate(have)}, separators=(',', ':')) + ',C=' + str(COLS) + ',R=' + str(rows) + ';'
    'window.VUR_LOGO=function(t){var k=L[t];if(k==null)return"";return\'<i class="spl" style="--x:\'+((k%C)/(C-1)*100).toFixed(3)+\'%;--y:\'+(Math.floor(k/C)/(R-1)*100).toFixed(3)+\'%"></i>\';};})();\n'
)
(OUT / 'live.js').write_text(live_js, encoding='utf8')
css = ('.spl{position:absolute;inset:0;background:#fff}.plg{position:relative}'
       '.spl::after{content:"";position:absolute;inset:13%;background:url(logos.webp) var(--x) var(--y)/' + str(COLS * 100) + '% ' + str(rows * 100) + '% no-repeat}')
html = (HERE / 'index.html').read_text(encoding='utf8')
html = html.replace('<!doctype html>', '<!DOCTYPE html>').replace('<title>Reports · Konzept 3 · Vision Universe</title>', '<title>Reports – Live-Prototyp</title>')
html = html.replace('</head>', '<style>' + css + '</style>\n</head>').replace('<script>window.VUR_EMBED = true;</script>', '<script src="live.js"></script>')
assert 'live.js' in html and '.spl' in html
(OUT / 'index.html').write_text(html, encoding='utf8')
print(len(have), 'Logos,', rows, 'Zeilen,', round((OUT / 'logos.webp').stat().st_size / 1024), 'KiB ->', OUT)
