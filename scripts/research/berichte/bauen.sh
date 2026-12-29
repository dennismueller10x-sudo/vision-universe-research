#!/usr/bin/env bash
# Gelesene und gepruefte Berichte einbauen: Karten (aktie/berichte), Firmennetz (aktie/netz), Netzdaten (belege/daten.json.gz).
# Aufruf: bauen.sh <ziel>   (<ziel> mit auswahl.json, text/, auswertung/, pruefung/, netz/sinn-aus-*.json)
set -euo pipefail
cd "$(dirname "$0")/../../.."; Z=$(realpath "$1"); T=$(mktemp -d); B=scripts/research/netz/belege
rm -rf "$Z/fertig"; node scripts/research/berichte/uebernehmen.mjs --ziel="$Z"
python3 scripts/research/berichte/nachputz.py "$Z" --schreiben
node products/aktie/producer/build-berichte.mjs --auswertung="$(ls "$Z"/fertig/*.json | paste -sd,)" --auswahl="$Z/auswahl.json" --ergaenzen
gzip -dc $B/daten.json.gz > "$T/alt.json"; gzip -dc $B/universum.json.gz > "$T/universum.json"
VU_NETZ="$Z/" python3 scripts/research/netz/werkzeug/erweitern.py bauen "$T/alt.json" "$T/neu.json"
node products/aktie/producer/build-netz.mjs --daten="$T/neu.json" --universum="$T/universum.json"
gzip -9 -n -c "$T/neu.json" > $B/daten.json.gz; rm -rf "$T"
node --test "products/aktie/tests/*.test.mjs" "scripts/research/berichte/*.test.mjs"
