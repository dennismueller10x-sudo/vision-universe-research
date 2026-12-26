"""Aktualisiert das Report-PDF „KI-Beben 2027": Zahlen, Stand, Tipps, Werbeseiten, App-Bilder.

Aufruf: python3 aktualisieren.py <basis.pdf> <alte-kacheln/> <neue-kacheln/> <ziel.pdf>
Basis ist die Ausgabe vom 19.12.2026 (git show 50dd04b58:landing/report/ki-trends-2027/vision-universe-ki-2027.pdf).
Braucht pymupdf und Playwright (pdf.mjs). Vorgehen: alte Textzeilen aus dem PDF entfernen, neue an derselben
Grundlinie setzen (korrektur.html), App-Uebersicht ersetzen (Seite 14), Werbeseiten 11 und 18 einfuegen (werbung.html).
"""
import sys, json, math, subprocess, tempfile, pathlib
import pymupdf as mu

basis, alt_k, neu_k, ziel = map(pathlib.Path, sys.argv[1:5])
hier = pathlib.Path(__file__).resolve().parent
tmp = pathlib.Path(tempfile.mkdtemp())
STAND, KURSTAG = "26.12.2026", "24.12."
doc = mu.open(basis)
assert len(doc) == 18, "Basis ist nicht die Ausgabe mit 18 Seiten"

# App-Bilder: im PDF liegen die JPEG-Dateien unveraendert; gleiche Bytes -> neue Datei (gleiche Masse)
alt = {f.read_bytes(): f.name for f in alt_k.glob("*.jpg") if (neu_k / f.name).exists()}
getauscht = set()
for x in range(1, doc.xref_length()):
    if doc.xref_is_stream(x) and doc.xref_get_key(x, "Subtype")[1] == "/Image":
        name = alt.get(doc.xref_stream_raw(x))
        if name:
            doc.update_stream(x, (neu_k / name).read_bytes(), compress=False)
            doc.xref_set_key(x, "Filter", "/DCTDecode")
            getauscht.add(name)
print("App-Bilder getauscht:", sorted(getauscht))

ebenen, loeschen = [], []
def zeilen(p):
    return [l for b in doc[p].get_text("dict", flags=mu.TEXTFLAGS_DICT)["blocks"] for l in b.get("lines", [])]
class Seite:
    def __init__(self, nr):
        self.p, self.z, self.roh, self.weg = nr - 1, [], [], []
        self.zeilen = zeilen(self.p)
    def finde(self, anfang):
        t = [l for l in self.zeilen if "".join(s["text"] for s in l["spans"]).replace("\u00ad", "").startswith(anfang)]
        assert len(t) == 1, (self.p + 1, anfang, len(t))
        return t[0]
    def weg_(self, anfang):
        l = self.finde(anfang); self.weg.append(l["bbox"]); return l
    def neu(self, anfang, laeufe, w=None, anker="l", messen=True, farbe=None):
        l = self.weg_(anfang); s = l["spans"]; text = "".join(x["text"] for x in s)
        cx, cy = l["dir"]; grad = math.degrees(math.atan2(cy, cx))
        ox, oy = s[0]["origin"]
        if abs(grad) > .1:
            e = s[-1]; # Breite entlang der Schreibrichtung aus der Huelle
            b = l["bbox"]; h = s[0]["size"] * 1.17; breite = ((b[2] - b[0]) - h * abs(cy)) / abs(cx)
        else: breite = l["bbox"][2] - ox
        laeufe = [(w, laeufe)] if isinstance(laeufe, str) else laeufe
        self.z.append(dict(x=ox, y=oy, size=s[0]["size"], farbe=farbe or "#%06x" % s[0]["color"], w=laeufe[0][0], neu=laeufe,
                           alt=text if messen and len(laeufe) == 1 else None, breite=breite, grad=grad, anker=anker))
    def frei(self, x, y, size, laeufe, farbe="#ffffff", **k):
        self.z.append(dict(x=x, y=y, size=size, farbe=farbe, w=laeufe[0][0], neu=laeufe, breite=0, **k))
