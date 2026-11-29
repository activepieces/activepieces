#!/usr/bin/env bash
set -euo pipefail

: "${BUCKET:?BUCKET is required}"
: "${ENDPOINT:?ENDPOINT is required}"
: "${AWS_ACCESS_KEY_ID:?AWS_ACCESS_KEY_ID is required}"
: "${AWS_SECRET_ACCESS_KEY:?AWS_SECRET_ACCESS_KEY is required}"

METHOD="$1"
KEY="$2"
OUT="$3"
shift 3

HOST="${ENDPOINT#*://}"
HOST="${HOST%%/*}"

printf 'user = "%s:%s"\n' "$AWS_ACCESS_KEY_ID" "$AWS_SECRET_ACCESS_KEY" \
  | curl --config - \
    --silent \
    --show-error \
    --max-time 60 \
    --aws-sigv4 "aws:amz:us-east-1:s3" \
    --request "$METHOD" \
    --output "$OUT" \
    --dump-header "$OUT.headers" \
    --write-out '%{http_code}' \
    "$@" \
    "https://$HOST/$BUCKET/$KEY" || true
