#!/bin/sh
# Inject the actual matcher source into an isolated verification package.
# The engine itself has no dependencies, mutation code or test switches.
set -eu
cd "$(dirname "$0")"
sandbox=$(mktemp -d "${TMPDIR:-/tmp}/bloodsport-model.XXXXXXXX")
trap 'rm -rf "$sandbox"' EXIT
trap 'exit 1' HUP INT TERM
mkdir "$sandbox/pkg"
cp package.blood package.lock main.blood ../book.blood "$sandbox/pkg/"
export BLOOD_DB="$sandbox/store"
(
    cd "$sandbox/pkg"
    blood pkg fetch --frozen >&2
    blood check --frozen >&2
    blood lint --frozen >&2
    blood build matching.main --release --frozen -o proof >&2
    ./proof
) > "$sandbox/witness.json"
cat "$sandbox/witness.json"
cmp "$sandbox/witness.json" witness.json
