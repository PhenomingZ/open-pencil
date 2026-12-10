#!/bin/sh
set -eu

LOOMARY_EDITOR_SOURCE=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
export LOOMARY_EDITOR_SOURCE
cd "$LOOMARY_EDITOR_SOURCE"
build_tmp=$(mktemp -d)
trap 'rm -rf "$build_tmp"' EXIT

# Reuse the HTML engine WASM from the pinned OpenPencil release on Vercel.
engine_archive="$build_tmp/html-engine.tgz"
curl -fsSL https://registry.npmjs.org/@open-pencil/html-engine/-/html-engine-0.18.0.tgz -o "$engine_archive"
printf '%s  %s\n' c9ecee3e09dec4113b9739ddc5de06257845656d8f9df97a9f5b1559a1561e96 "$engine_archive" | sha256sum -c -
tar -xzf "$engine_archive" -C packages/html-engine --strip-components=1 package/wasm

export VITE_OPENPENCIL_CLOUD=off VITE_LOOMARY_WORKSPACE=1
cd "$build_tmp"
npx --yes --package=bun@1.4.4 -c 'cd "$LOOMARY_EDITOR_SOURCE" && bun install --frozen-lockfile && bun run build:packages && bun run vite build'
node "$LOOMARY_EDITOR_SOURCE/vercel-output.mjs"