S = {n: Seite(n) for n in range(1, 19) if n != 13}

for n, s in S.items():
    if n in (1, 8, 18): continue
    s.neu("visionuniverse.de · Stand", f"visionuniverse.de · Stand {STAND} · Keine Anlageberatung", 600)

s = S[1]
s.neu("DEZEMBER 2026", "DEZEMBER 2026 · 20 SEITEN", 800, "r")
s.neu("SEITE 14", "SEITE 15", 800)
s.neu("+87 %", "+89 %", 900, "m")
s.neu("Stand 19.12.", f"Stand {STAND}", 600, "r")

s = S[2]
s.neu("Anthropic hebt ab", [(800, "Anthropic hebt ab:"), (400, " 157,05 $, +89,2 % seit Börsengang,")])
s.neu("über 2 Bio.", "rund 2,1 Bio. $ wert.", 400)
for alt_, neu_ in (("11", "12"), ("12", "13"), ("14", "15"), ("15", "16"), ("16", "17"), ("17", "19")):   # Inhalt
    q = [l for l in s.zeilen if "".join(x["text"] for x in l["spans"]) == alt_][0]
    s.weg.append(q["bbox"]); o = q["spans"][0]
    s.z.append(dict(x=q["bbox"][0], y=o["origin"][1], size=o["size"], farbe="#c8f531", w=800, neu=[(800, neu_)], breite=q["bbox"][2] - q["bbox"][0], anker="r", grad=0))

s = S[5]
s.weg_("Nutz KI selbst")
s.roh.append('<rect x="33.8" y="705.6" width="527.7" height="69" rx="7" fill="#0b0b0b"/>'
             '<text x="48.2" y="726.6" font-size="9" font-weight="900" letter-spacing=".9" fill="#c8f531">→ TIPP FÜR DICH</text>')
s.weg_("→ TIPP")
s.frei(48.2, 744.6, 10, [(700, "Nutz KI selbst für deine Recherche, zum Beispiel die Vision Universe KI in unserer App: einfach in")])
s.frei(48.2, 759.4, 10, [(700, "deinen Worten fragen, jede Zahl kommt mit Quelle. So kannst du sie gleich nachprüfen.")])

s = S[7]
for a, b, w in [("KURS 18.12.", "KURS " + KURSTAG, 700), ("+86,8 %", "+89,2 %", 900), ("+27,5 %", "+14,2 %", 900), ("−0,6 %", "−3,0 %", 900),
                ("2,07 Bio.", "2,10 Bio. $", 900), ("≈ 59", "≈ 60", 900), ("ab 21.12.", "seit 21.12.", 900)]:
    s.neu(a, b, w)
