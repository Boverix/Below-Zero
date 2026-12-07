#!/bin/sh
# Syntax-check every module (ESM) without a bundler.
cd "$(dirname "$0")/.." || exit 1
fail=0
for f in js/*.js; do
  out=$(node --input-type=module --check < "$f" 2>&1) || { echo "SYNTAX ERROR in $f"; echo "$out" | head -8; fail=1; }
done
[ $fail = 0 ] && echo "all modules parse OK"
exit $fail
