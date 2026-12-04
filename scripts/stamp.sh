#!/bin/sh
# Record the commit being measured, for CI machines that get the tree without .git.
# Usage: sh scripts/stamp.sh && drun -- sh scripts/ci.sh
cd "$(dirname "$0")/.." || exit 1
state=clean
[ -z "$(git status --porcelain -- . ':!.commit' ':!numbers.json')" ] || state=dirty
echo "$(git rev-parse HEAD) $state" > .commit
cat .commit
