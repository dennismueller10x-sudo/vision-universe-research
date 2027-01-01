"""Point-in-Time-Fundamentaldaten für den Portfolio-Baukasten (Forschung, nicht zertifiziert).

Baut je CIK ein Consumer-Bündel mit der Lesart ORIGINAL (Wert wie ERSTMALS eingereicht, mit dessen Einreichungsdatum;
scripts/quant/sec/restatements.py). Die committeten Bündel unter quant/data/sec/consumer tragen dagegen die zuletzt
eingereichte Fassung (Verzug im Mittel rund 600 Tage) und taugen deshalb kaum für historische Stichtage.

Quelle: SEC EDGAR companyfacts (öffentlich), wahlweise das Sammelarchiv companyfacts.zip (--bulk / --archive).
SIC je CIK aus den SEC-Submissions (nur für CIKs ohne SIC im Issuer-Verzeichnis, also vor allem delistete Titel).
Ausgabe nur nach --out (außerhalb des Repositorys vorgesehen), nie nach quant/data.

  python3 scripts/quant/portfolio/build_pit_fundamentals.py --out DIR [--universe product,delisted] [--bulk | --archive ZIP]
                                                            [--delisted-register docs/quant-recovery/v13/delisted/register-1.0.0.json]
                                                            [--limit N] [--ciks c1,c2] [--nachfolger sec-successor-issuers.json]
                                                            [--zuordnung quant/data/universe/cik-map.json]

--nachfolger: Zahlen der alten Nummer einer Firma mit neuer SEC-Nummer dazu (Sysco, Exxon). Nur auf Wunsch, damit laufende
Studien mit festem Verfahren ihre Eingabe behalten.
--zuordnung (Berichts-Score, Nachtrag Y): schreibt zusaetzlich index-breit.json. Darin stehen auch Titel, denen die Namensliste keine Nummer gibt
(Boersenwechsel: Coherent, Fifth Third), Titel mit noch unbelegter neuer Nummer unter ihrer alten (Brookfield) und Firmen ohne lesbares Buendel.
index.json und damit die Haupttafel bleiben Zeichen fuer Zeichen gleich.
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "scripts"))

from quant.sec.consumer import build_consumer_bundle, load_product_universe_ciks, load_successor_issuers, merge_company_facts  # noqa: E402
from quant.sec.provider import SECProvider, normalize_cik  # noqa: E402
from quant.sec.registry import MetricRegistry  # noqa: E402
from quant.sec.restatements import POLICY_ORIGINAL  # noqa: E402

VERSION = "pit-fundamentals-1.0.0"


def issuer_sic(root):
    out = {}
    for f in sorted((root / "quant/data/fundamentals/issuers").glob("*.json")):
        for row in json.loads(f.read_text(encoding="utf-8"))["issuers"]:
            if row.get("cik") and row.get("sic"):
                out[normalize_cik(row["cik"])] = str(row["sic"])
    return out


def delisted_ciks(register_file):
    reg = json.loads(Path(register_file).read_text(encoding="utf-8"))
    ix = {c: i for i, c in enumerate(reg["columns"])}
    out = {}
    for r in reg["rows"]:
        if r[ix["status"]] != "QUALIFIED" or not r[ix["cik"]]:
            continue
        out.setdefault(normalize_cik(r[ix["cik"]]), []).append("dl_" + r[ix["chainId"]])
    return out


def breite_zuordnung(namen_datei, karte_datei, wanted, belegt=()):
    """{cik: Eintrag} fuer index-breit.json: alle aus `wanted`, dazu die Titel, deren Nummer nur die CIK-Karte kennt.
    `belegt`: neue Nummern mit belegtem Vorgaenger (--nachfolger); die bleiben."""
    karte = json.loads(Path(karte_datei).read_text(encoding="utf-8"))["byTicker"]
    out = {c: {**e, "tickers": list(e["tickers"]), "securityIds": list(e["securityIds"])} for c, e in wanted.items()}
    for row in json.loads(Path(namen_datei).read_text(encoding="utf-8")).get("rows", []):
        k = karte.get(row["ticker"]) or {}
        if not row.get("inProductUniverse") or not k.get("cik"):
            continue
        alt, neu = normalize_cik(row["cik"]) if row.get("cik") else None, normalize_cik(k["cik"])
        # Die Namensliste traegt eine spaeter vergebene Nummer als die Karte: neue Gesellschaft, die Zahlen stehen (noch) unter der alten.
        juenger = alt and (k.get("status") == "PENDING_SUCCESSION_EVIDENCE" or k.get("status") == "RESOLVED" and int(alt) > int(neu))
        if neu == alt or alt in belegt or (alt and not juenger) or (not alt and k.get("status") != "RESOLVED"):
            continue
        if alt and alt in out:
            out[alt]["securityIds"] = [x for x in out[alt]["securityIds"] if x != row["securityId"]]
            out[alt]["tickers"] = [x for x in out[alt]["tickers"] if x != row["ticker"]]
        e = out.setdefault(neu, {"tickers": [], "securityIds": [], "name": row.get("companyName")})
        if row["securityId"] not in e["securityIds"]:
            e["tickers"].append(row["ticker"])
            e["securityIds"].append(row["securityId"])
        if alt:  # Berichte unter der neuen Nummer zaehlen mit, sobald es sie gibt
            e.setdefault("weitere", []).append(alt)
    return out


def mit_vorgaengern(quelle, nachfolger):
    """(cik, payload) mit den Meldungen der alten Nummer unter der neuen. Traegt die neue noch keine, zaehlt die alte allein; die alte kommt unveraendert mit."""
    beteiligt, da = set(nachfolger) | {p for v in nachfolger.values() for p in v}, {}
    for cik, payload in quelle:
        if cik in beteiligt and not isinstance(payload, Exception):
            da[cik] = payload
        if cik not in nachfolger:
            yield cik, payload
    for cik, alte in sorted(nachfolger.items()):
        teile = [da[p] for p in alte if p in da]
        if cik in da or teile:
            yield cik, merge_company_facts(da.get(cik) or {"cik": int(cik), "entityName": teile[0].get("entityName"), "facts": {}}, teile)


_REGISTRY = None


def build_one(cik, payload, entry, annual_years):
    """Ein Bündel (JSON-Text) oder ein Fehlercode. Läuft auch in einem Unterprozess."""
    global _REGISTRY
    if _REGISTRY is None:
        _REGISTRY = MetricRegistry.load()
    try:
        bundle = build_consumer_bundle(cik, payload, _REGISTRY, policy=POLICY_ORIGINAL, annual_years=annual_years,
                                       tickers=entry["tickers"], security_ids=entry["securityIds"], name=entry["name"])
    except Exception as exc:  # noqa: BLE001 - ein Emittent darf den Lauf nicht stoppen
        return "ERR", type(exc).__name__
    if bundle is None:
        return "ERR", "NO_PERIODIC_FACTS"
    return "OK", json.dumps(bundle, separators=(",", ":"))


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--universe", default="product,delisted")
    ap.add_argument("--names", default=str(ROOT / "quant/data/market/security-master/company-names.json"))
    ap.add_argument("--delisted-register", default=str(ROOT / "docs/quant-recovery/v13/delisted/register-1.0.0.json"))
    ap.add_argument("--bulk", action="store_true")
    ap.add_argument("--archive", default=None)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--ciks", default="")
    ap.add_argument("--annual-years", type=int, default=25)
    ap.add_argument("--workers", type=int, default=1)
    ap.add_argument("--nachfolger", default="")
    ap.add_argument("--zuordnung", default="")
    args = ap.parse_args(argv)
    out = Path(args.out).resolve()
    if ROOT in out.parents or out == ROOT:
        if (ROOT / "quant/data") in out.parents or out == ROOT / "quant/data":
            raise SystemExit("--out darf nicht unter quant/data liegen")
    out.mkdir(parents=True, exist_ok=True)
    parts = set(args.universe.split(","))
    wanted = {}
    if "product" in parts:
        by_cik, _ = load_product_universe_ciks(Path(args.names))
        for cik, e in by_cik.items():
            wanted[cik] = {"tickers": e["tickers"], "securityIds": list(e["securityIds"]), "name": e["name"]}
    if "delisted" in parts:
        for cik, ids in delisted_ciks(args.delisted_register).items():
            e = wanted.setdefault(cik, {"tickers": [], "securityIds": [], "name": None})
            e["securityIds"].extend(ids)
    if args.ciks:
        keep = {normalize_cik(c) for c in args.ciks.split(",")}
        wanted = {c: e for c, e in wanted.items() if c in keep}
    breit = breite_zuordnung(args.names, args.zuordnung, wanted, set(load_successor_issuers(args.nachfolger)) if args.nachfolger else ()) if args.zuordnung else {}
    nur_breit = set(breit) - set(wanted)
    wanted = {**wanted, **{c: breit[c] for c in nur_breit}}
    ciks = sorted(wanted)
    if args.limit:
        ciks = ciks[: args.limit]
    nachfolger = {c: v for c, v in load_successor_issuers(args.nachfolger).items() if c in ciks} if args.nachfolger else {}
    nachfolger.update({c: breit[c]["weitere"] for c in nur_breit if c in ciks and breit[c].get("weitere") and c not in nachfolger})
    if args.nachfolger and not Path(args.nachfolger).is_file():
        raise SystemExit("--nachfolger fehlt: " + args.nachfolger)
    lesen = sorted(set(ciks) | {p for v in nachfolger.values() for p in v})
    provider = SECProvider()
    sics = issuer_sic(ROOT)
    if args.bulk or args.archive:
        source = provider.iter_bulk_company_facts(ciks=lesen, archive_path=args.archive)
    else:
        def one_by_one():
            for c in lesen:
                try:
                    yield c, provider.get_company_facts(c)
                except Exception as exc:  # noqa: BLE001 - z. B. 404 ohne XBRL-Fakten
                    yield c, exc
        source = one_by_one()
    if nachfolger:
        source = mit_vorgaengern(source, nachfolger)
    index, failures = {}, []

    def done(cik, result):
        kind, value = result
        if kind != "OK":
            failures.append({"cik": cik, "error": value})
            return
        (out / f"CIK{cik}.json").write_text(value, encoding="utf-8")
        index[cik] = {"securityIds": wanted[cik]["securityIds"], "sic": sics.get(cik)}

    jobs = ((cik, payload) for cik, payload in source if cik in wanted)
    if args.workers > 1:
        from concurrent.futures import ProcessPoolExecutor
        pending = {}
        with ProcessPoolExecutor(max_workers=args.workers) as pool:
            for cik, payload in jobs:
                if isinstance(payload, Exception):
                    done(cik, ("ERR", "FETCH_" + type(payload).__name__))
                    continue
                pending[pool.submit(build_one, cik, payload, wanted[cik], args.annual_years)] = cik
                if len(pending) >= 4 * args.workers:
                    for f in [f for f in pending if f.done()] or [next(iter(pending))]:
                        done(pending.pop(f), f.result())
            for f, cik in list(pending.items()):
                done(cik, f.result())
    else:
        for cik, payload in jobs:
            done(cik, ("ERR", "FETCH_" + type(payload).__name__) if isinstance(payload, Exception) else build_one(cik, payload, wanted[cik], args.annual_years))
    # SIC für CIKs ohne Issuer-Eintrag (delistete Titel) aus den Submissions.
    missing = [c for c in sorted(index) if not index[c]["sic"]]
    for cik in missing:
        try:
            sub = provider.get_submissions(cik, include_history=False)
            index[cik]["sic"] = str(sub.get("sic") or "") or None
        except Exception:  # noqa: BLE001
            index[cik]["sic"] = None
    if breit:
        weit = {}
        for cik, e in breit.items():
            sic = index[cik]["sic"] if cik in index else sics.get(cik)
            if cik not in index and not sic:
                try:
                    sic = str(provider.get_submissions(cik, include_history=False).get("sic") or "") or None
                except Exception:  # noqa: BLE001
                    sic = None
            weit[cik] = {"securityIds": e["securityIds"], "sic": sic, **({"weitere": e["weitere"]} if e.get("weitere") else {})}
        (out / "index-breit.json").write_text(json.dumps({"schemaVersion": VERSION, "zusaetzlich": len(nur_breit), "issuers": weit}, separators=(",", ":")), encoding="utf-8")
        index = {c: v for c, v in index.items() if c not in nur_breit}
        failures = [f for f in failures if f["cik"] not in nur_breit]
        ciks = [c for c in ciks if c not in nur_breit]
    summary = {"schemaVersion": VERSION, "policy": POLICY_ORIGINAL, "requested": len(ciks), "written": len(index),
               "failures": len(failures), "failureKinds": sorted({f["error"] for f in failures}),
               "sicFromSubmissions": len(missing), "sicMissing": sum(1 for v in index.values() if not v["sic"])}
    (out / "index.json").write_text(json.dumps({**summary, "issuers": index}, separators=(",", ":")), encoding="utf-8")
    print(json.dumps(summary))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
