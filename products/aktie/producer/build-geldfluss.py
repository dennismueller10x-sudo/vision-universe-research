#!/usr/bin/env python3
"""Geldfluss je Aktie (Datenart geldfluss, core/registry/domains.json): woher das Geld kommt, wohin es geht.

Quelle: die XBRL-Daten der Jahres- und Quartalsberichte bei der SEC (10-K, 20-F, 40-F, 10-Q), ohne Schlüssel.
Je Aktie werden der letzte Jahresbericht (K0), der Jahresbericht von vor zwei Jahren (K2, für ältere
Geschäftsjahre) und ein neuerer Quartalsbericht (Q, für die letzten zwölf Monate) gelesen.

Verfahren (Methode METHOD):
  1. Die Rechenstruktur des Berichts (calculation linkbase) wird vom Nettogewinn aus bis zu den Blättern
     aufgeklappt; jeder Knoten wird geprüft (Summe der Kinder = Wert). Fehlt genau ein Kind, ist es der Rest.
  2. Positive Beiträge zum Gewinn sind Quellen (Woher), negative sind Verwendungen (Wohin); der Gewinn
     steht bei Wohin, ein Verlust bei Woher. Beide Säulen sind gleich hoch.
  3. Der Umsatz wird, wo der Bericht es hergibt, nach Bereichen aufgeteilt (ProductOrService- oder
     Segment-Achse); die Teile müssen den Umsatz genau ergeben, Sammelposten werden erkannt.
  4. Die Kategorien stehen mit dem letzten Geschäftsjahr fest. Ein Zeitraum, der nicht in dieselben
     Kategorien aufgeht, fällt weg, damit sich beim Blättern nichts verschiebt.
  5. Kleine Posten (< 1,5 % des Umsatzes) werden zu „Weitere Posten (netto)“, kleine Bereiche (< 2 %)
     zu „Weitere Bereiche“ zusammengefasst.
Keine Wertung, keine Empfehlung: nur die Zahlen der Berichte, umgeordnet.

Ablauf eines Laufs: je Aktie ein Abruf der Einreichungsliste; nur wenn sich die gelesenen Berichte
geändert haben (oder die Methode), werden die XBRL-Dateien neu geholt. Der bisherige Stand liegt im
Ausgabeverzeichnis (im Datenzweig; der Lauf spielt ihn vorher ein).

Aufruf:
  python3 products/aktie/producer/build-geldfluss.py --out=quant/data/product/geldfluss
      [--tickers=AAPL,MSFT] [--raw-cache=DIR] [--offline] [--budget-minutes=150] [--workers=6]
  --raw-cache  liest und schreibt die gelesenen Berichtsdaten je Aktie (Entwicklung, Tests)
  --offline    kein Netz: nur --raw-cache (Tests)
  --universe-file  {Kürzel: CIK} statt des Aktienkreises (Tests)
Ausgabe:
  <out>/meta.json               Stand, Zähler, ausgelassene Aktien mit Grund, Bezeichnungen ohne Deutsch
  <out>/rows/<shardKey>.json    {asOf, rows: {Kürzel: Geldfluss}, latestFilings: {Kürzel: Berichte}}
                                (Scherben je core/identity.js#shardKey)
latestFilings (Steuerung 17.12.2026): je Aktie des Kreises mit CIK der letzte Jahresbericht (10-K, 20-F, 40-F) und
der letzte 10-Q mit Accession und Einreichungsdatum, aus der Einreichungsliste, die der Lauf ohnehin abruft (kein
weiterer Abruf). Unabhängig vom Geldfluss und vom Abgleich: auch für ausgelassene Aktien. Die Zeilen unter rows
bleiben davon unberührt. Ein 6-K zählt nicht als Quartalsbericht.
"""
import argparse, datetime, gzip, html, itertools, json, os, re, sys, threading, time, urllib.error, urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

SCHEMA = "geldfluss-1.1.0"  # 1.1.0: latestFilings je Scherbe (17.12.2026), rows unverändert
METHOD = "geldfluss-m1"
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
LABELS_DE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "geldfluss-labels-de.json")
# Kürzel, deren Eintrag in der CIK-Zuordnung (noch) keine Berichte trägt: die berichtende Gesellschaft.
# XOM: die neue Holding (CIK 2115436) hat noch keinen 10-K; berichtet hat bisher Exxon Mobil Corp.
CIK_OVERRIDE = {"XOM": "0000034088"}


# ------------------------------------------------------------------------------------------- Netz
def shared_user_agent(root):
    """SEC-Kennung aus der einen Stelle im Repo (scripts/quant/sec/http_client.py), wie alle SEC-Laeufe."""
    if not os.environ.get("SEC_USER_AGENT", "").strip():
        os.environ.pop("SEC_USER_AGENT", None)  # leer gesetzt (Workflow ohne Secret): Standard der gemeinsamen Stelle
    sys.path.insert(0, os.path.join(os.path.abspath(root), "scripts"))
    from quant.sec.http_client import DEFAULT_USER_AGENT
    return DEFAULT_USER_AGENT


class Sec:
    """SEC-Abruf mit Gleichverteilung (≤ 8 Anfragen/s, SEC-Grenze 10/s) und Wiederholung."""
    def __init__(self, ua, rate=7.5):
        if not ua or "@" not in ua:
            raise SystemExit("SEC-Kennung fehlt (scripts/quant/sec/http_client.py, DEFAULT_USER_AGENT)")
        self.h = {"User-Agent": ua, "Accept-Encoding": "gzip"}
        self.gap = 1.0 / rate; self.lock = threading.Lock(); self.last = 0.0; self.count = 0

    def get(self, url, tries=4):
        for i in range(tries):
            with self.lock:
                w = self.last + self.gap - time.time()
                if w > 0: time.sleep(w)
                self.last = time.time(); self.count += 1
            try:
                r = urllib.request.urlopen(urllib.request.Request(url, headers=self.h), timeout=60)
                b = r.read()
                return gzip.decompress(b) if r.headers.get("Content-Encoding") == "gzip" else b
            except Exception:
                if i == tries - 1: raise
                time.sleep(2 * (i + 1))


