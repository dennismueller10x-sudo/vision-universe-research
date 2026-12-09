#!/usr/bin/env bash
# Prueft, ob die Gruppe pages-production frei ist von Dispatch-Laeufen (Recovery, Refresh-Re-Dispatch), bevor eine Sitzung einen PR mergt,
# der pages-release ausloest (Pfade ausserhalb der Ignorierliste in .github/workflows/pages-release.yml). Warum (Steuerung 23.11.2026):
# die Gruppe hat EINEN Wartesteckplatz, ein neuer wartender Lauf verdraengt den wartenden; 05:42:29 UTC verdraengte ein Merge-Push den
# Re-Dispatch von 05:41:50 nach 40 s (Company-Intelligence-Recovery). Ein Lauf mit Ereignis workflow_dispatch, der WARTET (queued, waiting, pending),
# belegt den Wartesteckplatz und blockiert. Ein LAUFENDER Dispatch (in_progress) blockiert nicht mehr (24.11.2026, Steuerung): er kann nicht
# verdraengt werden, ein Merge-Push wird hoechstens der wartende Lauf, den ein neuerer Dispatch (Recovery, Refresh, Notfall) ersetzt.
# Ausnahme seit 29.11.2026 (Steuerung): ein laufender Dispatch mit Marker "Pages-Release-Marker: refresh" (die Auslieferung eines Refresh-Takts) blockiert
# doch: Der Merge von #2494 (28.11. 22:11 UTC) mitten in der Auslieferung des Takts 21:17 brach diesen Dispatch (22:12:29) und den Push-Lauf ab.
# BOERSENFENSTER: Die Merge-Sperre Mo-Fr 13:30-21:00 UTC (Steuerung 23.11.2026) ist seit 09.12.2026 aufgehoben (Owner: bremst die Entwicklung).
# Den Schutz der Intraday-Auslieferung leistet pages-release selbst (AUFSCHUB im Fenster, Sammelrelease 21:30 UTC).
# BASIS-PRUEFUNG (Steuerung 29.11.2026, Anlass PG-1 auf main nach #2493): Mit --pr gilt zuerst: Hat main seit der Basis des PR-Heads (merge-base)
# Vertrags- oder Testdateien geaendert (core/registry/**, core/tests/**, **/tests/**, .github/workflows/**, scripts/ci/**), endet das Skript mit
# Exit 1 "Branch von main aktualisieren und Gate neu abwarten": die PR-CI lief dann gegen einen aelteren Vertrag als den, der nach dem Merge gilt
# (kein Merge-Queue). Reine Datencommits auf main loesen das nicht aus. Gilt auch ausserhalb des Boersenfensters und ohne pages-release-Bezug.
# Aufruf: scripts/ci/pages-frei.sh [--pr <nummer>] [max-minuten-warten, Standard 0]   (braucht gh, node; GH_REPO oder git-Remote)
# Exit 0 = frei (mergen), 1 = belegt (nicht mergen, spaeter wieder fragen), 2 = Fehler (API nicht lesbar: nie als frei werten).
# Nur REST und eine Abfrage je Takt (30 s), wie wait-gate.sh. Testhilfen: PAGES_FREI_SLEEP.
set -uo pipefail
pr=""; if [ "${1:-}" = "--pr" ]; then pr="${2:?PR-Nummer nach --pr}"; shift 2; fi
max="${1:-0}"; SLEEP="${PAGES_FREI_SLEEP:-sleep}"
HIER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Basis-Pruefung: nur mit --pr (ohne PR gibt es keinen Head). API-Fehler: Exit 2, nie als frei werten.
if [ -n "$pr" ]; then
  if ! kopf="$(gh api "repos/{owner}/{repo}/pulls/$pr" --jq '.head.sha' 2>/dev/null)" || [ -z "$kopf" ]; then echo "pages-frei: Kopf von PR $pr nicht lesbar" >&2; exit 2; fi
  if ! basis="$(gh api "repos/{owner}/{repo}/compare/main...$kopf" --jq '.merge_base_commit.sha' 2>/dev/null)" || [ -z "$basis" ]; then echo "pages-frei: Basis von PR $pr nicht lesbar" >&2; exit 2; fi
  if ! neu="$(gh api --paginate "repos/{owner}/{repo}/compare/$basis...main?per_page=100" --jq '.files[]?|.filename, (.previous_filename // empty)' 2>/dev/null)"; then echo "pages-frei: Aenderungen auf main seit der Basis nicht lesbar" >&2; exit 2; fi
  vertraege="$(printf '%s\n' "$neu" | while IFS= read -r d; do case "$d" in core/registry/*|core/tests/*|*/tests/*|tests/*|.github/workflows/*|scripts/ci/*) printf '%s\n' "$d";; esac; done)"
  if [ -n "$vertraege" ]; then
    echo "Branch von main aktualisieren und Gate neu abwarten: main hat seit der Basis von PR $pr ($(printf '%.10s' "$basis")) Vertrags- oder Testdateien geaendert: $(printf '%s\n' "$vertraege" | head -3 | tr '\n' ' ')($(printf '%s\n' "$vertraege" | wc -l | tr -d ' ') Dateien)" >&2; exit 1
  fi
