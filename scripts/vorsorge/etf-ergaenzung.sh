#!/usr/bin/env bash
# Vorsorge · ETF-Ergaenzung: Luecken des letzten Datenlaufs ausserhalb von GitHub Actions erheben und nach
# data/etf-ergaenzung schreiben (Erklaerung in scripts/vorsorge/etf-ergaenzung.mjs). Laeuft woechentlich in einer
# geplanten Claude-Sitzung vor dem Datenlauf (Samstag 01:17 UTC). Braucht gh (angemeldet), node 22, pdftotext.
#   scripts/vorsorge/etf-ergaenzung.sh [--ohne vanguard,fidelity]   # Emittenten auslassen, die gerade sperren
set -euo pipefail
cd "$(dirname "$0")/../.."
REPO="${GITHUB_REPOSITORY:-dennismueller10x-sudo/vision-universe-research}"
OHNE=""; [ "${1:-}" = "--ohne" ] && OHNE="${2:-}"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT

# Nur der Vollauf (umfang=voll) hat Emittentendaten; die werktaeglichen Kurslaeufe dazwischen haben keine.
RUN=""
for id in $(gh api "repos/$REPO/actions/workflows/vorsorge-etf-welt.yml/runs?branch=main&status=success&per_page=15" --jq '.workflow_runs[].id'); do
  if [ -n "$(gh api "repos/$REPO/actions/runs/$id/artifacts" --jq '.artifacts[] | select(.name=="etf-welt-emittenten" and (.expired|not)) | .id')" ]; then RUN="$id"; break; fi
done
[ -n "$RUN" ] || { echo "Kein Vollauf mit Emittentendaten (Aufbewahrung 9 Tage)" >&2; exit 1; }
echo "Letzter Datenlauf: $RUN"
for name in etf-welt-universum etf-welt-emittenten; do
  id=$(gh api "repos/$REPO/actions/runs/$RUN/artifacts" --jq ".artifacts[] | select(.name==\"$name\") | .id")
  gh api "repos/$REPO/actions/artifacts/$id/zip" > "$W/$name.zip"
  mkdir -p "$W/$name"; unzip -q -o "$W/$name.zip" -d "$W/$name"; rm "$W/$name.zip"
done

node scripts/vorsorge/etf-ergaenzung.mjs ziele --universe "$W/etf-welt-universum/universe.json" --lauf "$W/etf-welt-emittenten" --out "$W/ziele.txt"
ISSUERS=$(node -e 'Promise.all([import("./scripts/vorsorge/lib/issuers.mjs"), import("./scripts/vorsorge/lib/issuers-extra.mjs")]).then(([a, b]) => { const ohne = (process.argv[1] || "").split(",").filter(Boolean); console.log(Object.keys({ ...a.ADAPTERS, ...b.EXTRA_ADAPTERS }).filter((x) => !ohne.includes(x)).join(",")); })' "$OHNE")
node scripts/vorsorge/etf-collector.mjs --scope all --universe "$W/etf-welt-universum/universe.json" --issuers "$ISSUERS" \
  --isins "$(cat "$W/ziele.txt")" --private "$W/neu" --report "$W/bericht.json"
node scripts/vorsorge/etf-ergaenzung.mjs filtern --lauf "$W/etf-welt-emittenten" --neu "$W/neu" --out "$W/out"
# Positionslisten hinter der Zielgruppen-Abfrage (UBS, L&G, First Trust; Owner-Freigabe 23.12.2026, Deutschland/Privatanleger)
node scripts/vorsorge/bestaende-zielgruppe.mjs --universe "$W/etf-welt-universum/universe.json" --out "$W/out" || echo "Zielgruppen-Bestaende: Fehler, Ergaenzung ohne sie"

# Neuer Commit oben auf dem Zweig (data/* erlaubt kein Force-Push); die Dateien ersetzen den alten Stand ganz.
URL=$(git remote get-url origin)
git clone -q --depth 1 --branch data/etf-ergaenzung "$URL" "$W/zweig" 2>/dev/null || { mkdir -p "$W/zweig"; git -C "$W/zweig" init -q -b ergaenzung; }
find "$W/zweig" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -r "$W/out/." "$W/zweig/"
git -C "$W/zweig" -c user.name="vision-universe-bot" -c user.email="noreply@visionuniverse.de" add -A
git -C "$W/zweig" -c user.name="vision-universe-bot" -c user.email="noreply@visionuniverse.de" commit -q -m "ETF-Ergaenzung $(date -u +%F) (Datenlauf $RUN)"
for i in 1 2 3 4; do git -C "$W/zweig" push -q "$URL" HEAD:refs/heads/data/etf-ergaenzung && break; sleep $((i * 4)); done
echo "data/etf-ergaenzung geschrieben"