# ---------------------------------------------------------------------------------- XBRL lesen
def parse_facts(xml):
    """[Konzept, Beginn, Ende, Achse|None, Member|None, Wert] in USD, Zeiträume mit höchstens einer Dimension."""
    s = xml.decode("utf-8", "ignore"); ctx = {}; units = {}
    for m in re.finditer(r'<(?:xbrli:)?context\b[^>]*id="([^"]+)"[^>]*>(.*?)</(?:xbrli:)?context>', s, re.S):
        b = m.group(2)
        dims = re.findall(r'dimension="([^"]+)"\s*>\s*([^<\s]+)\s*<', b)
        st = re.search(r'startDate>\s*([^<\s]+)', b); en = re.search(r'endDate>\s*([^<\s]+)', b)
        if st and en and len(dims) <= 1: ctx[m.group(1)] = (st.group(1), en.group(1), dims[0] if dims else None)
    for m in re.finditer(r'<(?:xbrli:)?unit\b[^>]*id="([^"]+)"[^>]*>(.*?)</(?:xbrli:)?unit>', s, re.S):
        units[m.group(1)] = m.group(2)
    out = []; seen = set()
    for m in re.finditer(r'<([A-Za-z0-9_\-]+:[A-Za-z0-9_]+)\b([^>]*?)>\s*(-?[\d.]+(?:[eE][-+]?\d+)?)\s*</\1>', s):
        k, attrs, v = m.groups()
        cr = re.search(r'contextRef="([^"]+)"', attrs); ur = re.search(r'unitRef="([^"]+)"', attrs)
        if not cr or not ur or cr.group(1) not in ctx: continue
        u = units.get(ur.group(1), "").lower()
        if "usd" not in u or "share" in u: continue
        st, en, dim = ctx[cr.group(1)]
        key = (k, st, en, dim)
        if key in seen: continue
        seen.add(key); out.append([k, st, en, dim[0] if dim else None, dim[1] if dim else None, float(v)])
    return out


def parse_calc(xml):
    """[Tabelle, von, nach, Gewicht] aus der Rechenstruktur (eigene _cal.xml oder in die .xsd eingebettet)."""
    s = xml.decode("utf-8", "ignore"); arcs = []
    for role in re.finditer(r'<(?:link:)?calculationLink\b[^>]*xlink:role="([^"]+)"[^>]*>(.*?)</(?:link:)?calculationLink>', s, re.S):
        b = role.group(2); loc = {}
        for m in re.finditer(r'<(?:link:)?loc\b[^>]*?xlink:href="[^"#]*#([^"]+)"[^>]*?xlink:label="([^"]+)"', b): loc[m.group(2)] = m.group(1)
        for m in re.finditer(r'<(?:link:)?loc\b[^>]*?xlink:label="([^"]+)"[^>]*?xlink:href="[^"#]*#([^"]+)"', b): loc[m.group(1)] = m.group(2)
        for m in re.finditer(r'<(?:link:)?calculationArc\b([^>]*)/?>', b):
            a = m.group(1)
            f = re.search(r'xlink:from="([^"]+)"', a); t = re.search(r'xlink:to="([^"]+)"', a); w = re.search(r'weight="([^"]+)"', a)
            if f and t and f.group(1) in loc and t.group(1) in loc:
                arcs.append([role.group(1).split("/")[-1], loc[f.group(1)], loc[t.group(1)], float(w.group(1)) if w else 1.0])
    return arcs


def parse_labels(xml):
    """{Konzept-ID: Standardbezeichnung} aus der Bezeichnungsdatei des Berichts."""
    s = xml.decode("utf-8", "ignore"); loc = {}; lab = {}; res = {}
    for m in re.finditer(r'<(?:link:)?loc\b([^>]*)/?>', s):
        a = m.group(1); h = re.search(r'xlink:href="[^"#]*#([^"]+)"', a); l = re.search(r'xlink:label="([^"]+)"', a)
        if h and l: loc[l.group(1)] = h.group(1)
    for m in re.finditer(r'<(?:link:)?label\b([^>]*)>(.*?)</(?:link:)?label>', s, re.S):
        a = m.group(1); l = re.search(r'xlink:label="([^"]+)"', a); r = re.search(r'xlink:role="([^"]+)"', a)
        if l and r and r.group(1).endswith("/label"): lab[l.group(1)] = re.sub(r"\s+", " ", m.group(2)).strip()
    for m in re.finditer(r'<(?:link:)?labelArc\b([^>]*)/?>', s):
        a = m.group(1); f = re.search(r'xlink:from="([^"]+)"', a); t = re.search(r'xlink:to="([^"]+)"', a)
        if f and t and f.group(1) in loc and t.group(1) in lab: res.setdefault(loc[f.group(1)], lab[t.group(1)])
    return res


ANNUAL = ("10-K", "20-F", "40-F")  # Jahresberichte; ausländische Emittenten nach US-GAAP berichten im 20-F/40-F


def pick_filings(sub):
    """Welche Berichte gelesen werden: K0 (letzter Jahresbericht), K2 (zwei davor), Q (neuerer Quartalsbericht)."""
    r = sub["filings"]["recent"]
    rows = list(zip(r["form"], r["accessionNumber"], r["reportDate"], r["filingDate"]))
    ks = [(a, d, fd, f) for f, a, d, fd in rows if f in ANNUAL]
    qs = [(a, d, fd, f) for f, a, d, fd in rows if f == "10-Q"]
    pick = {}
    if ks: pick["K0"] = ks[0]
    if len(ks) > 2: pick["K2"] = ks[2]
    if qs and ks and qs[0][2] > ks[0][2]: pick["Q"] = qs[0]
    return pick