fi

# Boersenfenster: aufgehoben (Steuerung 09.12.2026). Mergen ist rund um die Uhr erlaubt. Das Fenster gilt nur noch in pages-release selbst:
# Mo-Fr 13:30-21:30 UTC liefert ein push auf main dort keinen Voll-Release (AUFSCHUB), der Schnellweg liefert nur Intraday-Dateien, der Rest geht
# im Sammelrelease um 21:30 UTC raus (intraday-fastpath.mjs imFenster). Die Merge-Sperre hier war seit diesem Sicherheitsnetz (23.11.) doppelt.
end=$(( $(date +%s) + max * 60 )); fehler=0
while :; do
  if out="$(gh api "repos/{owner}/{repo}/actions/workflows/pages-release.yml/runs?event=workflow_dispatch&per_page=30" 2>/dev/null)"; then
    fehler=0
    # Geister-Lauf (08.12.2026): GitHub legte am 07.12. 19:20 UTC einen Dispatch an, der nie einen Job bekam und sich nicht abbrechen laesst
    # ("Cannot cancel a workflow run that has not been queued yet"); er stand ueber 10 h auf queued und blockierte jeden Merge. Ein echter
    # Dispatch startet nach Minuten: ein Lauf, der seit mehr als 6 h nur queued ist, haelt keinen Steckplatz und blockiert nicht.
    belegt="$(printf '%s' "$out" | jq -r --argjson jetzt "$(date +%s)" '[.workflow_runs[]|select(.status != "completed" and (.status != "in_progress" or ((.head_commit.message // .display_title // "") | startswith("Pages-Release-Marker: refresh"))))|select(.status != "queued" or ($jetzt - (.created_at | fromdateiso8601)) < 21600)|"\(.id) \(.status) seit \(.created_at)"]|join("; ")' 2>/dev/null)"
    rc=$?
    if [ $rc -eq 0 ]; then
      if [ -z "$belegt" ]; then echo "pages-production frei (kein Dispatch-Lauf offen)"; exit 0; fi
      echo "pages-production belegt durch Dispatch: $belegt" >&2
      [ "$(date +%s)" -ge "$end" ] && exit 1
    else fehler=$((fehler + 1)); fi
  else fehler=$((fehler + 1)); fi
  if [ "$fehler" -ge 3 ]; then echo "pages-frei: API nicht lesbar" >&2; exit 2; fi
  [ "$fehler" -eq 0 ] || echo "pages-frei: Abruf fehlgeschlagen ($fehler)" >&2
  [ "$(date +%s)" -ge "$end" ] && { [ "$fehler" -gt 0 ] && exit 2; exit 1; }
  "$SLEEP" 30
done
