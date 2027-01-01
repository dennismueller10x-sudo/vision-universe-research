#!/usr/bin/env bash
# Vorschau ohne Ton: Kontaktbogen einzelner Zeiten. Im Arbeitsordner aufrufen (composition.html, timing, data.json, assets/).
# Aufruf: blick.sh "<zeiten in s>" <spalten> <breite px> <timing.json> <ziel.jpg>
set -euo pipefail
Q="$(cd "$(dirname "$0")" && pwd)"; read -ra L <<<"$1"; TJ=${4:-t.json}; Z=${5:-blick.jpg}; D=$(mktemp -d); n=$(( (${#L[@]}+3)/4 ))
for k in 0 1 2 3; do o=$(printf "%s," "${L[@]:$((k*n)):$n}"); [ "$o" = , ] || node "$Q/render.mjs" out="$D" timing="$TJ" data=data.json ovl=0 times="${o%,}" >/dev/null & done; wait
F=(); for x in "${L[@]}"; do F+=("$D/t$(python3 -I -c "print(str(float('$x')).removesuffix('.0').replace('.','_'))").png"); done
montage "${F[@]}" -tile "$2x" -geometry "$3x+4+4" "$Z"; rm -rf "$D"