def latest_filings(cik, sub):
    """Letzter Jahresbericht (10-K, 20-F, 40-F) und letzter 10-Q aus der Einreichungsliste (neueste zuerst)."""
    r = sub["filings"]["recent"]; out = {}
    for f, a, fd in zip(r["form"], r["accessionNumber"], r["filingDate"]):
        k = "annual" if f in ANNUAL else "quarter" if f == "10-Q" else None
        if k and k not in out: out[k] = {"form": f, "accn": a, "filed": fd}
    return dict(cik=cik, **out) if out else None


def latest_from_raw(raw):
    """Offline (Tests, Entwicklung): dieselbe Angabe aus den gelesenen Berichten K0 und Q."""
    fs = (raw or {}).get("filings") or {}; out = {}
    for tag, k in (("K0", "annual"), ("Q", "quarter")):
        v = fs.get(tag)
        if v and v.get("accn") and v.get("filed"): out[k] = {"form": v.get("form"), "accn": v["accn"], "filed": v["filed"]}
    return dict(cik=raw.get("cik"), **out) if out else None


def fetch_raw(sec, ticker, cik, sub, pick):
    raw = {"ticker": ticker, "cik": cik, "name": sub.get("name"), "sic": sub.get("sic"), "filings": {}}
    for tag, (a, d, fd, f) in pick.items():
        base = "https://www.sec.gov/Archives/edgar/data/%d/%s/" % (int(cik), a.replace("-", ""))
        items = [i["name"] for i in json.loads(sec.get(base + "index.json"))["directory"]["item"]]
        inst = [n for n in items if n.endswith("_htm.xml")] or [n for n in items if n.endswith(".xml") and not re.search(r"_(cal|lab|pre|def)\.xml$|FilingSummary|MetaLinks", n, re.I)]
        xsd = [n for n in items if n.endswith(".xsd")]
        cal = [n for n in items if n.endswith("_cal.xml")] or xsd
        lab = [n for n in items if n.endswith("_lab.xml")] or xsd
        e = {"accn": a, "report": d, "filed": fd, "form": f}
        if inst: e["facts"] = parse_facts(sec.get(base + inst[0]))
        if cal: e["calc"] = parse_calc(sec.get(base + cal[0]))
        if lab and tag == "K0": e["labels"] = parse_labels(sec.get(base + lab[0]))
        raw["filings"][tag] = e
    return raw


# ------------------------------------------------------------------------------- Rechenstruktur
def D(s): return datetime.date.fromisoformat(s)
def norm(c): return c.replace("_", ":", 1) if ":" not in c else c

REV = ["us-gaap:Revenues", "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax", "us-gaap:RevenueFromContractWithCustomerIncludingAssessedTax",
       "us-gaap:SalesRevenueNet", "us-gaap:RevenuesNetOfInterestExpense", "us-gaap:RevenueFromContractWithCustomerProductAndServiceExcludingAssessedTax"]
NIC = ["us-gaap:NetIncomeLoss", "us-gaap:ProfitLoss", "us-gaap:NetIncomeLossIncludingPortionAttributableToNonredeemableNoncontrollingInterest",
       "us-gaap:NetIncomeLossAvailableToCommonStockholdersBasic"]
# Zwischensummen: als Blatt nur, wenn der Bericht sie nirgends zerlegt
INTER = re.compile(r"(OperatingIncomeLoss|GrossProfit|IncomeLossFromContinuingOperationsBefore\w*|IncomeLossFromContinuingOperations|ProfitLoss|NetIncomeLoss|"
                   r"NetIncomeLossAvailableToCommonStockholders\w*|OperatingExpenses|CostsAndExpenses|NonoperatingIncomeExpense|IncomeLossBeforeIncomeTaxes\w*)$")
# Nicht zerlegen: Steuerüberleitungen und Aufteilungen nach In-/Ausland sind keine Geldflüsse
NOEXP = re.compile(r"(IncomeTaxReconciliation|EffectiveIncomeTaxRate|Domestic$|Foreign$|CurrentFederal|CurrentState|CurrentForeign|Deferred\w*Tax|DeferredIncomeTax)")
# Einnahmenseite nur aus Zwischensummen: kein Geldfluss (der Satz „von jedem Dollar Umsatz …“ wäre falsch)
SUBTOTAL_SOURCE = re.compile(r"^(OperatingIncomeLoss|GrossProfit|IncomeLossFromContinuingOperations\w*|ProfitLoss|NetIncomeLoss|IncomeLossBeforeIncomeTaxes\w*)$")


def isrev(c):
    return c in REV or (re.search(r"(^|:)(Revenues?|Revenue[A-Z]\w*|SalesRevenue\w*|TotalRevenues?\w*)$", c) is not None
                        and "Cost" not in c and "Expense" not in c and "Deferred" not in c)


class Co:
    """Die Zahlen eines Unternehmens aus K0, K2 und Q; v() liest einen Wert je Zeitraum (ttm = GJ + YTD − YTD Vorjahr)."""
    def __init__(s, raw):
        s.r = raw; s.F = {}; s.K = set(); s.fill = {}
        for tag in ("K0", "K2", "Q"):
            f = raw["filings"].get(tag)
            if not f: continue
            for k, st, en, ax, mem, v in f.get("facts", []):
                s.F.setdefault((k, st, en, ax, mem), v)
                if tag != "Q": s.K.add((k, st, en, ax, mem))
        s.lab = {norm(k): v for k, v in raw["filings"].get("K0", {}).get("labels", {}).items()}

    def v(s, c, P, ax=None, mem=None):
        if P[0] == "ttm":
            a = s.v(c, P[1], ax, mem); b = s.v(c, P[2], ax, mem); d = s.v(c, P[3], ax, mem)
            return None if None in (a, b, d) else a + b - d
        r = s.F.get((c, P[1], P[2], ax, mem))
        return s.fill.get((c,) + tuple(P)) if r is None and ax is None else r


