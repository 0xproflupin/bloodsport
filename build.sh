#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bash rust/build.sh
bash blood/build.sh
node --input-type=module - <<'EOF'
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const version=(name)=>execFileSync(name,['--version'],{encoding:'utf8'}).split('\n')[0];
writeFileSync('toolchains.json',JSON.stringify({
  rust:version('rustc'),blood:version('blood'),clang:version(process.env.BLOOD_CC||'clang'),
  wasmClang:version(process.env.WASI_SDK_PATH?process.env.WASI_SDK_PATH+'/bin/clang':process.env.BLOOD_CC||'clang'),
  bloodCPU:process.env.BLOOD_CPU||'native',rustCPU:process.env.RUST_CPU||'native'
},null,2)+'\n');
EOF
node pack.js
