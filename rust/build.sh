#!/usr/bin/env bash
# One matching engine powers the native CLI and the import-free wasm module.
set -euo pipefail
cd "$(dirname "$0")"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}"
build_native() {
    RUSTFLAGS="-C target-cpu=${RUST_CPU:-native}" cargo build --locked --release --bin engine
    cp "$CARGO_TARGET_DIR/release/engine" engine
}
build_wasm() {
    local target=wasm32-unknown-unknown
    RUSTFLAGS="-C target-feature=+simd128" cargo build --locked --release --lib --target "$target"
    cp "$CARGO_TARGET_DIR/$target/release/bloodsport_rust.wasm" engine.wasm
}
case "${1:-all}" in
    native) build_native ;;
    wasm|web) build_wasm ;;
    all) build_native; build_wasm ;;
    *) echo 'Usage: ./build.sh [all|native|wasm]' >&2; exit 2 ;;
esac