def trees(f):
    R = defaultdict(lambda: defaultdict(list))
    for r, a, b, w in f.get("calc", []): R[r][norm(a)].append((norm(b), w))
    return R


def fy_periods(co):
    ends = defaultdict(int)
    for (k, st, en, ax, mem) in co.K:
        if ax is None and k in NIC and 350 <= (D(en) - D(st)).days <= 380: ends[(st, en)] += 1
    out = []; seen = set()
    for st, en in sorted(ends, key=lambda x: x[1]):
        if en[:7] in seen: continue
        seen.add(en[:7]); out.append(("fy", st, en))
    return out


def ttm_period(co, fys):
    if "Q" not in co.r["filings"] or not fys: return None
    last = fys[-1]; prev = [p for p in fys if p[2][:4] == str(int(last[2][:4]) - 1)]
    if not prev: return None
    q = defaultdict(int)
    for (k, st, en, ax, mem) in co.F:
        if ax is None and k in NIC and D(st) > D(last[2]) and (D(st) - D(last[2])).days < 10: q[(st, en)] += 1
    if not q: return None
    st, en = max(q, key=lambda x: x[1])
    cand = [(a, b) for (k, a, b, ax, mem) in co.F if ax is None and k in NIC and D(a) > D(prev[0][2]) and (D(a) - D(prev[0][2])).days < 10
            and abs((D(b) - D(a)).days - (D(en) - D(st)).days) < 8]
    if not cand: return None
    return ("ttm", last, ("y", st, en), ("y",) + cand[0], en)


def expand(co, tree, c, P, rev_c, depth=0, seen=frozenset()):
    """[(Konzept, Gewicht)]: Blätter, deren gewichtete Summe den Wert des Knotens ergibt; None ohne Wert."""
    val = co.v(c, P)
    if val is None: return None
    if c == rev_c or isrev(c) or depth > 6 or c in seen: return [(c, 1.0)]
    kids = tree.get(c)
    if not kids or c.split(":")[-1].startswith("IncomeTax") or any(NOEXP.search(k) for k, _ in kids): return [(c, 1.0)]
    miss = [(k, w) for k, w in kids if co.v(k, P) is None]
    if len(miss) == 1 and len(kids) > 1:
        k0, w0 = miss[0]; rest = sum(w * co.v(k, P) for k, w in kids if k != k0)
        r = (val - rest) / w0
        if r * w0 * val > 0 or abs(r) > abs(val) * 0.02: co.fill[(k0,) + tuple(P)] = r
    parts = []
    for k, w in kids:
        e = expand(co, tree, k, P, rev_c, depth + 1, seen | {c})
        if e is None: continue
        parts += [(kk, w * ww) for kk, ww in e]
    if parts:
        tot = sum(w * co.v(kk, P) for kk, w in parts)
        if abs(tot - val) <= max(abs(val) * 0.002, 1e6): return parts
    return [(c, 1.0)]


def refine(co, P, R, e, rc):
    """Blätter, die in einer anderen Tabelle des Berichts weiter zerlegt sind, dort zerlegen."""
    for _ in range(4):
        out = []; ch = False
        for c, w in e:
            sub = None
            if not (c == rc or isrev(c)):
                for tr in R.values():
                    if c in tr:
                        x = expand(co, tr, c, P, rc)
                        if x and len(x) > 1 and (sub is None or len(x) > len(sub)): sub = x
            if sub: out += [(kk, w * ww) for kk, ww in sub]; ch = True
            else: out.append((c, w))
        e = out
        if not ch: break
    return e


def best_tree0(co, P):
    R = trees(co.r["filings"].get("K0", {}))
    rc = next((c for c in REV if co.v(c, P) is not None), None)
    first = None
    for root in NIC:
        best = None
        for tr in R.values():
            if root in tr:
                e = expand(co, tr, root, P, rc)
                if e: e = refine(co, P, R, e, rc)
                if e and len(e) > 1 and (best is None or len(e) > len(best[1])): best = (root, e, rc)
        if best and not any(INTER.search(c) for c, _ in best[1]): return best
        if best and first is None: first = best
    return first


def tmpl_expand(co, P):
    """Ersatz ohne brauchbare Rechenstruktur: Umsatz − Standardkosten = Betriebsergebnis, + Sonstiges − Steuern = Gewinn."""
    root = next((c for c in NIC[:2] if co.v(c, P) is not None), None)
    if not root: return None
    prec = next((c for c in ["us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
                             "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"] if co.v(c, P) is not None), None)
    tax = co.v("us-gaap:IncomeTaxExpenseBenefit", P); op = co.v("us-gaap:OperatingIncomeLoss", P)
    rc = next((c for c in REV if co.v(c, P) is not None), None)
    if None in (prec, tax, op, rc): return None
    pre = co.v(prec, P)
    leaves = [(rc, 1.0)]
    cost = next((c for c in ["us-gaap:CostOfRevenue", "us-gaap:CostOfGoodsAndServicesSold", "us-gaap:CostOfGoodsSold"] if co.v(c, P) is not None), None)
    if cost: leaves.append((cost, -1.0))
    for c in ["us-gaap:ResearchAndDevelopmentExpense", "us-gaap:SellingGeneralAndAdministrativeExpense", "us-gaap:SellingAndMarketingExpense",
              "us-gaap:GeneralAndAdministrativeExpense", "us-gaap:AmortizationOfIntangibleAssets", "us-gaap:RestructuringCharges", "us-gaap:DepreciationDepletionAndAmortization"]:
        if co.v(c, P) is not None: leaves.append((c, -1.0))
    rest = co.v(rc, P) - sum(-w * co.v(c, P) for c, w in leaves if c != rc) - op
    if abs(rest) > abs(co.v(rc, P)) * 0.002: return None
    nonop = co.v("us-gaap:NonoperatingIncomeExpense", P)
    if nonop is not None and abs(op + nonop - pre) < 1e6: leaves.append(("us-gaap:NonoperatingIncomeExpense", 1.0))
    if abs(sum(w * co.v(c, P) for c, w in leaves) - pre) > max(abs(pre) * 0.002, 1e6): return None
    leaves.append(("us-gaap:IncomeTaxExpenseBenefit", -1.0))
    ni = co.v(root, P); r = ni - (pre - tax)
    for c, w in [("us-gaap:IncomeLossFromEquityMethodInvestments", 1.0), ("us-gaap:NetIncomeLossAttributableToNoncontrollingInterest", -1.0)]:
        if co.v(c, P) is not None and abs(r) > 1e6: leaves.append((c, w)); r -= w * co.v(c, P)
    if abs(r) > max(abs(ni) * 0.003, 2e6): return None
    return (root, leaves, rc)


