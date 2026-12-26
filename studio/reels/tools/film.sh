#!/usr/bin/env bash
# Komplettes Reel rendern: Bilder (4 Prozesse), Effekte, Musik, Mischung, Lautheit, MP4. Im Arbeitsordner aufrufen.
# Aufruf: film.sh <timing.json> <vo.wav|-> <sfx.py der Vorlage|-> <music.mp3> <out.mp4>      "-" als Stimme: nur Musik (Story)
set -euo pipefail
Q="$(cd "$(dirname "$0")" && pwd)"; TJ=$1; FR=fr_$(basename "$TJ" .json); rm -rf "$FR"; mkdir -p "$FR"
D=$(python3 -I -c "import json,sys;print(json.load(open(sys.argv[1]))['TOTAL'])" "$TJ"); N=$(python3 -I -c "print(round($D*30))"); P=4; pids=()
for k in $(seq 0 $((P-1))); do node "$Q/render.mjs" out="$FR" timing="$TJ" data=data.json ovl=0 i0=$((N*k/P)) i1=$((N*(k+1)/P)) > "r$k.log" 2>&1 & pids+=($!); done
for p in "${pids[@]}"; do wait "$p"; done
ffmpeg -v error -y -ss 15.6 -t "$D" -i "$4" -ar 48000 -ac 2 mus.wav
if [ "$2" = - ]; then ffmpeg -v error -y -i mus.wav -af "afade=t=in:d=0.05,afade=t=out:st=$(python3 -I -c "print($D-.7)"):d=0.7" mixraw.wav
else python3 -I "$3" "$TJ" sfx.wav; python3 -I "$Q/mix_adv.py" "$TJ" "$2" sfx.wav mus.wav mixraw.wav; fi
bash "$Q/finalize_audio.sh" mixraw.wav mix.wav
bash "$Q/compose.sh" a "$FR" mix.wav "$5" "$TJ"
