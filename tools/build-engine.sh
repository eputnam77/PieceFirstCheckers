#!/usr/bin/env bash
# Builds vendor/marcher*.js and .wasm from the pinned Marcher Engine source.
# Only needed to change the engine: the built files are committed.
#   bash tools/build-engine.sh <empty work folder>     (needs git, and Emscripten's emcc on PATH)
set -euo pipefail
COMMIT=1fa785edbe8003445163a63f00f04a4c0b77254b
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="${1:?usage: build-engine.sh <empty work folder>}"
mkdir -p "$WORK" && cd "$WORK"
git init -q . && git fetch -q --depth 1 https://github.com/Stermere/Checkers-Engine "$COMMIT" && git checkout -q -f FETCH_HEAD
# Its progress callback has a parameter named eval, which an ES module can't have. It isn't used here.
sed -i '/^EM_JS(void, wasm_on_iteration/,$d' src/engine/wasm_api.c
cat "$HERE/tools/marcher-history.c" >> src/engine/wasm_api.c
# Marcher's own flags (src/wasm/build_wasm.sh), but: an ES module, a 16 MB table
# (several workers run at once), and the two history functions exported.
FLAGS=(src/engine/board_search.c -O3 -flto --no-entry -DNDEBUG -DWASM_API=1 -DPRINT_OUTPUT=0
  -DTT_ENTRIES_LOG2=20 -DENDGAME_DB_MEM_LOAD=1 -DENDGAME_DB_NO_FILES=1
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createMarcher -sENVIRONMENT=worker,node
  -sWASM_BIGINT=1 -sFILESYSTEM=0 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=32MB -sMAXIMUM_MEMORY=256MB
  -sSTACK_SIZE=4MB -sASSERTIONS=0
  -sEXPORTED_FUNCTIONS=_wasm_search,_wasm_result_ptr,_wasm_result_fields,_wasm_perft,_wasm_nnue_eval,_wasm_nnue_simd,_pf_history_clear,_pf_history_add,_malloc,_free
  -sEXPORTED_RUNTIME_METHODS=HEAP32)
mkdir -p out
emcc "${FLAGS[@]}" -msimd128 -msse2 -o out/marcher.js & A=$!
emcc "${FLAGS[@]}" -DNNUE_NO_SIMD=1 -o out/marcher-scalar.js & B=$!
wait $A; wait $B
cp out/marcher.js out/marcher.wasm out/marcher-scalar.js out/marcher-scalar.wasm "$HERE/vendor/"
cp LICENSE "$HERE/vendor/marcher-LICENSE.txt"
# test/page.test.js checks vendor/ against these.
{ echo "# SHA-256 of the engine files in vendor/, as built by tools/build-engine.sh. Text files have LF line ends."
  echo "# $(emcc --version | head -1)"
  cd out && sha256sum --text marcher.js marcher.wasm marcher-scalar.js marcher-scalar.wasm; } > "$HERE/tools/engine.sha256"
emcc --version | head -1
