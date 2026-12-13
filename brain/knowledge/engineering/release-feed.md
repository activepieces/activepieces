---
icon: 📡
---

# Release Feed

Operating it (missing release, `avoid`, "Feed signature invalid", key rotation) is the [Release Feed playbook](https://www.activepieces.com/docs/handbook/engineering/playbooks/release-feed).

`releases.json` is the list of published self-hosted releases, with their breaking changes, `avoid` and migration counts. Instances read it to show the latest release and a hotfix on their line (SRE-350). The repo file is the source; the served copy is a signed, published copy of it.

**Release feed**: `releases.json` plus `releases.json.sig`, served together. _Avoid_: "the CDN feed".
**Signature file**: `releases.json.sig`, `{ sha256, keyId, signature }` over the exact feed bytes.

## Where it lives
- Cloudflare R2 bucket `activepieces-releases` in account `1c441b119970086c90b78ad3be4a478f`, with `releases.json` and `releases.json.sig` at the bucket root.
- Public only through the custom domain `https://releases.activepieces.com/`. No cache rule: Cloudflare passes requests to R2 (`cf-cache-status: DYNAMIC`), and the files are uploaded with `Cache-Control: max-age=300`.
- Not on `cdn.activepieces.com`: the DigitalOcean Spaces CDN behind it caches every file for 7 days and overrides `Cache-Control`, and the Cloudflare Origin Rules that could bypass it are Enterprise-only (SRE-396).
- Instances fetch `AP_RELEASE_FEED_URL`, default `https://releases.activepieces.com/releases.json`, plus the same URL with `.sig`. A mirror must serve both files byte for byte.

## Who can write it
Only jobs in the GitHub environment `release-feed`. Its deployment rules allow branch `main` and tags matching `[0-9]*`, so a job on any other branch is rejected before it starts. Secrets: `RELEASE_FEED_SIGNING_KEY`, `RELEASE_FEED_SIGNING_KEY_ID`, `RELEASE_FEED_R2_ACCESS_KEY_ID`, `RELEASE_FEED_R2_SECRET_ACCESS_KEY`, `RELEASE_FEED_R2_ENDPOINT`. Variable: `RELEASE_FEED_R2_BUCKET`. The R2 key has Object Read & Write on that bucket only.

## Signing
- Ed25519. The publisher signs the exact bytes it uploads, then uploads the `.sig` after the feed PUT returns 200.
- The image embeds two public keys in `release-feed-keys.ts`, also used by CI to verify the published copy before merging it:
  - `feed-2026-12`: current. Its private key is the `RELEASE_FEED_SIGNING_KEY` secret.
  - `feed-next-2026-12`: next. Its private key is not in GitHub. It is kept in the company password manager, entry "Activepieces release feed signing key, next (feed-next-2026-12)".
- The instance hashes the bytes before parsing. A missing or mismatched `.sig` is fetched once more after 10 s and then reported as `unverified`. A signature that does not verify is reported as `signature-invalid`. Both keep the last good copy.

## Rotate the signing key
1. Set `RELEASE_FEED_SIGNING_KEY` to the next private key from the password manager, and `RELEASE_FEED_SIGNING_KEY_ID` to `feed-next-2026-12`.
2. Run `publish-release-feed.yml` with `workflow_dispatch` on `main`. The feed is re-signed with the next key, which every image since SRE-350 already trusts.
3. Generate a new next pair offline. Store its private key in the password manager under a new entry.
4. In a PR, make `release-feed-keys.ts` list the key you now sign with, then the new next key. Drop the retired key only if it leaked; otherwise keep it until no supported image needs it.
5. Do step 2 before step 4. CI verifies the published copy against the keys on `main`, so removing the signing key from the list first makes every publish stop with "not signed by any embedded release-feed key".

## Rerun a publish
- One release: run `add-release-to-feed.yml` with `workflow_dispatch` and the tag. A rerun replaces that tag's entry.
- The repo file as it is on `main`: run `publish-release-feed.yml` with `workflow_dispatch`.
- Both must run from `main`: the environment rejects any other branch.

## Upgrades report (EE)
- `GET /v1/upgrades/report?target=` reads the platform's `upgrade_check_run` row: one run per platform covering every breaking change newer than the running version, plus the built-in checks per possible target. It runs again only when the fingerprint (running tag, feed sha256, built-in check ids) changes or the run is 24 h old; changing the target never runs checks.
- `POST /v1/upgrades/report/refresh` runs again at most once a minute per platform. Runs take a distributed lock, so concurrent requests share one run, and a check that errors keeps its previous result.
- `upgrade_item_status` holds Done / Not applicable per platform and item id. No row means open. A run that finds more matches than `matchCountAtChange` deletes the row (reopen), and a run after an upgrade deletes the rows of items at or below the new running version. Every change is the `upgrade.item.status.updated` audit event.

- Without `target` the report picks the newest release (or the hotfix on the running line, whichever is higher), and the running tag when nothing is newer. It also carries the running image digest from the feed, each breaking change's `body` and every newer release (`releases`, newest first) for the target picker and the Release notes drawer.
- **Piece migrations** (`built-in/piece-migrations`, SRE-362): a flow migration that rewrites `pieceVersion` declares `movesPieces: [{ piece, from: <semver range>, to, actions? }]`, or `{ exempt: <reason> }` (v23 and older). On publish, `tools/scripts/release-piece-migrations.ts` runs in the tag checkout and puts the moves of the migrations added since the previous non-RC feed release (by `LATEST_FLOW_SCHEMA_VERSION` at that tag) into the entry's `pieceMigrations`. The check walks published and draft versions, chains the moves of every release in (running, target], groups the moved steps by piece, from and to (100 steps listed per group), and blocks the upgrade when the target version has no `piece_metadata` row. There is no piece egress probe yet, so it does not say whether the code can be downloaded.
- The Upgrades page (`/platform/upgrades`, self-hosted EE only) reads only the report. It hides built-in check items (`built-in/...`) and filters breaking changes by `affects` itself: edition always, install method only when the breaking change names methods and the method was detected. Copy for support fetches `/v1/health/system` and `/v1/health/diagnostics` on click.
- Every other Platform Admin page shows one banner line when the feed has a release newer than the running one (`GET /v1/upgrades/banner`, EE only), and the sidebar's Upgrades item shows a dot. Both need a verified feed (`status` ok) fetched less than 24 h ago. Dismiss (`POST /v1/upgrades/banner/dismiss`) stores the tag the admin saw in `user.releaseBannerDismissedFor`, so the banner stays hidden per admin until the newest tag changes; the dot stays. The banner takes a `variant` for the security advisory line (SRE-431).

## Gotchas
- **R2 has no object ACLs.** Don't send `x-amz-acl`; the custom domain makes the bucket public.
- **SigV4 region is `auto`**, with path-style URLs on the account endpoint. Cloudflare documents `us-east-1` as an alias.
- **A failed `.sig` upload repairs itself on the next publish**, but after 3 mismatched reads the publisher publishes from the repo file only. That drops tags whose bot PR has not merged, and the run's warning names them; rerun `add-release-to-feed.yml` for each.
- **R2 returns a weak ETag (`W/"…"`) on a compressed response, and `If-Match` never matches a weak ETag.** Over `fetch`'s default `Accept-Encoding`, every update of an existing feed got 412 until the publisher gave up. `s3-client.ts` sends and signs `Accept-Encoding: identity`, and the publisher stops with an error on a weak ETag. Found only by the real-bucket test: neither the fake S3 server nor DigitalOcean Spaces did this.
- **The `<!-- written-notes:start -->` … `<!-- written-notes:end -->` block at the top of a GitHub Release is ours.** `release-feed.ts release-body` rewrites it from `docs/install/reference/releases/<version>.md` on publish and on every change to that file on `main`, so edit the file, never the release page. Text outside the markers (release-drafter's PR list) is never touched. Each sync reads the notes from the tip of `main` just before writing. The publish-time job syncs its own tag, in a concurrency group per tag, so releases never cancel each other's sync. The push-time job and a daily run at 06:00 UTC sync every release note file and every release that has written notes (`release-body --all`, which leaves unchanged bodies alone), so a run that is cancelled or superseded loses nothing: the next run puts everything back. A failed or cancelled sync posts to the on-call Discord channel, except a push-time run cancelled by a newer run.
- **A throwaway branch can test against the real bucket only through a temporary deployment rule.** The `release-feed` environment rejects every branch except `main` and release tags, so add a rule for that one branch, write only under a `test-…/` key with a key generated in the job, then remove the rule and the branch. See the [Release Feed playbook](https://www.activepieces.com/docs/handbook/engineering/playbooks/release-feed).
- **The check format is one integer, `schemaVersion`, bumped only for a breaking change.** The engine accepts a check at or below `UPGRADE_CHECK_SCHEMA_VERSION` and brings an older one to the current shape on read through `UPGRADE_CHECK_TRANSLATORS` (`upgradeCheckVersion.toCurrent`), one translator per version step. Every check shape stays a `strictObject`, so an unknown kind, op or field is UNSUPPORTED (the breaking change shows under Needs your review), never guessed at. `test/fixtures/upgrade-checks/published-checks.json` in `packages/server/api` holds every check a release has published; append each new one, and its test fails if a format change stops an old check from running.

## Key files
- `tools/scripts/release-feed.ts`: the `publish`, `pull`, `sign`, `verify` and `release-body` commands
- `tools/scripts/release-body.ts`: `releaseBody.applyWrittenNotes`, the marker block in the GitHub Release body
- `tools/scripts/release-feed-publish.ts` and `tools/scripts/s3-client.ts`: the publish loop and the SigV4 client
- `.github/actions/publish-release-feed`: the action both feed workflows call
- `packages/server/api/src/app/release-feed`: the instance side (`releaseFeedService`, the signature check and the embedded keys)
- `packages/server/api/src/app/upgrades`: the Upgrades report (`upgradeReportService`) and its store (`upgradeCheckRunService`, `upgradeItemStatusService`)