def best_tree(co, P):
    b = best_tree0(co, P)
    if b and not any(INTER.search(c) for c, _ in b[1]) and any(isrev(c) or "Interest" in c or "Premium" in c for c, _ in b[1]): return b
    return tmpl_expand(co, P) or b


def build_periods(raw):
    co = Co(raw); fys = fy_periods(co)
    if not fys: return "keine Jahreswerte nach US-GAAP (z. B. IFRS-Bericht)"
    last = fys[-1]; T = best_tree(co, last)
    if not T or len(T[1]) < 2: return "keine Berechnungsstruktur im Bericht"
    root, leaves, rev_c = T
    W = {}
    for c, w in leaves: W[c] = W.get(c, 0) + w
    periods = [p for p in fys if p[2] >= str(int(last[2][:4]) - 5) + "-01-01"]
    tt = ttm_period(co, fys)
    res = {}
    for P in periods + ([tt] if tt else []):
        vals = {}
        for c in W:
            v = co.v(c, P)
            vals[c] = None if v is None else W[c] * v
        ni = co.v(root, P)
        miss = [c for c, v in vals.items() if v is None]
        if ni is None or len(miss) > 1: continue
        if miss: vals[miss[0]] = ni - sum(v for v in vals.values() if v is not None)
        if abs(sum(vals.values()) - ni) > max(abs(ni) * 0.003, 2e6): continue
        res[("ttm:" + P[4]) if P[0] == "ttm" else ("fy:" + P[2])] = {"c": vals, "ni": ni, "P": P}
    return co, W, res


# ------------------------------------------------------------------------------------ Bereiche
def partitions(co, P, rev_c, rev, P2=None):
    """Mögliche Aufteilungen des Umsatzes nach Bereichen: (Achse, Member, Zahl der Sammelposten)."""
    axes = defaultdict(dict)
    for (k, st, en, ax, mem), v in co.F.items():
        if ax and k == rev_c and v > 0 and (st, en) == (P[1], P[2]): axes[ax][mem] = v
    out = []
    for ax, ms in axes.items():
        if not ("ProductOrService" in ax or "Segment" in ax or "Product" in ax): continue
        if "Geograph" in ax or "Consolidation" in ax or "Range" in ax or "Customer" in ax: continue
        items = sorted(ms.items(), key=lambda x: -x[1])[:13]
        comp = {}  # Sammelposten: Member, deren Wert die Summe anderer ist (in zwei Zeiträumen)
        for m, v in items:
            others = [x for x in items if x[0] != m and x[1] < v]
            for n in range(2, min(len(others), 8) + 1):
                for cb in itertools.combinations(others, n):
                    if abs(sum(x[1] for x in cb) - v) <= v * 0.001:
                        if P2:
                            a = co.v(rev_c, P2, ax, m); bs = [co.v(rev_c, P2, ax, x[0]) for x in cb]
                            if a is None or None in bs or abs(sum(bs) - a) > abs(a) * 0.001: continue
                        comp.setdefault(m, set()).update(x[0] for x in cb)
        for n in range(2, len(items) + 1):
            for cb in itertools.combinations(items, n):
                if abs(sum(v for _, v in cb) - rev) <= rev * 0.0005:
                    ms_ = [m for m, _ in cb]
                    if not any(m in comp and comp[m] & set(ms_) for m in ms_): out.append((ax, ms_, sum(1 for m in ms_ if m in comp)))
    return out


GENERIC = re.compile(r"(ProductMember|ServiceMember|ServiceOtherMember|ProductAndServiceMember|ProductAndServiceOtherMember|OtherProductsAndServicesMember|ProductOtherMember)")


def nice_en(s):
    s = html.unescape(s or "").replace("\u200b", "").replace("\u00a0", " ")
    return re.sub(r"\s+", " ", re.sub(r"\s*\[[^\]]*\]", "", s)).strip()


def segment_split(co, W, res, keys, latest, revleaf):
    LP = res[latest]["P"]; rv = co.v(revleaf, LP)
    fyk = [k for k in keys if k.startswith("fy:")]; P2 = res[fyk[-2]]["P"] if len(fyk) > 1 else None
    cands = []
    for c in [revleaf] + [x for x in REV if x != revleaf]:
        for ax, ms, ag in partitions(co, LP, c, rv, P2): cands.append((c, ax, ms, ag))

    def val(c, ax, m, P): return co.v(c, P, ax, m)
    best = None; fill = {}
    for c, ax, ms, ag in cands:
        cov = []
        for k in keys:
            P = res[k]["P"]; vs = [val(c, ax, m, P) for m in ms]
            tot = res[k]["c"][revleaf] * W[revleaf] if W[revleaf] > 0 else None
            if tot and vs.count(None) == 1 and len(ms) > 2:
                i = vs.index(None); r_ = tot - sum(v for v in vs if v is not None)
                if r_ > 0: vs[i] = r_; fill.setdefault((c, ax), {})[(k, ms[i])] = r_
            if None not in vs and tot and abs(sum(vs) - tot) <= abs(tot) * 0.004: cov.append(k)
        n = len(ms); pri = 0 if "ProductOrService" in ax else 1 if "Segment" in ax else 2
        bk = 0 if 3 <= n <= 8 else 1 if n > 8 else 2
        gen = sum(1 for m in ms if GENERIC.fullmatch(m.split(":")[1]))
        sc = (len(cov) >= min(4, len(keys)), -bk, -gen, -ag, len(cov), -pri, -n)
        if latest in cov and (best is None or sc > best[0]): best = (sc, c, ax, ms, cov)
    if not best: return None
    _, c, ax, ms, cov = best
    if len(cov) < 2 and len(keys) > 1: return None
    return {"axis": ax, "members": ms, "keys": [k for k in keys if k in cov],
            "val": lambda k, m: fill.get((c, ax), {}).get((k, m)) or val(c, ax, m, res[k]["P"])}


