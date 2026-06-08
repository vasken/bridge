#!/bin/sh
set -eu

BEN_PORT="${BEN_PORT:-8085}"
BEN_HOST="${BEN_HOST:-127.0.0.1}"
PORT="${PORT:-3000}"

cd /opt/ben/src

python3 gameapi.py \
  --host "$BEN_HOST" \
  --port "$BEN_PORT" \
  --allowed-hosts "localhost,127.0.0.1" &
BEN_PID="$!"

cleanup() {
  kill "$BEN_PID" 2>/dev/null || true
}
trap cleanup INT TERM EXIT

for i in $(seq 1 60); do
  if curl -fsS "http://${BEN_HOST}:${BEN_PORT}/bids?ctx=" >/dev/null 2>&1; then
    break
  fi
  if ! kill -0 "$BEN_PID" 2>/dev/null; then
    wait "$BEN_PID"
    exit 1
  fi
  if [ "$i" -eq 60 ]; then
    echo "BEN did not become ready" >&2
    exit 1
  fi
  sleep 1
done

cd /app
BEN_API_URL="http://${BEN_HOST}:${BEN_PORT}" PORT="$PORT" node server.js
