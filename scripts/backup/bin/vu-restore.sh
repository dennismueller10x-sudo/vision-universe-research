#!/usr/bin/env bash
# vu-restore: Wiederherstellen aus dem Backup-Repository. Schreibt nie in Produktion,
# ausser ein Unterbefehl bekommt ausdruecklich ein Ziel UND --yes.
#
#   vu-restore.sh list                                  Snapshots je Quelle
#   vu-restore.sh drill <leeres-verzeichnis>            Restore-Probe aller Quellen + Pruefung
#   vu-restore.sh get <quelle> <leeres-verzeichnis> [snapshot]
#                                                       eine Quelle zuruecklesen (Standard: latest)
#   vu-restore.sh git-branch <mirror.git> <branch> <ausgabe.bundle>
#                                                       einzelnen Branch als Bundle (Szenario A)
#   vu-restore.sh git-push <mirror.git> <neue-remote-url> --yes [--with-pull-refs]
#                                                       Mirror in ein NEUES Repository schieben
#   vu-restore.sh r2-upload <dir> <rclone-ziel> --yes [--last muster]
#                                                       Dateien in einen NEUEN Bucket; Dateien,
#                                                       die auf muster passen (Pointer), zuletzt
set -uo pipefail
VU_BACKUP_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$VU_BACKUP_ROOT/lib/common.sh"
cmd="${1:-}"; shift || true

need_empty_dir() {
  [ -n "${1:-}" ] || die "Zielverzeichnis fehlt"
  mkdir -p "$1"
  [ -z "$(ls -A "$1")" ] || die "Zielverzeichnis $1 ist nicht leer"
}

restore_source() {   # quelle ziel [snapshot]
  local src="$1" target="$2" snap="${3:-}"
  [ -n "$snap" ] || snap=$(latest_snapshot_id "$src")
  [ -n "$snap" ] || { log "keine Sicherung fuer $src"; return 1; }
  case "$src" in gitb-*) restore_gitb "$src" "$target" "$snap"; return ;; esac
  restic restore "$snap" --target "$target" --verify 2> >(redact >&2) >/dev/null || return 1
  echo "$snap"
}

