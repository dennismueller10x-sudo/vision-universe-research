#!/usr/bin/env python3
"""Quellen ausgeschiedener Emittenten stilllegen (Erzeuger, Folgeglied der Umfangsfolge; Steuerung 30.11.2026).

Anlass: Nach drei Eignungslaeufen (#2351, #2480, #2549) standen verifizierte Quellen von Emittenten, die das Produktuniversum
verlassen hatten, noch in company-intelligence/config/sources.json; test_coverage_cost war auf main rot, bis ein Mensch sie
stilllegte. Jetzt ruft security-master-eligibility.yml (Schritt "Umfangsfolgen", nach build-company-master) dieses Skript im
selben Lauf auf, damit main nie in diesen Halbstand geraet.

Regel: Jede Quelle mit verified=true, deren companyId nicht mehr im Produktuniversum steht (model.load_universe, dieselbe
Definition wie der Test), bekommt active=false, verified=false und retiredReason. Nichts wird geloescht. Bereits stillgelegte
Quellen bleiben unveraendert (idempotent). Kein Abruf, keine Eignungsentscheidung, nur Folge.

  --check   nur melden (Exit 1, wenn etwas stillzulegen waere)
  --apply   schreiben
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from company_intelligence.model import load_universe  # noqa: E402

SOURCES = 'company-intelligence/config/sources.json'
REASON = 'ISSUER_LEFT_PRODUCT_UNIVERSE:universe-follow'


def retire(sources, universe, reason=REASON):
    """Gibt die Zahl stillgelegter Quellen und die betroffenen Emittenten (nur IDs, sortiert) zurueck; aendert `sources` in place."""
    changed, issuers = 0, set()
    for source in sources:
        if source.get('verified') is True and source.get('companyId') not in universe:
            source['active'] = False
            source['verified'] = False
            source['retiredReason'] = reason
            changed += 1
            issuers.add(source.get('companyId'))
    return changed, sorted(i for i in issuers if i)


def main(argv=None, root=None):
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--apply', action='store_true')
    args = parser.parse_args(argv)
    root = Path(root) if root else Path(__file__).resolve().parents[2]
    path = root / SOURCES
    raw = path.read_text(encoding='utf-8')
    sources = json.loads(raw)
    changed, issuers = retire(sources, load_universe(root))
    print(f'RETIRE_EXITED_SOURCES sources={changed} issuers={len(issuers)}')
    if not changed:
        return 0
    if args.check:
        return 1
    path.write_text(json.dumps(sources, indent=2, ensure_ascii=False) + ('\n' if raw.endswith('\n') else ''), encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(main())
