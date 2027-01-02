# shellcheck shell=bash
# Quelle: Git-Repositories als vollstaendiger Mirror (alle Branches, Tags, refs/pull/*).
#
# VU_GIT_REPOS   Leerzeichen-getrennt, Form name=https://github.com/owner/repo.git
# VU_GIT_MODE    bundle (Standard): frischer Klon von GitHub (kostenlos), hochgeladen wird
#                nur ein Git-Bundle mit den Objekten, die seit der letzten Sicherung
#                neu sind; aus dem Backup-Ziel wird nur die kleine Ref-Liste gelesen.
#                Wiederherstellung = alle Bundles der Kette in Reihenfolge + Refs des
#                gewuenschten Stands (vu-restore.sh). Quelle heisst gitb-<name>.
#                incremental: letzten Mirror aus restic zuruecklesen und nachholen.
#                Einfach wiederherzustellen, liest aber je Lauf den ganzen Mirror aus
#                dem Ziel (Egress-Kosten bei B2 ab ~3x gespeicherter Menge je Monat).
#                fresh: frischer Klon als Mirror; jeder serverseitige Repack bei
#                GitHub erzeugt einen neuen Voll-Upload.
# VU_GITHUB_TOKEN  optional (privates Repo); nur Leserecht. Wird per Umgebung an git
#                gegeben und nie in .git/config geschrieben.

git_auth_env() {
  # Kopfzeile nur fuer github.com und nur im Prozess-Environment, nicht in argv/config.
  if [ -n "${VU_GITHUB_TOKEN:-}" ]; then
    local basic
    basic=$(printf 'x-access-token:%s' "$VU_GITHUB_TOKEN" | base64 -w0)
    export GIT_CONFIG_COUNT=1
    export GIT_CONFIG_KEY_0="http.https://github.com/.extraheader"
    export GIT_CONFIG_VALUE_0="Authorization: Basic $basic"
    VU_SECRET_VARS="$VU_SECRET_VARS GIT_CONFIG_VALUE_0"; export VU_SECRET_VARS
  fi
  export GIT_TERMINAL_PROMPT=0
}

backup_git_one() {
  local name="$1" url="$2"
  local source="git-$name" dir="$VU_WORK/git/$name.git"
  local manifest="$VU_WORK/manifests/$source.json"
  VU_SOURCE="$source"
  mkdir -p "$VU_WORK/git" "$VU_WORK/manifests"
  rm -rf "$dir"

  local previous=""
  if [ "${VU_GIT_MODE:-bundle}" = "incremental" ]; then
    previous=$(latest_snapshot_id "$source")
    if [ -n "$previous" ]; then
      log "Mirror aus Snapshot $previous zuruecklesen"
      if ! retry restic restore "$previous" --target / --include "$dir" 2> >(redact >&2) >/dev/null; then
        log "Zuruecklesen fehlgeschlagen, falle auf frischen Klon zurueck"
        rm -rf "$dir"; previous=""
      fi
    fi
  fi

  if [ -d "$dir" ]; then
    git -C "$dir" remote set-url origin "$url"
    retry git -C "$dir" fetch --quiet --prune --no-auto-gc origin '+refs/*:refs/*' 2> >(redact >&2) \
      || { record "$source" failed "git fetch fehlgeschlagen"; return 1; }
  else
    retry git clone --quiet --mirror "$url" "$dir" 2> >(redact >&2) \
      || { record "$source" failed "git clone fehlgeschlagen"; return 1; }
  fi
  git -C "$dir" config gc.auto 0
  git -C "$dir" config fetch.writeCommitGraph false

  if ! git -C "$dir" fsck --connectivity-only --no-progress >/dev/null 2> >(redact >&2); then
    record "$source" failed "git fsck meldet fehlende Objekte"; return 1
  fi

  # Vollstaendigkeit: lokale Refs gegen den Server.
  local remote_refs local_refs
  remote_refs=$(git ls-remote "$url" 2>/dev/null | awk '$2 != "HEAD" && $2 !~ /\^\{\}$/' | wc -l || true)
  local_refs=$(git -C "$dir" for-each-ref | wc -l)
  git -C "$dir" for-each-ref --format='%(objectname) %(refname)' > "$VU_WORK/manifests/$source.refs"
  python3 "$VU_BACKUP_ROOT/lib/manifest.py" git "$dir" "$remote_refs" "$local_refs" > "$manifest"

  local drift summary
  drift=$(compare_with_previous "$source" "$manifest")
  summary=$(restic_backup_source "$source" "$dir" "$manifest" "$VU_WORK/manifests/$source.refs") \
    || { record "$source" failed "restic backup fehlgeschlagen"; return 1; }

  local status=ok msg="Mirror gesichert"
  if [ "$(drift_has_findings "$drift")" = yes ]; then status=warn; msg="Quelle deutlich geschrumpft, bitte pruefen"; fi
  if [ "$remote_refs" -gt 0 ] && [ "$local_refs" -lt "$remote_refs" ]; then
    status=warn; msg="lokal $local_refs Refs, Server $remote_refs (Push waehrend der Sicherung?)"
  fi
  record "$source" "$status" "$msg" "$(python3 -c 'import json,sys; m=json.load(open(sys.argv[1])); s=json.loads(sys.argv[2]); print(json.dumps({"summary": s, "manifest": m, "incrementalFrom": sys.argv[3] or None, "drift": json.loads(sys.argv[4])}))' "$manifest" "$summary" "$previous" "$drift")"
}