# Bundle-Kette: alle Snapshots der Quelle bis einschliesslich des Ziel-Snapshots in
# zeitlicher Reihenfolge zuruecklesen, Pruefsummen gegen chain.txt, Bundles in
# Reihenfolge einspielen, dann die Refs des Ziel-Stands setzen. Ergebnis: Mirror unter
# <ziel>$VU_WORK/git/<name>.git (wie im Mirror-Modus).
restore_gitb() {
  local src="$1" target="$2" snap="$3" name="${1#gitb-}" id
  local stage="$target/.stage" ids
  ids=$(restic snapshots --json --host "$VU_HOST" --tag "src:$src" | python3 -c '
import json, sys
snaps = sorted(json.load(sys.stdin) or [], key=lambda s: s["time"])
want = sys.argv[1]
out = []
for s in snaps:
    out.append(s["short_id"])
    if s["short_id"] == want or s["id"].startswith(want):
        print(" ".join(out)); break
' "$snap")
  [ -n "$ids" ] || { log "Snapshot $snap nicht in der Kette von $src"; return 1; }
  local d="$stage$VU_WORK/gitb/$name" m="$target$VU_WORK/git/$name.git" last
  # Ziel-Stand zuerst (chain.txt, refs.txt), dann aus frueheren Snapshots nur die Bundles, die in
  # dieser chain.txt stehen. Eine aeltere, abgeloeste Kette wird nicht zurueckgelesen (Platz).
  last=${ids##* }
  restic restore "$last" --target "$stage" 2> >(redact >&2) >/dev/null || return 1
  [ -s "$d/chain.txt" ] || { log "chain.txt fehlt im Stand $last"; return 1; }
  for id in $(echo "$ids" | tr ' ' '\n' | sed '$d' | tac); do
    local inc=()
    while read -r f; do [ -n "$f" ] && inc+=(--include "$VU_WORK/gitb/$name/$f"); done < <(restic ls --json "$id" "$VU_WORK/gitb/$name" 2>/dev/null | python3 -c '
import json, os, sys
need = {l.split()[1] for l in open(sys.argv[1]) if l.strip()}
have = set(os.listdir(sys.argv[2]))
for line in sys.stdin:
    try:
        n = json.loads(line)
    except ValueError:
        continue
    f = n.get("name", "")
    base = f[:-5] if f.endswith((".head", ".pack")) else f
    if n.get("type") == "file" and base in need and f not in have:
        print(f)' "$d/chain.txt" "$d")
    [ "${#inc[@]}" -gt 0 ] || continue
    restic restore "$id" --target "$stage" "${inc[@]}" 2> >(redact >&2) >/dev/null || return 1
  done
  # Pruefsummen gegen chain.txt, dann Bundles in Reihenfolge; das Voll-Pack wird verschoben, nicht kopiert
  gitb_assemble "$d" "$m" || { log "Bundle-Kette von $src nicht wiederherstellbar"; return 1; }
  mkdir -p "$target$VU_WORK/manifests"
  cp "$d/refs.txt" "$target$VU_WORK/manifests/$src.refs"
  rm -rf "$stage"
  echo "$snap"
}

# Kette pruefen, ohne sie einzuspielen (zu gross fuer die Platte): jedes Bundle aus chain.txt des
# Ziel-Stands wird aus dem Backup gestreamt und seine SHA-256 verglichen; Bundle-Kopf muss gueltig sein.
# Ausgabe: Ergebniszeile wie verify_restored.
# Summe der Bundle-Groessen einer Git-Kette in KB (nur Metadaten)
gitb_chain_kb() {
  local src="$1" name="${1#gitb-}"
  restic snapshots --json --host "$VU_HOST" --tag "src:$src" 2>/dev/null | python3 -c '
import json, subprocess, sys
path = sys.argv[1]; seen = {}
for s in json.load(sys.stdin) or []:
    out = subprocess.run(["restic", "ls", "--json", s["short_id"], path], capture_output=True, text=True).stdout
    for line in out.splitlines():
        try:
            n = json.loads(line)
        except ValueError:
            continue
        if n.get("type") == "file" and ".bundle" in n.get("name", ""):
            seen[n["name"]] = n.get("size", 0)
print(sum(seen.values()) // 1024)' "$VU_WORK/gitb/$name"
}

gitb_verify_stream() {
  local src="$1" name="${1#gitb-}" snap="$2"
  python3 - "$src" "$VU_WORK/gitb/$name" "$snap" "$VU_HOST" <<'PY'
import hashlib, json, subprocess, sys
src, path, snap, host = sys.argv[1:5]
def run(*a):
    return subprocess.run(["restic", *a], capture_output=True, text=True, check=True).stdout
snaps = sorted(json.loads(run("snapshots", "--json", "--host", host, "--tag", f"src:{src}")) or [], key=lambda s: s["time"])
chain = run("dump", snap, f"{path}/chain.txt")
where = {}
for s in snaps:
    for line in run("ls", "--json", s["short_id"], path).splitlines():
        try:
            n = json.loads(line)
        except ValueError:
            continue
        if n.get("type") == "file":
            where[n["name"]] = s["short_id"]
ok, total = 0, 0
for line in chain.splitlines():
    if not line.strip():
        continue
    sha, f = line.split()
    parts = [f] if f in where else [f + ".head", f + ".pack"]
    if not all(p in where for p in parts):
        print(f"{src} FEHLER Bundle {f} fehlt in der Kette"); sys.exit(1)
    h = hashlib.sha256(); first = b""
    for p in parts:
        proc = subprocess.Popen(["restic", "dump", where[p], f"{path}/{p}"], stdout=subprocess.PIPE)
        for block in iter(lambda: proc.stdout.read(1 << 22), b""):
            if len(first) < 16:
                first += block[:16]
            h.update(block); total += len(block)
        if proc.wait() != 0:
            print(f"{src} FEHLER Bundle {f} nicht lesbar"); sys.exit(1)
    if h.hexdigest() != sha or not first.startswith(b"# v2 git bundle"):
        print(f"{src} FEHLER Pruefsumme von {f}"); sys.exit(1)
    ok += 1
print(f"{src} OK Kette mit {ok} Bundles gestreamt geprueft ({total / 1e9:.1f} GB, Pruefsummen = chain.txt; zu gross zum Einspielen auf dieser Platte)")
PY
}

verify_restored() {  # quelle wurzel -> Zeile mit Ergebnis
  local src="$1" root="$2" base="$2$VU_WORK"
  case "$src" in
    git-*|gitb-*)
      local name="${src#gitb-}"; name="${name#git-}"
      local dir="$base/git/$name.git"
      git -C "$dir" fsck --connectivity-only --no-progress >/dev/null 2>&1 || { echo "$src FEHLER fsck"; return 1; }
      local want have
      want=$(sort "$base/manifests/$src.refs" | sha256sum | cut -c1-16)
      have=$(git -C "$dir" for-each-ref --format='%(objectname) %(refname)' | sort | sha256sum | cut -c1-16)
      [ "$want" = "$have" ] || { echo "$src FEHLER Refs weichen vom Manifest ab"; return 1; }
      # Arbeitskopie aus dem Mirror muss sich auschecken lassen
      git clone --quiet "$dir" "$root/.checkout-$name" 2>/dev/null && rm -rf "$root/.checkout-$name" \
        || { echo "$src FEHLER Klon aus Mirror"; return 1; }
      echo "$src OK $(wc -l < "$base/manifests/$src.refs") Refs, fsck und Klon in Ordnung" ;;
    r2-*)
      local name="${src#r2-}"
      (cd "$base/r2/$name" && sha256sum --quiet -c "../$name.sha256") >/dev/null 2>&1 \
        || { echo "$src FEHLER Pruefsummen"; return 1; }
      echo "$src OK $(wc -l < "$base/r2/$name.sha256") Dateien, Pruefsummen stimmen" ;;
    supabase-*)
      local dump="$base/db/db.dump"
      if command -v pg_restore >/dev/null; then
        pg_restore --list "$dump" >/dev/null 2>&1 || { echo "$src FEHLER Dump unlesbar"; return 1; }
        echo "$src OK Dump lesbar ($(pg_restore --list "$dump" | grep -c ' TABLE DATA ') Tabellen mit Daten)"
      else
        head -c 5 "$dump" | grep -q PGDMP || { echo "$src FEHLER kein pg_dump-Format"; return 1; }
        echo "$src OK Dump-Kopf gueltig (pg_restore fehlt fuer Volltest)"
      fi ;;
    *)
      local f bad=0
      while IFS= read -r -d '' f; do
        case "$f" in *.json) python3 -c 'import json,sys; json.load(open(sys.argv[1]))' "$f" 2>/dev/null || bad=$((bad+1)) ;;
                     *.jsonl) python3 -c 'import json,sys; [json.loads(l) for l in open(sys.argv[1])]' "$f" 2>/dev/null || bad=$((bad+1)) ;; esac
      done < <(find "$root" -type f \( -name '*.json' -o -name '*.jsonl' \) -print0)
      [ "$bad" -eq 0 ] || { echo "$src FEHLER $bad unlesbare JSON-Dateien"; return 1; }
      echo "$src OK JSON lesbar" ;;
  esac
}