def build_flow(raw, de):
    """Geldfluss einer Aktie oder ein Grund (str), warum keiner entsteht."""
    r = build_periods(raw)
    if isinstance(r, str): return r
    co, W, res = r
    keys = sorted(k for k in res if k.startswith("fy:")) + [k for k in res if k.startswith("ttm:")]
    if not any(k.startswith("fy:") for k in keys): return "kein Geschäftsjahr geht in sich auf"
    latest = [k for k in keys if k.startswith("fy:")][-1]
    revleaf = next((c for c in W if isrev(c)), None)
    segs = segment_split(co, W, res, keys, latest, revleaf) if revleaf else None
    if segs: keys = segs["keys"]
    L = res[latest]["c"]; rv = L.get(revleaf) if revleaf else sum(v for v in L.values() if v > 0)
    small = {c for c, v in L.items() if c != revleaf and abs(v) < abs(rv) * 0.015}
    ids = [c for c in W if c not in small]
    labels = {}

    def lab_of(cid, en):
        loc = cid.split(":")[1]
        d = de["concepts"].get(loc) if cid.startswith("us-gaap:") else None
        return {"de": d or de["labels"].get(en), "en": en}
    for c in ids: labels[c.split(":")[1]] = lab_of(c, nice_en(co.lab.get(c) or c.split(":")[1]))
    segsmall = set()
    if segs:
        tv = sum((segs["val"](latest, m) or 0) for m in segs["members"])
        segsmall = {m for m in segs["members"] if (segs["val"](latest, m) or 0) < tv * 0.02}
        if len(segsmall) < 2: segsmall = set()
    periods = []
    for k in keys:
        P = res[k]["P"]; C = res[k]["c"]; S = []; U = []; items = []
        for c in ids:
            if c == revleaf and segs:
                for m in segs["members"]:
                    if m not in segsmall: items.append(("seg:" + m.split(":")[1], segs["val"](k, m)))
                if segsmall: items.append(("seg:weitere", sum(segs["val"](k, m) or 0 for m in segsmall)))
            else: items.append((c.split(":")[1], C[c]))
        mv = sum(C[c] for c in small)
        if abs(mv) > 0: items.append(("misc", mv))
        for i, v in items:
            if v is None: continue
            if v > 0: S.append([i, round(v)])
            elif v < 0: U.append([i, round(-v)])
        ni = res[k]["ni"]
        if ni >= 0: U.append(["ni", round(ni)])
        else: S.append(["loss", round(-ni)])
        end = P[2] if P[0] == "fy" else P[4]
        src = None
        for tag in ("K0", "K2", "Q"):
            f = raw["filings"].get(tag)
            if f and ((P[0] == "ttm" and tag == "Q") or (P[0] == "fy" and tag != "Q" and any(x[2] == end for x in f.get("facts", []) if x[0] in NIC))):
                src = [f["accn"], f["filed"], f["form"]]; break
        periods.append({"k": k, "end": end, "rev": round(C[revleaf]) if revleaf else None, "ni": round(ni), "S": S, "U": U, "src": src})
    if any(SUBTOTAL_SOURCE.search(x[0]) for x in periods[-1]["S"]):
        return "Einnahmenseite nur als Zwischensumme berichtet"
    if segs:
        if segsmall: labels["seg:weitere"] = {"de": "Weitere Bereiche", "en": "Other segments: " + ", ".join(nice_en(co.lab.get(m, m)) for m in segsmall)}
        for m in segs["members"]:
            if m in segsmall: continue
            en = nice_en(co.lab.get(m) or re.sub(r"Member$", "", m.split(":")[1]))
            labels["seg:" + m.split(":")[1]] = {"de": de["labels"].get(en), "en": en}
    if small: labels["misc"] = {"de": "Weitere Posten (netto)", "en": "Other items, net"}
    # Zwei Posten mit derselben deutschen Bezeichnung: der zweite behält die englische
    used = set()
    for k, L in labels.items():
        if L["de"] in used and L["de"] != L["en"]: L["de"] = None
        if L["de"]: used.add(L["de"])
    sic = raw.get("sic")
    fin = bool(sic) and str(sic).isdigit() and 6000 <= int(sic) <= 6799
    return {"cik": raw["cik"], "fin": fin, "segAxis": segs["axis"] if segs else None, "periods": periods, "labels": labels}


# ------------------------------------------------------------------------------------------ Lauf
def load_universe(root, only, universe_file=""):
    if universe_file:  # Tests: {Kürzel: CIK}
        u = json.load(open(universe_file))
        return {t: str(c).zfill(10) for t, c in u.items() if not only or t in only}, len(u)
    symbols = json.load(open(os.path.join(root, "discover/data/stock-index/US_REAL.json")))["symbols"]
    cmap = json.load(open(os.path.join(root, "quant/data/universe/cik-map.json")))["byTicker"]
    out = {}
    for t in symbols:
        cik = CIK_OVERRIDE.get(t) or (cmap.get(t) or {}).get("cik")
        if cik: out[t] = str(cik).zfill(10)
    if only: out = {t: c for t, c in out.items() if t in only}
    return out, len(symbols)


