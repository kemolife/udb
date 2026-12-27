#!/bin/sh
# Runs Rust tests; MySQL tests use the local test DB from dev/docker (docker compose up -d there)
set -e
cd "$(dirname "$0")/.."
if [ -f dev/docker/.env ]; then
  set -a
  . ./dev/docker/.env
  set +a
  export ROWLINE_TEST_MYSQL="127.0.0.1:13306:${DB_USER}:${DB_PASSWORD}:shop"
  export ROWLINE_TEST_POSTGRES="127.0.0.1:15432:${DB_USER}:${DB_PASSWORD}:shop"
fi
cd src-tauri
cargo test --lib "$@"
