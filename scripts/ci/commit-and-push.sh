#!/usr/bin/env bash
# Ergebnis eines Laufs in den Zweig bringen - oder laut scheitern.
#
# Liegt als Skript vor, weil es ZWEIMAL gebraucht wird. Der dritte
# Produktivlauf (34712221410) hat die Coverage erfolgreich gemessen und
# das Ergebnis trotzdem verloren: der naechste, optionale Schritt hat
# den Runner umgebracht, und der Commit stand dahinter. Was teuer
# erkauft und nicht wiederherstellbar ist, wird committet, BEVOR etwas
# Optionales laeuft.
#
# Aufruf: commit-and-push.sh "<Commit-Nachricht>" <pfad> [pfad ...]
set -euo pipefail

nachricht="$1"
shift

git config user.name "vision-universe-bot"
git config user.email "actions@users.noreply.github.com"
git add "$@"

if git diff --cached --quiet; then
  echo "Nichts geaendert."
  exit 0
fi

git commit -m "$nachricht"
basis="$(git rev-parse HEAD~1)"

# NEUBAU NACH DEM REBASE (Steuerung 28.11.2026, Vertrag RB in core/tests/rebase-regenerate.test.mjs).
# Lauf 46115731784 (SEC-Tageslauf, 28.11.) startete 06:15 auf dem alten Produktuniversum, baute die Universums-
# Indizes und Abdeckungs-Aggregate daraus und schob sie um 06:29 - ueber die Umfangsfolgen des Eignungslaufs von
# 06:25 (6.001 statt 5.996). "Laufergebnis gewinnt" ist fuer abgeleitete Dateien falsch, wenn sich ihre Eingaben
# auf dem Zweig geaendert haben. Wie in push-with-retry.sh nennt der Aufrufer deshalb
#   PUSH_REGENERATE_PATHS="quant/data/universe/ quant/data/fundamentals/"
#   PUSH_REGENERATE="<die Erzeuger der Umfangsfolge>"
# Hat sich der Zweig seit dem Checkout bewegt, laufen nach dem Rebase die Erzeuger auf dem zusammengefuehrten Baum,
# und ihr Ergebnis geht in den eigenen Commit. Eigene Messungen (z. B. die Emittenten-Scherben) bleiben, denn die
# Erzeuger leiten nur aus ihnen ab. Scheitert der Neubau, wird NICHTS geschoben.
read -r -a NEU_ERZEUGBAR <<< "${PUSH_REGENERATE_PATHS:-}"
NEUBAU="${PUSH_REGENERATE:-}"
if [ "${#NEU_ERZEUGBAR[@]}" -gt 0 ] && [ -z "$NEUBAU" ]; then
  echo "::error::PUSH_REGENERATE_PATHS ohne PUSH_REGENERATE: kein Erzeuger fuer den Neubau genannt."
  exit 1
fi
neu_erzeugen() {
  [ -n "$NEUBAU" ] || return 0
  if [ "$(git rev-parse HEAD~1)" = "$basis" ]; then return 0; fi
  echo "Zweig hat sich bewegt - Neubau der abgeleiteten Pfade (${NEU_ERZEUGBAR[*]}): $NEUBAU"
  if ! bash -c "$NEUBAU"; then
    echo "::error::Neubau gescheitert - das Ergebnis dieses Laufs wird NICHT geschoben."
    return 1
  fi
  git add -A -- "${NEU_ERZEUGBAR[@]}"
  if git diff --cached --quiet; then echo "Neubau ergibt denselben Stand."; else git commit -q --amend --no-edit; echo "Neubau in den eigenen Commit uebernommen."; fi
  basis="$(git rev-parse HEAD~1)"
  return 0
}

# Vier Versuche, und DANACH ein Fehler.
#
# Die erste Fassung brach nach dem vierten Versuch einfach aus der
# Schleife - der Schritt meldete Erfolg, und das Ergebnis eines
# mehrstuendigen Laufs war weg, ohne dass irgendwo etwas rot wurde.
# Zwischen Checkout und Push koennen Stunden liegen; dass der Zweig
# sich bewegt hat, ist der Normalfall und kein Ausnahmezustand.
# Deshalb vor jedem Versuch rebasen.
# EIN KONFLIKT BEIM REBASE IST KEIN "|| true".
#
# Lauf 34749245361 hat genau das gezeigt: der Rebase blieb in einem
# Konflikt stehen, das "|| true" schluckte ihn, der Push schob nichts
# (HEAD stand auf dem Upstream), und der ZWEITE Aufruf dieses Skripts
# committete den halb rebasten Arbeitsbaum - mitsamt Konfliktmarkern
# in zwei JSON-Dateien, die danach nicht mehr parsbar waren.
#
# Die Dateien, die dieses Skript committet, sind Laufergebnisse:
# gemessen, generiert, reproduzierbar. Bei einem Konflikt gewinnt
# deshalb der Lauf ("theirs" im Rebase ist der eigene Commit). Danach
# wird geprueft, dass kein Marker uebrig ist - sonst Abbruch, laut.
rebase_oder_aufloesen() {
  if git pull --rebase --autostash origin "${GITHUB_REF_NAME}"; then
    return 0
  fi
  echo "Rebase-Konflikt - Laufergebnis gewinnt fuer die betroffenen Pfade."
  while [ -d "$(git rev-parse --git-path rebase-merge)" ] || [ -d "$(git rev-parse --git-path rebase-apply)" ]; do
    git diff --name-only --diff-filter=U | while IFS= read -r pfad; do
      git checkout --theirs -- "$pfad" 2>/dev/null || git rm -q -- "$pfad"
      [ -e "$pfad" ] && git add -- "$pfad"
    done
    GIT_EDITOR=true git rebase --continue || { git rebase --abort; return 1; }
  done
  if git grep -q -e '^<<<<<<< ' -e '^>>>>>>> ' HEAD -- "$@"; then
    echo "::error::Konfliktmarker nach dem Rebase. Nicht gepusht."
    return 1
  fi
  return 0
}

for i in 1 2 3 4; do
  if ! rebase_oder_aufloesen "$@"; then
    echo "::error::Rebase nicht aufloesbar. Das Ergebnis dieses Laufs ist NICHT im Zweig."
    exit 1
  fi
  if ! neu_erzeugen; then exit 1; fi
  if git push origin "HEAD:${GITHUB_REF_NAME}"; then
    echo "Gepusht nach ${GITHUB_REF_NAME}."
    exit 0
  fi
  echo "Push fehlgeschlagen, neuer Versuch in $((2**i))s"
  sleep $((2**i))
done

echo "::error::Vier Push-Versuche fehlgeschlagen. Das Ergebnis dieses Laufs ist NICHT im Zweig."
exit 1
