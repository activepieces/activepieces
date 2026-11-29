#!/usr/bin/env bash
set -euo pipefail

: "${BUCKET:?BUCKET is required}"
: "${ENDPOINT:?ENDPOINT is required}"

KEY="releases/releases.json"
NOTES_PATH="docs/install/reference/releases"
FEED_SCRIPT="${RELEASE_FEED_SCRIPT:-tools/scripts/release-feed.ts}"
FEED_FILE="${FEED_FILE:-releases.json}"
MAX_ATTEMPTS="${MAX_ATTEMPTS:-5}"
WORK_DIR="${WORK_DIR:-${RUNNER_TEMP:-/tmp}/release-feed}"
RETRY_DELAY="${RETRY_DELAY:-3}"
MIN_AWS_CLI="2.22.5"

mkdir -p "$WORK_DIR"

AWS_CLI_VERSION="$(aws --version 2>&1 | sed -n 's|^aws-cli/\([0-9][0-9.]*\).*|\1|p')"
if [ -z "$AWS_CLI_VERSION" ] || [ "$(printf '%s\n%s\n' "$MIN_AWS_CLI" "$AWS_CLI_VERSION" | sort -V | head -1)" != "$MIN_AWS_CLI" ]; then
  echo "::error::put-object --if-match needs AWS CLI $MIN_AWS_CLI or newer, found '$(aws --version 2>&1)'."
  exit 1
fi

for ATTEMPT in $(seq 1 "$MAX_ATTEMPTS"); do
  NOTES_ROOT="$WORK_DIR/notes-$ATTEMPT"
  PUBLISHED="$WORK_DIR/published-$ATTEMPT.json"
  MERGED="$WORK_DIR/merged-$ATTEMPT.json"
  mkdir -p "$NOTES_ROOT/$NOTES_PATH"
  git fetch --no-tags --depth=1 origin main
  git archive FETCH_HEAD "$NOTES_PATH" | tar -x -C "$NOTES_ROOT"

  if ETAG="$(aws s3api get-object --bucket "$BUCKET" --key "$KEY" --endpoint-url "$ENDPOINT" --query ETag --output text "$PUBLISHED" 2> "$WORK_DIR/get.err")"; then
    CONDITION=(--if-match "$ETAG")
    echo "Attempt $ATTEMPT: read the published feed at ETag $ETAG."
  elif grep -qE 'NoSuchKey|\(404\)|Not Found' "$WORK_DIR/get.err"; then
    echo '[]' > "$PUBLISHED"
    CONDITION=(--if-none-match '*')
    echo "Attempt $ATTEMPT: no published feed yet, creating it."
  else
    cat "$WORK_DIR/get.err"
    exit 1
  fi

  bun "$FEED_SCRIPT" merge --file "$FEED_FILE" --cdn "$PUBLISHED" --notes-dir "$NOTES_ROOT/$NOTES_PATH" --out "$MERGED"

  if aws s3api put-object \
    --bucket "$BUCKET" \
    --key "$KEY" \
    --endpoint-url "$ENDPOINT" \
    --body "$MERGED" \
    --content-type "application/json" \
    --cache-control "max-age=300" \
    --acl public-read \
    "${CONDITION[@]}" > /dev/null 2> "$WORK_DIR/put.err"; then
    cp "$MERGED" "$WORK_DIR/uploaded.json"
    echo "Attempt $ATTEMPT: published."
    exit 0
  fi

  if grep -qE 'PreconditionFailed|\(412\)' "$WORK_DIR/put.err"; then
    echo "Attempt $ATTEMPT: another publish changed the feed after it was read (412), reading it again."
    sleep "$RETRY_DELAY"
    continue
  fi
  cat "$WORK_DIR/put.err"
  exit 1
done

echo "::error::The release feed changed under every one of $MAX_ATTEMPTS attempts, nothing was published."
exit 1
