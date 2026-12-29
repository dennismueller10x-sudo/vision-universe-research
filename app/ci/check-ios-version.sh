#!/usr/bin/env bash
# Bricht ab, wenn die Version niedriger ist als die zuletzt bei TestFlight hochgeladene (ios-version-min.txt, nach jedem Versionssprung anheben).
# Grund: TestFlight bietet eine niedrigere Version nicht als Update an (Build 10 vom 29.12.2026 lief als 0.1.0, installiert war 0.2.1).
# Aufruf: check-ios-version.sh <version> [<mindestversion>]
set -euo pipefail
v="${1:-}"; min="${2:-$(cat "$(dirname "$0")/ios-version-min.txt")}"
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "::error::Version \"$v\" ist ungueltig, erwartet z. B. $min"; exit 1; }
[ "$(printf '%s\n%s\n' "$min" "$v" | sort -V | head -1)" = "$min" ] || { echo "::error::Version $v ist niedriger als $min; TestFlight wuerde sie nicht als Update anbieten."; exit 1; }
echo "Version $v ist in Ordnung (mindestens $min)."