k = sorted([l for l in s.zeilen if "".join(x["text"] for x in l["spans"]) == "155,07 $"], key=lambda l: l["bbox"][1])
s.weg += [l["bbox"] for l in k]
s.z.append(dict(x=k[0]["spans"][0]["origin"][0], y=k[0]["spans"][0]["origin"][1], size=14, farbe="#ffffff", w=900, neu=[(900, "157,05 $")], alt="155,07 $", breite=k[0]["bbox"][2] - k[0]["bbox"][0], grad=0))
s.neu("+87 %", "+89 %", 900, "m")
s.neu("Was zuletzt passierte", [(800, "Was zuletzt passierte:", "#c8f531"), (400, " Erst −11 % in zwei Tagen,")], farbe="#ffffff")
s.neu("Rekordhoch, erstmals", "dann am 24.12. mit 157,05 $ der höchste Schlusskurs", 400, messen=False)
s.neu("Nasdaq-100.", "seit dem Börsengang. Seit 21.12. im Nasdaq-100.", 400, messen=False)
s.neu("Rund das 59-Fache", "Rund das 60-Fache des Umsatzes: viel Zukunft", 400)
fu = s.finde("Nasdaq-Schlusskurse"); ft = "".join(x["text"] for x in fu["spans"])
s.neu("Nasdaq-Schlusskurse", ft.replace("18.12.2026", "24.12.2026"), 400)
for t in ("80 $", "100 $", "120 $", "140 $", "160 $", "Ausgabe 83 $", "19.11.", "4.12.", "18.12."): s.weg_(t)
# Kursgrafik: gleiche Flaeche und Skala wie im Druck
kurse = json.loads((hier / "kurse.json").read_text())
X0, X1 = 80.1, 479.5; Y = lambda v: 442.6 - (v - 80) * (442.6 - 362.0) / 80
pt = [(X0 + i * (X1 - X0) / (len(kurse) - 1), Y(c)) for i, (_, c) in enumerate(kurse)]
linie = " ".join(f"{x:.1f},{y:.1f}" for x, y in pt)
g = '<rect x="36" y="346" width="522" height="129" fill="#111"/>'
for v in (80, 100, 120, 140, 160):
    g += f'<path d="M{X0} {Y(v):.1f}H{X1}" stroke="#2a2a2a" stroke-width=".7"/><text x="74.4" y="{Y(v)+2.8:.1f}" text-anchor="end" font-size="7.7" font-weight="600" fill="#bdbdbd">{v} $</text>'
g += f'<path d="M{X0} {Y(83):.1f}H{X1}" stroke="#bdbdbd" stroke-width="1" stroke-dasharray="3.4 2.6"/><text x="485" y="{Y(83)+2.8:.1f}" font-size="7.7" font-weight="700" fill="#bdbdbd">Ausgabe 83 $</text>'
g += f'<polygon points="{X0},452.4 {linie} {X1},452.4" fill="#c8f531" fill-opacity=".2"/><polyline points="{linie}" fill="none" stroke="#c8f531" stroke-width="2" stroke-linejoin="round"/>'
ex, ey = pt[-1]
g += f'<circle cx="{ex}" cy="{ey:.1f}" r="4.3" fill="#c8f531" stroke="#000" stroke-width="1.4"/><text x="486.5" y="{ey+3.4:.1f}" font-size="9.8" font-weight="900" letter-spacing="-.2" fill="#fff">157,05 $</text>'
m = [d for d, _ in kurse].index("4.12.")
for x, t in ((pt[0][0], kurse[0][0]), (pt[m][0], "4.12."), (ex, kurse[-1][0])):
    g += f'<text x="{x:.1f}" y="464.6" text-anchor="middle" font-size="7.7" font-weight="600" fill="#bdbdbd">{t}</text>'
g += ('<rect x="33.8" y="722" width="527.2" height="66" rx="7" fill="#1b1b1c"/><rect x="33.8" y="722" width="4" height="66" rx="2" fill="#c8f531"/>'
      '<text x="50" y="741" font-size="8" font-weight="900" letter-spacing=".8" fill="#c8f531">TERMIN · 5. JANUAR 2027</text>')
s.roh.append(g)
s.frei(50, 758, 10, [(800, "Eine Haltefrist endet."), (400, " Laut Medienberichten dürfen bisherige Aktionäre dann weitere Aktien verkaufen.")])
s.frei(50, 773, 10, [(400, "Mehr Angebot kann den Kurs bewegen. In welche Richtung, weiß vorher niemand.")])

s = S[16]
s.neu("Auch Stars haben", [(800, "Auch Stars haben einen Preis."), (400, " Anthropic kostet rund das 60-Fache des Umsatzes.")])
s.neu("KI selbst nutzen.", [(800, "KI selbst nutzen."), (400, " Fang bei deiner Recherche an: Die Vision Universe KI in")])
s.neu("Wissen.", "unserer App versteht Fragen wie „Welche Firmen wachsen stark und haben", 400, messen=False)
w = s.finde("Wissen.")["spans"][0]["origin"]
s.frei(w[0], w[1] + 15.8, 11.5, [(400, "wenig Schulden?“ und zeigt zu jeder Zahl die Quelle.")])

