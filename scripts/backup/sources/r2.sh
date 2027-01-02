# shellcheck shell=bash
# Quelle: S3-kompatibler Objektspeicher (Cloudflare R2), je Praefix ein Snapshot.
#
# VU_R2_ENDPOINT, VU_R2_BUCKET, VU_R2_ACCESS_KEY_ID, VU_R2_SECRET_ACCESS_KEY
#   Token mit "Object Read only", beschraenkt auf diesen Bucket. Nie den Schreib-
#   schluessel der Datenlaeufe verwenden.
# VU_R2_PREFIXES_TIER1  taeglich, nicht neu erzeugbar. Form name=praefix/
# VU_R2_PREFIXES_TIER2  nur mit --tier2 (neu erzeugbar, gross)
# VU_R2_PREFIXES_IGNORE bewusst nicht gesichert (abgeleitet, neu erzeugbar). Form praefix/
#
# Abdeckung (jeder Lauf, nur lesend): listet die Praefixe im Bucket (bis 3 Ebenen) und meldet
# jeden, der weder gesichert noch bewusst ausgenommen ist (Quelle r2-coverage, Status warn).
# So faellt ein neuer Datenbestand des Projekts auf, bevor er ungesichert verloren gehen kann.
#
# Ablauf je Praefix: rclone copy (nur lesend) in ein lokales Verzeichnis, Manifest
# (Dateien, Bytes, SHA-256), Vergleich mit dem letzten Manifest, restic backup,
# Verzeichnis loeschen (Plattenplatz). Objekte, die nach dem Listing entstehen,
# landen im naechsten Lauf.

r2_env() {
  export RCLONE_CONFIG_VUR2_TYPE=s3
  export RCLONE_CONFIG_VUR2_PROVIDER="${VU_R2_PROVIDER:-Cloudflare}"
  export RCLONE_CONFIG_VUR2_ENDPOINT="$VU_R2_ENDPOINT"
  export RCLONE_CONFIG_VUR2_ACCESS_KEY_ID="$VU_R2_ACCESS_KEY_ID"
  export RCLONE_CONFIG_VUR2_SECRET_ACCESS_KEY="$VU_R2_SECRET_ACCESS_KEY"
  export RCLONE_CONFIG_VUR2_REGION="${VU_R2_REGION:-auto}"
  export RCLONE_CONFIG_VUR2_NO_CHECK_BUCKET=true
  VU_SECRET_VARS="$VU_SECRET_VARS RCLONE_CONFIG_VUR2_SECRET_ACCESS_KEY RCLONE_CONFIG_VUR2_ACCESS_KEY_ID"; export VU_SECRET_VARS
}

backup_r2_prefix() {
  local name="$1" prefix="$2"
  local source="r2-$name" dir="$VU_WORK/r2/$name" manifest="$VU_WORK/manifests/r2-$name.json"
  VU_SOURCE="$source"
  rm -rf "$dir"; mkdir -p "$dir" "$VU_WORK/manifests"

  if ! retry rclone copy "vur2:$VU_R2_BUCKET/$prefix" "$dir" --fast-list --checkers 16 --transfers 16 \
        --retries 3 --low-level-retries 10 --stats 0 2> >(redact >&2); then
    record "$source" failed "Lesen aus dem Objektspeicher fehlgeschlagen (Rechte? Netz?)"; rm -rf "$dir"; return 1
  fi
  # Listing getrennt: so faellt ein unvollstaendiger Download auf.
  local listed
  listed=$(rclone lsf -R --files-only --fast-list "vur2:$VU_R2_BUCKET/$prefix" 2>/dev/null | wc -l || echo -1)
  python3 "$VU_BACKUP_ROOT/lib/manifest.py" dir "$dir" > "$manifest"
  python3 - "$manifest" "$listed" <<'PY'
import json, sys
m = json.load(open(sys.argv[1])); m["listedObjects"] = int(sys.argv[2]); json.dump(m, open(sys.argv[1], "w"), indent=2)
PY
  local drift summary
  drift=$(compare_with_previous "$source" "$manifest")
  summary=$(restic_backup_source "$source" "$dir" "$manifest" "$VU_WORK/r2/$name.sha256") \
    || { record "$source" failed "restic backup fehlgeschlagen"; rm -rf "$dir"; return 1; }

  local status=ok msg="Praefix gesichert" files
  files=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["files"])' "$manifest")
  if [ "$listed" -ge 0 ] && [ "$files" -lt "$listed" ]; then status=warn; msg="$files von $listed Objekten gesichert"; fi
  if [ "$(drift_has_findings "$drift")" = yes ]; then status=warn; msg="Praefix deutlich geschrumpft, bitte pruefen"; fi
  record "$source" "$status" "$msg" "$(python3 -c 'import json,sys; print(json.dumps({"summary": json.loads(sys.argv[1]), "manifest": json.load(open(sys.argv[2])), "drift": json.loads(sys.argv[3])}))' "$summary" "$manifest" "$drift")"
  rm -rf "$dir"
}