# Bundle-Kette: je Lauf ein Bundle mit den neuen Objekten.
#   $VU_WORK/gitb/<name>/<run>-full|inc.bundle   nur das NEUE Bundle dieses Laufs
#   $VU_WORK/gitb/<name>/refs.txt                alle Refs dieses Stands (sha refname)
#   $VU_WORK/gitb/<name>/chain.txt               alle Bundles der Kette in Reihenfolge (sha256 datei)
#   $VU_WORK/gitb/<name>/manifest.json
# Erwartete Mirror-Groesse in KB ohne Klon: VU_GIT_EXPECTED_GB, sonst GitHub-API ("size", KB), sonst 0.
git_expected_kb() {
  local url="${1%.git}"
  if [ -n "${VU_GIT_EXPECTED_GB:-}" ]; then echo $(( VU_GIT_EXPECTED_GB * 1048576 )); return; fi
  case "$url" in
    https://github.com/*/*)
      python3 - "${VU_GITHUB_API:-https://api.github.com}/repos/${url#https://github.com/}" <<'PY' 2>/dev/null || echo 0
import json, os, sys, urllib.request
h = {"Accept": "application/vnd.github+json"}
t = os.environ.get("VU_GITHUB_TOKEN")
if t:
    h["Authorization"] = "Bearer " + t
print(int(json.load(urllib.request.urlopen(urllib.request.Request(sys.argv[1], headers=h), timeout=30)).get("size", 0)))
PY
      ;;
    *) echo 0 ;;
  esac
}

