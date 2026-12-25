#!/bin/zsh
# Compiles features/*.fel to Rust, TypeScript and pages in docs/features.
#   --check       writes nothing and fails if a file is out of date
#   --diff [REF]  shows what the rules decide differently since REF (default: origin/main)
# Needs `fel` (https://github.com/kemolife/FEL-language) in PATH, or its path in FEL.
set -e
cd ${0:A:h}/..
if [[ $1 == --diff ]]; then
  ref=${2:-origin/main}
  old=$(mktemp -d)
  trap "rm -rf ${(q)old}" EXIT
  git rev-parse --verify --quiet "${ref}^{commit}" >/dev/null || { echo "unknown version: $ref" >&2; exit 1 }
  mkdir $old/features
  if git cat-file -e "${ref}:features" 2>/dev/null; then
    git archive "$ref" features | tar -x -C $old
  fi
  ${FEL:-fel} feature diff $old/features features
  exit
fi
for f in features/*.fel; do
  name=${${${f:t}%.feature.fel}%.words.fel}
  ${FEL:-fel} feature build $f -o src-tauri/src/features/$name.rs "$@"
  ${FEL:-fel} feature build $f -o src/features/$name.ts "$@"
  ${FEL:-fel} feature build $f -o docs/features/$name.md "$@"
done