r2_coverage() {
  VU_SOURCE=r2-coverage
  local out
  out=$(python3 - "$VU_R2_BUCKET" "${VU_R2_PREFIXES_TIER1:-} ${VU_R2_PREFIXES_TIER2:-}" "${VU_R2_PREFIXES_IGNORE:-}" <<'PY'
import json, subprocess, sys
bucket, tiers, ignore = sys.argv[1], sys.argv[2].split(), sys.argv[3].split()
known = [e.split("=", 1)[1] if "=" in e else e for e in tiers] + ignore
known = [k if k.endswith("/") else k + "/" for k in known if k]

def lsf(path, dirs):
    flag = "--dirs-only" if dirs else "--files-only"
    p = subprocess.run(["rclone", "lsf", flag, f"vur2:{bucket}/{path}"], capture_output=True, text=True)
    if p.returncode != 0:
        raise SystemExit(json.dumps({"error": "Listing fehlgeschlagen"}))
    return [l for l in p.stdout.splitlines() if l]

uncovered, checked = [], 0
def walk(path, depth):
    global checked
    for d in lsf(path, True):
        cand = path + d
        checked += 1
        if any(cand.startswith(k) for k in known):
            continue                                   # gesichert oder bewusst ausgenommen
        if depth < 3 and any(k.startswith(cand) for k in known):
            walk(cand, depth + 1)                      # teilweise konfiguriert: eine Ebene tiefer
        else:
            uncovered.append(cand)
    if path and not any(path.startswith(k) for k in known) and lsf(path, False):
        uncovered.append(path + "(Dateien)")
walk("", 1)
if lsf("", False):
    uncovered.append("(Dateien im Wurzelverzeichnis)")
print(json.dumps({"checked": checked, "uncovered": sorted(uncovered)}))
PY
) || { record r2-coverage warn "Abdeckung nicht pruefbar (Listing fehlgeschlagen)"; return 0; }
  local n
  n=$(python3 -c 'import json,sys; print(len(json.loads(sys.argv[1])["uncovered"]))' "$out")
  if [ "$n" -gt 0 ]; then
    record r2-coverage warn "$n neue Praefixe nicht gesichert: $(python3 -c 'import json,sys; print(" ".join(json.loads(sys.argv[1])["uncovered"]))' "$out"). In VU_R2_PREFIXES_TIER1/TIER2 aufnehmen oder in VU_R2_PREFIXES_IGNORE begruenden." "{\"coverage\": $out}"
  else
    record r2-coverage ok "alle Praefixe gesichert oder bewusst ausgenommen" "{\"coverage\": $out}"
  fi
}

backup_r2() {
  require_env VU_R2_ENDPOINT VU_R2_BUCKET VU_R2_ACCESS_KEY_ID VU_R2_SECRET_ACCESS_KEY \
    || { record r2 failed "Zugangsdaten fuer den Objektspeicher fehlen"; return 1; }
  r2_env
  local rc=0 entry list="${VU_R2_PREFIXES_TIER1:-}"
  [ "${VU_TIER2:-false}" = true ] && list="$list ${VU_R2_PREFIXES_TIER2:-}"
  for entry in $list; do
    backup_r2_prefix "${entry%%=*}" "${entry#*=}" || rc=1
  done
  r2_coverage
  return "$rc"
}