# auto: Bundle-Modus, wenn der Mirror (letztes Manifest bzw. Schaetzung + 15 % + Reserve) auf die Platte
# passt, sonst Streaming. Ausgabe: bundle|stream
git_pick_mode() {
  local name="$1" url="$2" prev exp=0 m
  prev=$(latest_snapshot_id "gitb-$name")
  if [ -n "$prev" ] && m=$(restic dump "$prev" "$VU_WORK/gitb/$name/manifest.json" 2>/dev/null); then
    exp=$(printf '%s' "$m" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(int(d.get("bytes",0)/1024) if d.get("mode")!="stream" else -1)' 2>/dev/null || echo 0)
  fi
  [ "$exp" = -1 ] || [ "$exp" = 0 ] && exp=$(git_expected_kb "$url")
  mkdir -p "$VU_WORK"
  if [ "$(vu_free_kb "$VU_WORK")" -ge $(( exp * 115 / 100 + ${VU_GIT_RESERVE_GB:-4} * 1048576 )) ]; then echo bundle; else echo stream; fi
}

backup_git_bundle_one() {
  local name="$1" url="$2"
  local source="gitb-$name" mirror="$VU_WORK/git/$name.git" dir="$VU_WORK/gitb/$name"
  local manifest="$dir/manifest.json"
  VU_SOURCE="$source"
  rm -rf "$mirror" "$dir"; mkdir -p "$VU_WORK/git" "$dir"
  vu_disk_trace "$source:start"

  # Platz vor dem Klon pruefen: letzte Mirror-Groesse (Manifest) + Wachstum + Reserve
  local prev reserve_kb expected_kb=0 free_kb
  prev=$(latest_snapshot_id "$source")
  reserve_kb=$(( ${VU_GIT_RESERVE_GB:-4} * 1048576 ))
  if [ -n "$prev" ] && restic dump "$prev" "$manifest" > "$VU_WORK/gitb-$name.prev-manifest" 2>/dev/null; then
    expected_kb=$(python3 -c 'import json,sys; print(int(json.load(open(sys.argv[1])).get("bytes", 0) / 1024 * (1 + int(sys.argv[2]) / 100)))' \
      "$VU_WORK/gitb-$name.prev-manifest" "${VU_GIT_GROWTH_PCT:-15}" 2>/dev/null || echo 0)
  else
    expected_kb=$(git_expected_kb "$url")
  fi
  free_kb=$(vu_free_kb "$VU_WORK")
  if [ "$free_kb" -lt $(( expected_kb + reserve_kb )) ]; then
    record "$source" failed "zu wenig Speicher: frei $(gb "$free_kb") GB, benoetigt $(gb $(( expected_kb + reserve_kb ))) GB (Mirror ~$(gb "$expected_kb") GB + Reserve); nichts geladen"
    rm -rf "$dir"; return 1
  fi

  # Klon mit Wiederholung, aber nicht bei voller Platte (jeder Versuch laedt den ganzen Mirror)
  local delays n=0 err="$VU_WORK/gitb-$name.clone.err"
  read -r -a delays <<< "${VU_RETRY_DELAYS:-5 20 60}"
  until git clone --quiet --mirror "$url" "$mirror" 2> >(tee "$err" | redact >&2); do
    rm -rf "$mirror"
    if grep -qi 'No space left on device' "$err" 2>/dev/null; then
      record "$source" failed "git clone: Speicher erschoepft (Mirror groesser als der freie Platz); VU_GIT_MODE=stream oder auto verwenden"; rm -rf "$dir"; return 1
    fi
    if [ "$n" -ge "${#delays[@]}" ]; then record "$source" failed "git clone fehlgeschlagen"; rm -rf "$dir"; return 1; fi
    log "Klon-Versuch $((n + 1)) fehlgeschlagen, neuer Versuch in ${delays[$n]} s"; sleep "${delays[$n]}"; n=$((n + 1))
  done
  git -C "$mirror" config gc.auto 0
  vu_disk_trace "$source:cloned"
  git -C "$mirror" fsck --connectivity-only --no-progress >/dev/null 2>&1 \
    || { record "$source" failed "git fsck meldet fehlende Objekte"; rm -rf "$mirror" "$dir"; return 1; }
  git -C "$mirror" for-each-ref --format='%(objectname) %(refname)' > "$dir/refs.txt"
  free_kb=$(vu_free_kb "$VU_WORK")
  if [ "$free_kb" -lt "$reserve_kb" ]; then
    record "$source" failed "zu wenig Speicher nach dem Klon: frei $(gb "$free_kb") GB, Reserve $(gb "$reserve_kb") GB"
    rm -rf "$mirror" "$dir"; return 1
  fi
  local headroom_kb=$free_kb

  local full=false
  if [ -n "$prev" ] && restic dump "$prev" "$dir/chain.txt" > "$VU_WORK/gitb-$name.prev-chain" 2>/dev/null \
       && restic dump "$prev" "$dir/refs.txt" > "$VU_WORK/gitb-$name.prev-refs" 2>/dev/null \
       && [ -s "$VU_WORK/gitb-$name.prev-chain" ] && [ "${VU_GIT_FULL:-false}" != true ]; then
    cp "$VU_WORK/gitb-$name.prev-chain" "$dir/chain.txt"
  else
    full=true; : > "$dir/chain.txt"
  fi

  local bundle="" kind=inc layout=bundle sum="" pack
  [ "$full" = true ] && kind=full
  bundle="$dir/$VU_RUN_TAG-$kind.bundle"
  if [ "$full" = true ] && [ "${VU_GIT_SPLIT:-true}" = true ] && pack=$(gitb_single_pack "$mirror"); then
    # Voll-Bundle ohne zweite Kopie: Kopf + Hardlink auf das Pack des Klons
    sum=$(gitb_write_split "$mirror" "$pack" "$bundle") \
      || { record "$source" failed "geteiltes Voll-Bundle fehlerhaft"; rm -rf "$mirror" "$dir"; return 1; }
    layout=split
  elif [ "$full" = true ]; then
    local mirror_kb
    mirror_kb=$(du -sk "$mirror" | cut -f1)
    if [ "$(vu_free_kb "$VU_WORK")" -lt $(( mirror_kb + reserve_kb )) ]; then
      record "$source" failed "Mirror hat nicht genau ein Pack; klassisches Voll-Bundle braucht $(gb $(( mirror_kb + reserve_kb ))) GB, frei $(gb "$(vu_free_kb "$VU_WORK")") GB"
      rm -rf "$mirror" "$dir"; return 1
    fi
    git -C "$mirror" bundle create "$bundle" --all 2> >(redact >&2) >/dev/null \
      || { record "$source" failed "Voll-Bundle fehlgeschlagen"; rm -rf "$mirror" "$dir"; return 1; }
  else
    # Ausschliessen, was der letzte Stand schon hatte (nur Objekte, die im frischen Klon noch existieren).
    awk '{print $1}' "$VU_WORK/gitb-$name.prev-refs" | sort -u | while read -r sha; do
      git -C "$mirror" cat-file -e "$sha^{commit}" 2>/dev/null && echo "^$sha"
    done > "$VU_WORK/gitb-$name.exclude"
    if ! git -C "$mirror" bundle create "$bundle" --all --stdin < "$VU_WORK/gitb-$name.exclude" > "$VU_WORK/gitb-$name.bundle.log" 2>&1; then
      if grep -q 'empty bundle' "$VU_WORK/gitb-$name.bundle.log"; then bundle=""   # keine neuen Objekte, nur Refs
      else record "$source" failed "Bundle fehlgeschlagen"; rm -rf "$mirror" "$dir"; return 1; fi
    fi
  fi
  vu_disk_trace "$source:bundled"
  local bundle_bytes=0 final
  if [ -n "$bundle" ] && [ "$layout" = bundle ]; then
    git -C "$mirror" bundle verify "$bundle" >/dev/null 2>&1 || { record "$source" failed "Bundle-Pruefung fehlgeschlagen"; rm -rf "$mirror" "$dir"; return 1; }
    sum=$(sha256sum "$bundle" | cut -c1-64)
    bundle_bytes=$(stat -c %s "$bundle")
    # Eindeutiger Name (Zeit + Inhalt): zwei Laeufe in derselben Minute duerfen sich nicht ueberschreiben.
    final="$dir/$(date -u +%Y%m%dT%H%M%SZ)-$kind-${sum:0:12}.bundle"
    mv "$bundle" "$final"; bundle="$final"
  elif [ "$layout" = split ]; then
    bundle_bytes=$(( $(stat -c %s "$bundle.head") + $(stat -c %s "$bundle.pack") ))
    final="$dir/$(date -u +%Y%m%dT%H%M%SZ)-$kind-${sum:0:12}.bundle"
    mv "$bundle.head" "$final.head"; mv "$bundle.pack" "$final.pack"; bundle="$final"
  fi
  [ -n "$bundle" ] && echo "$sum  $(basename "$bundle")" >> "$dir/chain.txt"

  local remote_refs local_refs
  remote_refs=$(git ls-remote "$url" 2>/dev/null | awk '$2 != "HEAD" && $2 !~ /\^\{\}$/' | wc -l || true)
  local_refs=$(wc -l < "$dir/refs.txt")
  python3 "$VU_BACKUP_ROOT/lib/manifest.py" git "$mirror" "$remote_refs" "$local_refs" > "$manifest"
  python3 - "$manifest" "$kind" "$bundle_bytes" "$(wc -l < "$dir/chain.txt")" "$layout" "$headroom_kb" "${bundle:+x}" <<'PY'
import json, sys
m = json.load(open(sys.argv[1]))
m.update(mode="bundle", bundleKind=sys.argv[2] if sys.argv[7] else "none", bundleBytes=int(sys.argv[3] or 0),
         chainLength=int(sys.argv[4]), bundleLayout=sys.argv[5], freeAfterCloneBytes=int(sys.argv[6]) * 1024)
json.dump(m, open(sys.argv[1], "w"), indent=2)
PY
  # Mirror weg; das Pack bleibt ueber den Hardlink im Sicherungsverzeichnis erhalten
  rm -rf "$mirror"
  vu_disk_trace "$source:mirror-removed"

  local drift summary
  drift=$(compare_with_previous "$source" "$manifest")
  # Tag "chain": jeder Snapshot der Kette wird fuer die Wiederherstellung spaeterer Staende gebraucht
  # und darf von der Aufbewahrungsregel nicht entfernt werden (vu-maintain.sh: --keep-tag chain).
  summary=$(VU_SNAPSHOT_EXTRA_TAGS=chain restic_backup_source "$source" "$dir") || { record "$source" failed "restic backup fehlgeschlagen"; rm -rf "$dir"; return 1; }
  vu_disk_trace "$source:stored"
  local status=ok msg="Bundle ($kind) gesichert"
  [ "$layout" = split ] && msg="Voll-Bundle gesichert (Pack ohne Kopie uebernommen)"
  [ -z "$bundle" ] && msg="keine neuen Objekte, Refs gesichert"
  if [ "$(drift_has_findings "$drift")" = yes ]; then status=warn; msg="Quelle deutlich geschrumpft, bitte pruefen"; fi
  if [ "$remote_refs" -gt 0 ] && [ "$local_refs" -lt "$remote_refs" ]; then
    status=warn; msg="lokal $local_refs Refs, Server $remote_refs (Push waehrend der Sicherung?)"
  fi
  if [ "$status" = ok ] && [ "$headroom_kb" -lt $(( ${VU_GIT_WARN_GB:-8} * 1048576 )) ]; then
    status=warn; msg="$msg; Speicher knapp: nach dem Klon nur $(gb "$headroom_kb") GB frei"
  fi
  record "$source" "$status" "$msg" "$(python3 -c 'import json,sys; print(json.dumps({"summary": json.loads(sys.argv[1]), "manifest": json.load(open(sys.argv[2])), "drift": json.loads(sys.argv[3])}))' "$summary" "$manifest" "$drift")"
  [ "${VU_GIT_KEEP_DIR:-false}" = true ] || rm -rf "$dir"   # behalten nur fuer die Runner-Probe
}

# Streaming-Modus (VU_GIT_MODE=stream): fuer Repositories, deren Mirror nicht auf die Platte passt.
# Kein lokaler Klon: lib/git_stream.py holt die Refs und fordert beim Server ein Pack an, das nur
# die Objekte seit dem letzten gesicherten Stand enthaelt (erster Lauf: alles). Das Bundle (Kopf +
# Pack) laeuft direkt in restic (--stdin) und liegt nie auf der Platte. Dieselbe Kette gitb-<name>
# wie im Bundle-Modus: Wiederherstellung und Kettenpruefung bleiben gleich.
# Pruefung beim Sichern: Pack-Kopf, SHA-1-Pruefsumme ueber das ganze Pack (Trailer des Servers),
# SHA-256 des Bundles in chain.txt. Jedes Objekt (index-pack, fsck) prueft die Wiederherstellung.
backup_git_stream_one() {
  local name="$1" url="$2"
  local source="gitb-$name" dir="$VU_WORK/gitb/$name"
  local manifest="$dir/manifest.json"
  VU_SOURCE="$source"
  rm -rf "$dir"; mkdir -p "$dir"
  url="${url%.git}"

  if ! retry python3 "$VU_BACKUP_ROOT/lib/git_stream.py" ls-refs "$url" "$dir/refs.txt" "$dir/peeled.txt" > /dev/null 2> >(redact >&2); then
    record "$source" failed "Refs nicht abrufbar"; rm -rf "$dir"; return 1
  fi
  local prev full=false
  prev=$(latest_snapshot_id "$source")
  : > "$VU_WORK/gitb-$name.haves"
  if [ -n "$prev" ] && restic dump "$prev" "$dir/chain.txt" > "$VU_WORK/gitb-$name.prev-chain" 2>/dev/null \
       && [ -s "$VU_WORK/gitb-$name.prev-chain" ] && [ "${VU_GIT_FULL:-false}" != true ]; then
    cp "$VU_WORK/gitb-$name.prev-chain" "$dir/chain.txt"
    # Voraussetzungen: Commits des letzten Stands (peeled.txt; aeltere Staende aus dem Bundle-Modus: refs.txt)
    restic dump "$prev" "$dir/refs.txt" > "$VU_WORK/gitb-$name.prev-refs" 2>/dev/null
    restic dump "$prev" "$dir/peeled.txt" > "$VU_WORK/gitb-$name.prev-peeled" 2>/dev/null \
      || cp "$VU_WORK/gitb-$name.prev-refs" "$VU_WORK/gitb-$name.prev-peeled"
    awk '{print $1}' "$VU_WORK/gitb-$name.prev-peeled" | sort -u > "$VU_WORK/gitb-$name.haves"
  else
    full=true; : > "$dir/chain.txt"
  fi
  local kind=inc bname="" st="$VU_WORK/gitb-$name.stream.json" summary="" snap="" rc
  [ "$full" = true ] && kind=full
  # Nichts Neues, wenn jeder Ref-Stand schon zum letzten Stand gehoert
  if [ "$full" = false ] && [ -z "$(awk '{print $1}' "$dir/refs.txt" | sort -u \
        | comm -23 - <(cat "$VU_WORK/gitb-$name.prev-refs" "$VU_WORK/gitb-$name.prev-peeled" 2>/dev/null | awk '{print $1}' | sort -u))" ]; then
    kind=none
  else
    bname="$(date -u +%Y%m%dT%H%M%SZ)-$kind-$(head -c 6 /dev/urandom | od -An -tx1 | tr -d ' \n').bundle"
    vu_disk_trace "$source:stream-start"
    summary=$(set -o pipefail
      python3 "$VU_BACKUP_ROOT/lib/git_stream.py" bundle "$url" "$dir/refs.txt" "$VU_WORK/gitb-$name.haves" "$st" 2> >(redact >&2) \
        | VU_SNAPSHOT_EXTRA_TAGS="chain part" restic_backup_source "$source" --stdin --stdin-filename "$dir/$bname"); rc=$?
    snap=$(python3 -c 'import json,sys; print(json.loads(sys.argv[1] or "{}").get("snapshot_id") or "")' "$summary" 2>/dev/null)
    if [ "$rc" -ne 0 ] || ! python3 -c 'import json,sys; sys.exit(0 if json.load(open(sys.argv[1])).get("trailerOk") else 1)' "$st" 2>/dev/null; then
      # Halber Stand: Snapshot vergessen (nur verborgen; Object Lock haelt die Daten), Kette unveraendert
      [ -n "$snap" ] && restic forget "$snap" >/dev/null 2>&1
      record "$source" failed "Bundle-Strom unvollstaendig oder Pruefsumme falsch; Kette unveraendert"; rm -rf "$dir"; return 1
    fi
    echo "$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["sha256"])' "$st")  $bname" >> "$dir/chain.txt"
  fi
  python3 - "$manifest" "$kind" "$st" "$(wc -l < "$dir/chain.txt")" "$(wc -l < "$dir/refs.txt")" "$(wc -l < "$dir/refs.txt")" <<'PY'
import json, os, sys, time
path, kind, st, chain, refs, remote = sys.argv[1:7]
s = json.load(open(st)) if kind != "none" and os.path.exists(st) else {}
json.dump({"kind": "git", "mode": "stream", "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
           "refs": int(refs), "remoteRefs": int(remote), "bundleKind": kind, "bundleBytes": s.get("bytes", 0),
           "objects": s.get("objects", 0), "chainLength": int(chain), "bundleLayout": "stream"}, open(path, "w"), indent=2)
PY
  local drift
  drift=$(compare_with_previous "$source" "$manifest")
  summary=$(VU_SNAPSHOT_EXTRA_TAGS=chain restic_backup_source "$source" "$dir") || { record "$source" failed "restic backup fehlgeschlagen (Kettenstand)"; rm -rf "$dir"; return 1; }
  local status=ok msg="Bundle ($kind) gestreamt, ohne lokalen Klon"
  [ "$kind" = none ] && msg="keine neuen Objekte, Refs gesichert"
  if [ "$(drift_has_findings "$drift")" = yes ]; then status=warn; msg="Quelle deutlich geschrumpft (Refs), bitte pruefen"; fi
  record "$source" "$status" "$msg" "$(python3 -c 'import json,sys; print(json.dumps({"summary": json.loads(sys.argv[1]), "manifest": json.load(open(sys.argv[2])), "drift": json.loads(sys.argv[3])}))' "$summary" "$manifest" "$drift")"
  [ "${VU_GIT_KEEP_DIR:-false}" = true ] || rm -rf "$dir"
}

backup_git() {
  git_auth_env
  local rc=0 entry
  for entry in ${VU_GIT_REPOS:-}; do
    local mode="${VU_GIT_MODE:-bundle}"
    [ "$mode" = auto ] && { mode=$(git_pick_mode "${entry%%=*}" "${entry#*=}"); log "Git ${entry%%=*}: Modus $mode (auto)"; }
    if [ "$mode" = stream ]; then
      backup_git_stream_one "${entry%%=*}" "${entry#*=}" || rc=1
    elif [ "$mode" = bundle ]; then
      backup_git_bundle_one "${entry%%=*}" "${entry#*=}" || rc=1
    else
      backup_git_one "${entry%%=*}" "${entry#*=}" || rc=1
    fi
  done
  return "$rc"
}