s = S[17]
s.neu("3. Nasdaq / Yahoo", [(400, "3. "), (800, "Nasdaq / Yahoo Finance:"), (400, " Schlusskurse Anthropic (ANT), 19.11.–24.12.2026 · finance.yahoo.com")])
s.neu("Anthropic-Zahlen:", "Anthropic-Zahlen: Momentaufnahme, Schlusskurs 24.12.2026. Fotos: mit KI erzeugte Symbolbilder.", 400)
def nummer(nr, alt_, neu_):
    l = [l for l in S[nr].zeilen if "".join(x["text"] for x in l["spans"]) == alt_ and l["bbox"][1] > 800][0]; o = l["spans"][0]
    S[nr].weg.append(l["bbox"])
    S[nr].z.append(dict(x=l["bbox"][0], y=o["origin"][1], size=o["size"], farbe="#%06x" % o["color"], w=900, neu=[(900, neu_)], breite=l["bbox"][2] - l["bbox"][0], anker="m", grad=0))
for a, b in ((11, 12), (12, 13), (14, 15), (15, 16), (16, 17), (17, 19), (18, 20)): nummer(a, str(a), str(b))

reihe = sorted(S)
(tmp / "k.json").write_text(json.dumps([dict(zeilen=S[n].z, roh=S[n].roh) for n in reihe]))
lauf = [subprocess.Popen(["node", hier / "pdf.mjs", hier / a, tmp / b, *c]) for a, b, c in
        (("korrektur.html", "k.pdf", [tmp / "k.json"]), ("werbung.html", "w.pdf", []))]
assert all(p.wait() == 0 for p in lauf)
kp, wp = mu.open(tmp / "k.pdf"), mu.open(tmp / "w.pdf")
assert len(kp) == len(reihe) and len(wp) == 3, (len(kp), len(wp))
for i, n in enumerate(reihe):
    p = doc[n - 1]
    for b in S[n].weg:
        r = mu.Rect(b); d = r.height * .28   # nur die Zeile selbst treffen, nicht die Nachbarzeile
        p.add_redact_annot(mu.Rect(r.x0 + .3, r.y0 + d, r.x1 - .3, r.y1 - d), fill=False, cross_out=False)
    p.apply_redactions(images=mu.PDF_REDACT_IMAGE_NONE, graphics=mu.PDF_REDACT_LINE_ART_NONE)
    p.show_pdf_page(p.rect, kp, i, keep_proportion=False)
def voll(seite, quelle):
    seite.show_pdf_page(seite.rect, wp, quelle, keep_proportion=False)
gr = doc[0].rect
doc.delete_page(12); voll(doc.new_page(12, gr.width, gr.height), 0)
voll(doc.new_page(16, gr.width, gr.height), 1)
voll(doc.new_page(10, gr.width, gr.height), 2)
assert len(doc) == 20
link = "https://www.visionuniverse.de/app/"
for n, r in ((11, (34, 740, 561, 810)), (11, (34, 424, 280, 520)), (14, (34, 750, 561, 810)), (18, (34, 740, 260, 805)), (18, (450, 680, 561, 800))):
    doc[n - 1].insert_link({"kind": mu.LINK_URI, "from": mu.Rect(r), "uri": link})
doc.set_metadata({**doc.metadata, "title": "KI-Beben 2027 – Vision Universe Report", "author": "Vision Universe", "modDate": mu.get_pdf_now()})
doc.save(ziel, garbage=4, deflate=True, use_objstms=1)
text = "".join(p.get_text() for p in mu.open(ziel))
rest = [t for t in ("19.12.2026", "155,07", "+87 %", "86,8", "59-Fache", "≈ 59", "18 SEITEN", "19 SEITEN", "18.12.2026") if t in text]
print("Seiten:", len(mu.open(ziel)), "· veraltete Reste:", rest or "keine"); sys.exit(1 if rest else 0)
