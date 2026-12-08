#!/bin/sh
# Integration tests for the API: compiles the Worker and runs it in Node against an in-memory SQLite (node:sqlite, Node 22+) behind a tiny D1 stand-in.
# Needs `npm install` in worker/ first. Run:  sh test/run.sh   (from worker/)
cd "$(dirname "$0")" || exit 1
rm -rf .out && ../node_modules/.bin/tsc -p tsconfig.json >/dev/null 2>&1   # type errors don't matter here; `npm run check` is the type check
echo '{"type":"commonjs"}' > .out/package.json   # the worker package is "type":"module"; the compiled test copy is CommonJS
[ -f .out/index.js ] || { echo "compile failed"; exit 1; }
ln -sfn ../node_modules node_modules
node --no-warnings managed.test.cjs && node --no-warnings blocks.test.cjs && node --no-warnings reset.test.cjs && node --no-warnings account.test.cjs && node --no-warnings security.test.cjs
