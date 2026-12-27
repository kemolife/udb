#!/bin/sh
# Compiles features/*.fel to Rust, TypeScript and pages in docs/features.
#   --check       writes nothing and fails if a file is out of date
#   --diff [REF]  shows what the rules decide differently since REF (default: origin/main)
# Needs `fel` (https://github.com/kemolife/FEL-language) in PATH, or its path in FEL.
set -eu
cd "$(dirname "$0")/.."
fel=${FEL:-fel}

if [ "${1:-}" = --diff ]; then
  ref=${2:-origin/main}
  git rev-parse --verify --quiet "$ref^{commit}" >/dev/null || { echo "unknown version: $ref" >&2; exit 1; }
  old=$(mktemp -d)
  trap 'rm -rf "$old"' EXIT
  mkdir "$old/features"
  if git cat-file -e "$ref:features" 2>/dev/null; then
    git archive -o "$old/features.tar" "$ref" features
    tar -xf "$old/features.tar" -C "$old"
  fi
  "$fel" feature diff "$old/features" features
  exit
fi

for file in features/*.fel; do
  name=$(basename "$file")
  name=${name%.feature.fel}
  name=${name%.words.fel}
  # the side of the app that asks these rules
  case $name in
    ai_system_data) sides=rust ;;
    filter_value | table_editing) sides=typescript ;;
    *) sides="rust typescript" ;;
  esac
  for side in $sides page; do
    case $side in
      rust) out=src-tauri/src/features/$name.rs ;;
      typescript) out=src/features/$name.ts ;;
      page) out=docs/features/$name.md ;;
    esac
    "$fel" feature build "$file" -o "$out" "$@"
  done
done