case "$cmd" in
  list)
    restic snapshots --host "$VU_HOST" --compact 2>&1 | redact ;;
  get)
    src="${1:?quelle}"; target="${2:?ziel}"; need_empty_dir "$target"
    snap=$(restore_source "$src" "$target" "${3:-}") || die "Wiederherstellung von $src fehlgeschlagen"
    log "$src aus Snapshot $snap nach $target$VU_WORK zurueckgelesen"
    verify_restored "$src" "$target" ;;
  drill)
    target="${1:?ziel}"; need_empty_dir "$target"
    report="$target/drill-report.txt"; rc=0
    sources=$(restic snapshots --json --host "$VU_HOST" | python3 -c 'import json,sys; print(" ".join(sorted({t[4:] for s in json.load(sys.stdin) or [] for t in s.get("tags",[]) if t.startswith("src:")})))')
    for src in $sources; do
      d="$target/$src"; mkdir -p "$d"
      # Git-Kette groesser als die halbe freie Platte: gestreamt pruefen statt einspielen
      if [[ "$src" == gitb-* ]] && [ "$(gitb_chain_kb "$src")" -gt $(( $(vu_free_kb "$target") / 2 )) ]; then
        line=$(gitb_verify_stream "$src" "$(latest_snapshot_id "$src")") || rc=1
        echo "$line" | tee -a "$report"
      elif snap=$(restore_source "$src" "$d"); then
        line=$(verify_restored "$src" "$d") || rc=1
        echo "$line (Snapshot $snap)" | tee -a "$report"
      else
        echo "$src FEHLER Zuruecklesen" | tee -a "$report"; rc=1
      fi
      vu_disk_trace "drill:$src"
      # Platz: geprueftes Ergebnis gleich wieder entfernen (VU_DRILL_KEEP=true behaelt es)
      [ "${VU_DRILL_KEEP:-false}" = true ] || rm -rf "$d"
    done
    [ -n "$sources" ] || { echo "keine Snapshots" | tee -a "$report"; rc=1; }
    log "Bericht: $report"; exit "$rc" ;;
  git-branch)
    mirror="${1:?mirror}"; branch="${2:?branch}"; out="${3:?ausgabe}"
    git -C "$mirror" bundle create "$out" "refs/heads/$branch" 2>&1 | redact
    git -C "$mirror" bundle verify "$out" >/dev/null 2>&1 && log "Bundle $out geprueft. Einspielen: git fetch $out refs/heads/$branch:refs/heads/$branch" ;;
  git-push)
    mirror="${1:?mirror}"; url="${2:?neue-remote-url}"
    [ "${3:-}" = --yes ] || die "git-push schreibt in ein Remote. Erst pruefen, dann mit --yes wiederholen"
    refspecs=('+refs/heads/*:refs/heads/*' '+refs/tags/*:refs/tags/*')
    [ "${4:-}" = --with-pull-refs ] && refspecs+=('+refs/pull/*/head:refs/archive/pull/*')
    git_auth_env
    git -C "$mirror" push --quiet "$url" "${refspecs[@]}" 2>&1 | redact ;;
  r2-upload)
    dir="${1:?verzeichnis}"; dest="${2:?rclone-ziel}"
    [ "${3:-}" = --yes ] || die "r2-upload schreibt in einen Bucket. Erst pruefen, dann mit --yes wiederholen"
    last="${5:-index.json}"
    rclone copy "$dir" "$dest" --exclude "**/$last" --checksum 2>&1 | redact || exit 1
    rclone copy "$dir" "$dest" --include "**/$last" --checksum 2>&1 | redact ;;
  *) sed -n '2,20p' "$0"; exit 2 ;;
esac
