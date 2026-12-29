#!/bin/sh
# Set WASI_SDK_PATH to a WASI SDK installation if the native clang lacks wasm.
set -eu
cd "$(dirname "$0")"
build_native() {
    BLOOD_CPU="${BLOOD_CPU:-native}" blood build matching.main --release --opt 3 --lto thin -o engine
}
build_web() (
    unset BLOOD_CPU
    if [ -n "${WASI_SDK_PATH:-}" ]; then
        export BLOOD_CC="$WASI_SDK_PATH/bin/clang"
        export BLOOD_WASM_LD="$WASI_SDK_PATH/bin/wasm-ld"
    fi
    blood build matching --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --lto thin -o engine.wasm
)
case "${1:-all}" in
    native) build_native ;;
    web|wasm) build_web ;;
    all) build_native; build_web ;;
    *) echo 'Usage: ./build.sh [all|native|wasm]' >&2; exit 2 ;;
esac
