#!/usr/bin/env bash
set -euo pipefail

: "${BUCKET:?BUCKET is required}"
: "${ENDPOINT:?ENDPOINT is required}"

KEY="${FEED_KEY:-releases/releases.json}"
NOTES_REF="${NOTES_REF:-main}"
NOTES_PATH="docs/install/reference/releases"
FEED_SCRIPT="${RELEASE_FEED_SCRIPT:-tools/scripts/release-feed.ts}"
FEED_FILE="${FEED_FILE:-releases.json}"
MAX_ATTEMPTS="${MAX_ATTEMPTS:-5}"
WORK_DIR="${WORK_DIR:-${RUNNER_TEMP:-/tmp}/release-feed}"
RETRY_DELAY="${RETRY_DELAY:-3}"
S3_REQUEST="$(dirname "${BASH_SOURCE[0]}")/s3-request.sh"

mkdir -p "$WORK_DIR"

for ATTEMPT in $(seq 1 "$MAX_ATTEMPTS"); do
  NOTES_ROOT="$WORK_DIR/notes-$ATTEMPT"
  PUBLISHED="$WORK_DIR/published-$ATTEMPT.json"
  MERGED="$WORK_DIR/merged-$ATTEMPT.json"
  PUT_OUT="$WORK_DIR/put-$ATTEMPT.out"
  mkdir -p "$NOTES_ROOT/$NOTES_PATH"
  git fetch --no-tags --depth=1 origin "$NOTES_REF"
  git archive FETCH_HEAD "$NOTES_PATH" | tar -x -C "$NOTES_ROOT"

  STATUS="$(bash "$S3_REQUEST" GET "$KEY" "$PUBLISHED")"
  case "$STATUS" in
    200)
      ETAG="$(grep -i '^etag:' "$PUBLISHED.headers" | tail -1 | cut -d: -f2- | tr -d ' \r')"
      if [ -z "$ETAG" ]; then
        echo "::error::Reading $KEY returned no ETag, so it cannot be written with a compare-and-swap."
        exit 1
      fi
      CONDITION=(-H "If-Match: $ETAG")
      echo "Attempt $ATTEMPT: read the published feed at ETag $ETAG."
      ;;
    404)
      echo '[]' > "$PUBLISHED"
      CONDITION=(-H 'If-None-Match: *')
      echo "Attempt $ATTEMPT: no published feed yet, creating it."
      ;;
    *)
      echo "::error::Reading $KEY returned HTTP $STATUS."
      cat "$PUBLISHED" 2> /dev/null || true
      exit 1
      ;;
  esac

  bun "$FEED_SCRIPT" merge --file "$FEED_FILE" --cdn "$PUBLISHED" --notes-dir "$NOTES_ROOT/$NOTES_PATH" --out "$MERGED"

  STATUS="$(bash "$S3_REQUEST" PUT "$KEY" "$PUT_OUT" \
    --data-binary "@$MERGED" \
    -H 'Content-Type: application/json' \
    -H 'Cache-Control: max-age=300' \
    -H 'x-amz-acl: public-read' \
    "${CONDITION[@]}")"
  case "$STATUS" in
    200)
      cp "$MERGED" "$WORK_DIR/uploaded.json"
      echo "Attempt $ATTEMPT: published."
      exit 0
      ;;
    412)
      echo "Attempt $ATTEMPT: another publish changed the feed after it was read (412), reading it again."
      sleep "$RETRY_DELAY"
      ;;
    *)
      echo "::error::Writing $KEY returned HTTP $STATUS."
      cat "$PUT_OUT" 2> /dev/null || true
      exit 1
      ;;
  esac
done

echo "::error::The release feed changed under every one of $MAX_ATTEMPTS attempts, nothing was published."
exit 1