def shard_key(t):
    """byte-gleich zu core/identity.js#shardKey (Normalisierung: Großbuchstaben, nur A-Z0-9)."""
    s = re.sub(r"[^A-Z0-9]", "", str(t).strip().upper())
    return (s + "_")[:2] if s else "_"


def relabel(row, de):
    """Unveraenderte Zeile: deutsche Bezeichnungen nachtragen, die seit dem letzten Bau ins Woerterbuch kamen
    (gleiche Regel wie build_flow: eine schon vergebene deutsche Bezeichnung bleibt beim ersten Posten)."""
    if not row: return row
    labs = row.get("labels") or {}
    used = {L["de"] for L in labs.values() if L.get("de")}
    for L in labs.values():
        if L.get("de"): continue
        d = de["labels"].get(L.get("en"))
        if d and d not in used: L["de"] = d; used.add(d)
    return row


# ------------------------------------------------------------------------- Abgleich mit der SEC
# Jede Zeile wird vor der Veroeffentlichung gegen die Kennzahlen geprueft, die das Unternehmen selbst
# an die SEC meldet (XBRL-Frames: ein Wert je Firma und Kalenderjahr). Stimmen Umsatz oder Ergebnis
# eines Jahres nicht auf 2 %, oder laesst sich kein Jahr pruefen, wird die Aktie nicht gezeigt.
REF_REV = ("Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet",
           "RevenuesNetOfInterestExpense", "RevenueFromContractWithCustomerIncludingAssessedTax")
REF_NI = ("NetIncomeLoss", "ProfitLoss")
REF_TOL = 0.02


def ref_years(today=None):
    y = (today or datetime.date.today()).year
    return list(range(y - 5, y + 1))


def load_reference(sec=None, ref_dir="", years=None):
    """(cik, Periodenende) -> {"rev": {Werte}, "ni": {Werte}} aus den SEC-Frames (online) oder einem Ordner
    mit <Konzept>_<Jahr>.json (offline, Tests). Online scheitert der Lauf, wenn die Frames fehlen."""
    ref = defaultdict(lambda: {"rev": set(), "ni": set()})
    n = 0
    for c in REF_REV + REF_NI:
        for y in years or ref_years():
            if sec:
                try: data = json.loads(sec.get("https://data.sec.gov/api/xbrl/frames/us-gaap/%s/USD/CY%d.json" % (c, y)))
                except urllib.error.HTTPError as e:
                    if e.code == 404: continue
                    raise
            else:
                fn = os.path.join(ref_dir, "%s_%d.json" % (c, y))
                if not os.path.exists(fn): continue
                data = json.load(open(fn))
            for x in data.get("data", []):
                ref[(int(x["cik"]), x["end"])]["rev" if c in REF_REV else "ni"].add(x["val"]); n += 1
    return ref, n


def check_row(row, ref):
    """None, wenn mindestens ein Jahr geprueft ist und alle geprueften Werte stimmen; sonst der Grund."""
    def near(v, vals): return any(abs(v - b) <= REF_TOL * max(abs(b), 1) for b in vals)
    cik = int(row["cik"]); checked = 0
    for p in row["periods"]:
        if not p["k"].startswith("fy:"): continue
        R = ref.get((cik, p["end"]))
        if not R: continue
        rev = p.get("rev") or sum(v for k, v in p["S"] if k != "loss")
        if R["rev"]:
            checked += 1
            if not near(rev, R["rev"]): return "Abgleich mit der SEC: Umsatz weicht ab", {"end": p["end"], "art": "Umsatz", "wert": rev, "sec": sorted(R["rev"])}
        if R["ni"] and p.get("ni") is not None:
            checked += 1
            if not near(p["ni"], R["ni"]): return "Abgleich mit der SEC: Ergebnis weicht ab", {"end": p["end"], "art": "Ergebnis", "wert": p["ni"], "sec": sorted(R["ni"])}
    return (None, None) if checked else ("Abgleich mit der SEC: kein Jahr pruefbar", None)


def read_previous(out):
    prev = {}; meta = {}; latest = {}
    try: meta = json.load(open(os.path.join(out, "meta.json")))
    except Exception: pass
    if meta.get("method") != METHOD: return {}, {}, {}
    d = os.path.join(out, "rows")
    if os.path.isdir(d):
        for fn in os.listdir(d):
            if fn.endswith(".json"):
                try:
                    s = json.load(open(os.path.join(d, fn)))
                    prev.update(s.get("rows", {})); latest.update(s.get("latestFilings", {}))
                except Exception: pass
    return prev, meta.get("skipped", {}), latest


