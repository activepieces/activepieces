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
MISMATCH_LIMIT="${MISMATCH_LIMIT:-3}"
MISMATCHES=0
S3_REQUEST="$(dirname "${BASH_SOURCE[0]}")/s3-request.sh"
SIGNATURE_KEY="$KEY.sig"

if [ -z "${RELEASE_FEED_SIGNING_KEY:-}" ] || [ -z "${RELEASE_FEED_SIGNING_KEY_ID:-}" ]; then
  echo "::error::RELEASE_FEED_SIGNING_KEY and RELEASE_FEED_SIGNING_KEY_ID must both be set (secrets of the release-feed environment). Nothing was uploaded: the feed is never published unsigned."
  exit 1
fi

KEYS_ARGS=()
if [ -n "${RELEASE_FEED_PUBLIC_KEYS_FILE:-}" ]; then
  KEYS_ARGS=(--keys "$RELEASE_FEED_PUBLIC_KEYS_FILE")
fi

mkdir -p "$WORK_DIR"

for ATTEMPT in $(seq 1 "$MAX_ATTEMPTS"); do
  NOTES_ROOT="$WORK_DIR/notes-$ATTEMPT"
  PUBLISHED="$WORK_DIR/published-$ATTEMPT.json"
  PUBLISHED_SIGNATURE="$WORK_DIR/published-$ATTEMPT.json.sig"
  MERGED="$WORK_DIR/merged-$ATTEMPT.json"
  SIGNATURE="$WORK_DIR/merged-$ATTEMPT.json.sig"
  PUT_OUT="$WORK_DIR/put-$ATTEMPT.out"
  SIGNATURE_PUT_OUT="$WORK_DIR/put-signature-$ATTEMPT.out"
  WRITTEN="$WORK_DIR/written-$ATTEMPT.json"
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
      STATUS="$(bash "$S3_REQUEST" GET "$SIGNATURE_KEY" "$PUBLISHED_SIGNATURE")"
      case "$STATUS" in
        200) ;;
        404) rm -f "$PUBLISHED_SIGNATURE" ;;
        *)
          echo "::error::Reading $SIGNATURE_KEY returned HTTP $STATUS."
          cat "$PUBLISHED_SIGNATURE" 2> /dev/null || true
          exit 1
          ;;
      esac
      VERIFIED=0
      bun "$FEED_SCRIPT" verify --file "$PUBLISHED" --sig "$PUBLISHED_SIGNATURE" "${KEYS_ARGS[@]}" || VERIFIED=$?
      case "$VERIFIED" in
        0)
          MISMATCHES=0
          echo "Attempt $ATTEMPT: the signature of the published feed verifies."
          ;;
        3)
          MISMATCHES=$((MISMATCHES + 1))
          if [ "$MISMATCHES" -lt "$MISMATCH_LIMIT" ]; then
            echo "Attempt $ATTEMPT: the published feed and its signature do not match yet (a publish in flight), reading again."
            sleep "$RETRY_DELAY"
            continue
          fi
          DROPPED="$(comm -23 <(jq -r '.[].tag' "$PUBLISHED" 2> /dev/null | sort) <(jq -r '.[].tag' "$FEED_FILE" | sort) | paste -sd, - | sed 's/,/, /g')"
          echo "::warning::The published feed still does not match its signature after $MISMATCHES reads (a failed signature upload or a hand edit), so it is not trusted. Publishing from releases.json on main only. Tags only the published copy had are dropped: ${DROPPED:-none}. Rerun add-release-to-feed.yml for each of them."
          echo '[]' > "$PUBLISHED"
          ;;
        *)
          echo "::error::The published feed at $KEY is not signed by any embedded release-feed key, so it was not written by this workflow. Nothing was uploaded: its entries are never merged into a signed feed. Restore it from releases.json on main, or delete it, before publishing again."
          exit 1
          ;;
      esac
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
  bun "$FEED_SCRIPT" sign --file "$MERGED" > "$SIGNATURE"

  STATUS="$(bash "$S3_REQUEST" PUT "$KEY" "$PUT_OUT" \
    --data-binary "@$MERGED" \
    -H 'Content-Type: application/json' \
    -H 'Cache-Control: max-age=300' \
    -H 'x-amz-acl: public-read' \
    "${CONDITION[@]}")"
  case "$STATUS" in
    200)
      STATUS="$(bash "$S3_REQUEST" PUT "$SIGNATURE_KEY" "$SIGNATURE_PUT_OUT" \
        --data-binary "@$SIGNATURE" \
        -H 'Content-Type: application/json' \
        -H 'Cache-Control: max-age=300' \
        -H 'x-amz-acl: public-read')"
      if [ "$STATUS" != "200" ]; then
        echo "::error::Writing $SIGNATURE_KEY returned HTTP $STATUS. The feed at $KEY was written but its signature was not, so instances report it as unverified until a publish succeeds."
        cat "$SIGNATURE_PUT_OUT" 2> /dev/null || true
        exit 1
      fi
      STATUS="$(bash "$S3_REQUEST" GET "$KEY" "$WRITTEN")"
      if [ "$STATUS" != "200" ]; then
        echo "::error::Reading $KEY back after signing it returned HTTP $STATUS."
        cat "$WRITTEN" 2> /dev/null || true
        exit 1
      fi
      if ! cmp -s "$MERGED" "$WRITTEN"; then
        echo "Attempt $ATTEMPT: another publish wrote the feed while this one uploaded its signature, merging and signing again."
        sleep "$RETRY_DELAY"
        continue
      fi
      cp "$MERGED" "$WORK_DIR/uploaded.json"
      cp "$SIGNATURE" "$WORK_DIR/uploaded.json.sig"
      echo "Attempt $ATTEMPT: published, signed with key $RELEASE_FEED_SIGNING_KEY_ID."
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
