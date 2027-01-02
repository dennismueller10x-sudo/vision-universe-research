"""Messung: die Rohfakten hinter Umsatz und Ergebnis aus companyfacts.zip, nur lesend.

Schreibt ein verkleinertes Archiv (gleiches Format wie companyfacts, nur die Konzepte
unten, nur Meldungen ab --since) fuer den Vorher/Nachher-Vergleich einer Regelaenderung.
Aendert keinen ausgelieferten Wert.
"""
import argparse
import gzip
import json
import zipfile
from pathlib import Path

KEEP = {"us-gaap": {
    "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax",
    "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet", "SalesRevenueGoodsNet",
    "SalesRevenueServicesNet", "CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold", "CostsAndExpenses",
    "OperatingExpenses", "GrossProfit", "OperatingIncomeLoss", "NetIncomeLoss", "ProfitLoss",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
    "OperatingLeasesIncomeStatementLeaseRevenue", "OperatingLeaseLeaseIncome", "InterestAndDividendIncomeOperating",
    "PremiumsEarnedNet", "RevenuesNetOfInterestExpense", "Assets"},
    "ifrs-full": {"Revenue", "RevenueFromContractsWithCustomers", "GrossProfit", "CostOfSales",
                  "ProfitLossFromOperatingActivities", "ProfitLoss", "Assets"}}


def reduce_facts(doc, since):
    facts = {}
    for taxonomy, concepts in KEEP.items():
        for concept in concepts & set((doc.get("facts") or {}).get(taxonomy) or {}):
            node = doc["facts"][taxonomy][concept]
            units = {u: [r for r in rows if str(r.get("filed") or "") >= since] for u, rows in node["units"].items()}
            units = {u: rows for u, rows in units.items() if rows}
            if units:
                facts.setdefault(taxonomy, {})[concept] = {"units": units}
    return {"cik": doc.get("cik"), "entityName": doc.get("entityName"), "facts": facts}


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", required=True)
    parser.add_argument("--names", default="quant/data/market/security-master/company-names.json")
    parser.add_argument("--map", default="quant/data/universe/cik-map.json")
    parser.add_argument("--since", default="2024-01-01")
    parser.add_argument("--out", required=True)
    args = parser.parse_args(argv)
    rows = json.loads(Path(args.names).read_text(encoding="utf-8"))["rows"]
    known = json.loads(Path(args.map).read_text(encoding="utf-8"))["byTicker"]
    ciks = set()
    for row in rows:
        cik = row.get("cik") or (known.get(row["ticker"]) or {}).get("cik")
        if row.get("inProductUniverse") and cik:
            ciks.add(str(cik).zfill(10))
    count = 0
    with zipfile.ZipFile(args.archive) as archive, gzip.open(args.out, "wt", encoding="utf-8") as out:
        members = set(archive.namelist())
        for cik in sorted(ciks):
            member = f"CIK{cik}.json"
            if member in members:
                out.write(json.dumps(reduce_facts(json.loads(archive.read(member)), args.since), separators=(",", ":")) + "\n")
                count += 1
    print(f"{count} von {len(ciks)} Emittenten -> {args.out} ({Path(args.out).stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