def basis_of(pick): return {tag: v[0] for tag, v in sorted(pick.items())}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--root", default=ROOT)
    ap.add_argument("--tickers", default="")
    ap.add_argument("--raw-cache", default="")
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--budget-minutes", type=float, default=150)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--universe-file", default="")
    ap.add_argument("--reference-dir", default="", help="offline: Ordner mit SEC-Frames <Konzept>_<Jahr>.json; ohne ihn kein Abgleich")
    a = ap.parse_args(argv)
    t0 = time.time()
    only = {x.strip().upper() for x in a.tickers.split(",") if x.strip()}
    uni, n_symbols = load_universe(a.root, only, a.universe_file)
    de = json.load(open(LABELS_DE))
    prev, prev_skip, prev_latest = read_previous(a.out)
    sec = None if a.offline else Sec(shared_user_agent(a.root))
    rows = {}; skipped = {}; latest = {}; counts = defaultdict(int); lock = threading.Lock()

    def cached(t):
        if not a.raw_cache: return None
        p = os.path.join(a.raw_cache, t + ".json")
        return json.load(open(p)) if os.path.exists(p) else None

    def one(item):
        lf = [prev_latest.get(item[0])]  # Rueckfall: Stand des vorigen Laufs (Zeitbudget, Fehler)
        res = one_inner(item, lf)
        return res + (lf[0],)

    def one_inner(item, lf):
        t, cik = item
        try:
            if a.offline:
                raw = cached(t)
                if not raw: return t, None, "keine Berichtsdaten (offline)", None, "offline"
                lf[0] = latest_from_raw(raw)
                pick = {k: (v["accn"], v.get("report"), v.get("filed"), v.get("form")) for k, v in raw["filings"].items()}
            else:
                if time.time() - t0 > a.budget_minutes * 60:
                    return t, relabel(prev.get(t), de), (prev_skip.get(t) or {}).get("grund"), (prev.get(t) or prev_skip.get(t) or {}).get("basis"), "zeit"
                sub = json.loads(sec.get("https://data.sec.gov/submissions/CIK%s.json" % cik))
                lf[0] = latest_filings(cik, sub)
                pick = pick_filings(sub)
                if "K0" not in pick: return t, None, "kein Jahresbericht (10-K, 20-F, 40-F)", basis_of(pick), "neu"
                b = basis_of(pick)
                if t in prev and prev[t].get("basis") == b: return t, relabel(prev[t], de), None, b, "gleich"
                if t in prev_skip and prev_skip[t].get("basis") == b: return t, None, prev_skip[t]["grund"], b, "gleich"
                raw = cached(t)
                if not raw or basis_of({k: (v["accn"],) for k, v in raw["filings"].items()}) != b:
                    raw = fetch_raw(sec, t, cik, sub, pick)
                    if a.raw_cache:
                        os.makedirs(a.raw_cache, exist_ok=True); json.dump(raw, open(os.path.join(a.raw_cache, t + ".json"), "w"))
            b = basis_of(pick)
            f = build_flow(raw, de)
            if isinstance(f, str): return t, None, f, b, "neu"
            f["basis"] = b
            return t, f, None, b, "neu"
        except Exception as e:
            return t, prev.get(t), "Abruf- oder Lesefehler: " + type(e).__name__, (prev.get(t) or {}).get("basis"), "fehler"

    items = sorted(uni.items())
    done = 0
    with ThreadPoolExecutor(max(1, a.workers)) as ex:
        for t, row, grund, b, how, lf in ex.map(one, items):
            with lock:
                counts[how] += 1; done += 1
                if lf: latest[t] = lf
                if row: rows[t] = row
                elif grund: skipped[t] = {"grund": grund, "basis": b}
                if done % 250 == 0: print("%d/%d  mit Geldfluss %d  (%.0f min, %d Anfragen)" % (done, len(items), len(rows), (time.time() - t0) / 60, sec.count if sec else 0), flush=True)

    validation = {"mode": "aus"}
    if sec or a.reference_dir:
        ref, nref = load_reference(sec, a.reference_dir)
        if sec and nref < 10000: raise SystemExit("SEC-Frames unvollstaendig (%d Werte), Abgleich nicht moeglich" % nref)
        mism = {}; removed = 0
        for t in sorted(rows):
            grund, detail = check_row(rows[t], ref)
            if grund:
                skipped[t] = {"grund": grund, "basis": rows[t].get("basis")}
                if detail: mism[t] = detail
                del rows[t]; removed += 1
        validation = {"mode": "SEC-Frames" if sec else "Ordner", "referenceValues": nref, "tolerance": REF_TOL,
                      "removed": removed,
                      "mismatches": mism}
    missing = sorted({L["en"] for r in rows.values() for L in r["labels"].values() if not L.get("de")})
    os.makedirs(os.path.join(a.out, "rows"), exist_ok=True)
    shards = defaultdict(dict)
    for t, r in rows.items(): shards[shard_key(t)][t] = r
    latest_shards = defaultdict(dict)
    for t, v in latest.items(): latest_shards[shard_key(t)][t] = v
    as_of = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    for fn in os.listdir(os.path.join(a.out, "rows")):
        if fn.endswith(".json") and fn[:-5] not in shards and fn[:-5] not in latest_shards: os.remove(os.path.join(a.out, "rows", fn))
    for k in sorted(set(shards) | set(latest_shards)):
        doc = {"asOf": as_of, "rows": dict(sorted(shards.get(k, {}).items()))}
        if latest_shards.get(k): doc["latestFilings"] = dict(sorted(latest_shards[k].items()))
        with open(os.path.join(a.out, "rows", k + ".json"), "w") as fh:
            json.dump(doc, fh, ensure_ascii=False, separators=(",", ":"))
    reasons = defaultdict(int)
    for s in skipped.values(): reasons[s["grund"]] += 1
    meta = {
        "schemaVersion": SCHEMA, "method": METHOD, "generatedAt": as_of,
        "source": "SEC EDGAR XBRL (10-K, 20-F, 40-F, 10-Q): Rechenstruktur, Werte und Bezeichnungen der Berichte",
        "shardBy": "core/identity.js#shardKey", "rows": "rows/<shardKey>.json",
        "counts": {"universe": n_symbols, "withCik": len(uni), "withFlow": len(rows), "skipped": len(skipped),
                   "unchanged": counts["gleich"], "rebuilt": counts["neu"], "errors": counts["fehler"], "deferred": counts["zeit"],
                   "requests": sec.count if sec else 0, "labelsWithoutGerman": len(missing),
                   "latestFilings": len(latest), "latestFilingsAnnual": sum(1 for v in latest.values() if v.get("annual")),
                   "latestFilingsQuarter": sum(1 for v in latest.values() if v.get("quarter"))},
        "validation": validation,
        "skippedReasons": dict(sorted(reasons.items(), key=lambda x: -x[1])),
        "skipped": dict(sorted(skipped.items())),
        "labelsWithoutGerman": missing,
    }
    with open(os.path.join(a.out, "meta.json"), "w") as fh: json.dump(meta, fh, ensure_ascii=False, indent=1)
    print(json.dumps(meta["counts"], ensure_ascii=False))
    return meta


if __name__ == "__main__":
    main()
