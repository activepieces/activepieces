---
name: upgrade-check-author
description: Write the breaking-change entry for an Activepieces PR, and the upgrade check that tells a self-hoster's Upgrades page whether the change hits their instance. Use when a PR or diff may be a platform breaking change, when the "Breaking change?" box is ticked yes, when breaking-change-check fails, or when the user asks for a breaking-change entry or an upgrade check.
---

# Upgrade check author

A platform breaking change ships as one entry file in `docs/install/reference/breaking-changes/entries/`. Its front-matter says how bad it is (`impact`) and who it hits (`affects`), its body says what changed and what to do, and its optional `check` lets the Upgrades page of every self-hosted instance answer "does this hit me?" before the admin upgrades. A check written now, by the person who knows the change, is worth ten written later from the release notes.

You take a PR (number, branch or diff) and leave behind: the entry file, the regenerated pages, the check (or a stated reason there is none), and a line in the published-checks fixture.

Read [references/check-kinds.md](./references/check-kinds.md) before writing a check, and [references/worked-examples.md](./references/worked-examples.md) for real changes done end to end.

## Step 1: Is it a platform breaking change?

Read the whole diff (`gh pr diff <n>` or `git diff origin/main...HEAD`). It is breaking when an admin who upgrades without reading anything can be hurt:

| Signal in the diff | Breaking? |
|---|---|
| Removed or renamed `AP_*` env var, or a new required one (`system-props.ts`, `system-validator.ts`) | yes, technical |
| Changed default or limit of an env var or setting | yes, functional |
| Removed or renamed API route or field that flows, pieces or scripts call | yes, technical |
| Dropped table or column holding data a feature uses, feature removed | yes |
| New infra floor: Postgres, Redis, Node or pgvector version, a privilege, a Postgres setting | yes |
| Docker image, entrypoint, ports, health path, Helm values | yes, usually setup-specific |
| Behaviour a running flow sees changes (retries, timeouts, sandboxing, SSRF filter) | yes, functional |
| Internal refactor, new optional feature, UI-only change, bug fix that restores documented behaviour | no |

**Piece-only PRs never get an entry.** A PR that changes only `packages/pieces/community`, `core` or `custom` is not a platform breaking change: each step pins an exact piece version, and pieces ship through piece sync, not the platform release. This is the rule of #18147; tick `no` (or `no (pieces only)` once #18147 lands). The exception is a piece the platform itself bundles or calls by name (Slack, Square, Facebook Leads, Intercom, Microsoft Teams Bot, Forms, Webhook, Subflows, MCP, HTTP, Delay, Approval, Data Mapper), which follows the normal rule. A platform change that breaks old versions of a piece (a server route an old piece version calls is removed) is a platform change and does get an entry.

A migration with `breaking = true` is about rollback safety, not about this question; decide from the admin's point of view.

If it is not breaking, stop and say so with the reason. Tick `no` in the template.

## Step 2: Write the entry file

`docs/install/reference/breaking-changes/entries/<id>.md`. The id is the file name: lowercase words joined by `-`, from the title.

```markdown
---
id: ap-flow-worker-concurrency-is-replaced-by-ap-worker-concurrency
title: "`AP_FLOW_WORKER_CONCURRENCY` is replaced by `AP_WORKER_CONCURRENCY`"
added: '2026-12-13'
impact: flows-may-fail
affects:
  editions: [ce, ee]
check:
  schemaVersion: 1
  kind: env
  name: AP_FLOW_WORKER_CONCURRENCY
  op: present
---

All jobs now share one queue. Workers no longer read `AP_FLOW_WORKER_CONCURRENCY` or `AP_SCHEDULED_WORKER_CONCURRENCY`; they read `AP_WORKER_CONCURRENCY`.

#### What you need to do

Rename `AP_FLOW_WORKER_CONCURRENCY` to `AP_WORKER_CONCURRENCY` on the app and every worker, and delete `AP_SCHEDULED_WORKER_CONCURRENCY`.
```

- `added`: today, `YYYY-MM-DD`, quoted. CI rejects a new entry dated more than 14 days back, which catches a copied entry. Never set `release:`; the release rollover sets it. Never set `legacy` or `order` on a new entry.
- `impact`, pick the worst true one: `blocks-upgrade` (the instance will not start or migrate), `flows-fail` (some flows will fail for sure), `flows-may-fail` (they fail only in some setups), `behavior-changes` (things keep running but act differently), `feature-removed`.
- `affects.editions`: `[ce]`, `[ee]` or `[ce, ee]`. Cloud is not an edition here. An `ee/` path alone means `ee`.
- `affects.installMethods`: leave it out unless the change hits only some setups (`compose`, `helm`, `kubernetes`, `ecs`, `other`). Leaving it out means every install method.
- Body: what changed in one or two short paragraphs, with the names an admin greps for (env vars, routes, piece names, versions). Then `#### What you need to do` with the exact action; "Nothing" with the reason is a valid answer.

## Step 3: Choose a check, or none

A check runs read-only on the admin's instance before they upgrade and lists what the change will hit. Pick the narrowest kind that answers "is this instance affected?". See [references/check-kinds.md](./references/check-kinds.md) for where the fields are defined and one example per kind.

| The change hits instances that... | Kind |
|---|---|
| set, do not set, or set a value of an `AP_*` env var | `env` |
| have flow steps of a piece in a version range | `steps` |
| have code steps whose source matches a pattern | `code` |
| have connections of a piece (optionally of one auth type) | `connections` |
| have rows in a readable table (a feature in use) | `rows` |
| run Postgres, Redis, Node or pgvector below a version, lack a privilege, or have a Postgres setting | `infra` |
| need two conditions at once, or one of several | `allOf` / `anyOf` |

No check when:

- The thing that breaks lives outside the instance: a load balancer probe, a reverse proxy, a Kubernetes manifest, a Helm value, an external script that calls the API. The instance cannot see it.
- The change hits every instance the same way (then the entry alone is the warning).
- The only signal is a worker env var value other than the four workers report (see the worker limit below).
- A built-in check already covers it: blocking migrations and their duration, the Postgres `statement_timeout`, and steps that a release's flow migrations move to another piece are checked for every release without an entry.

Then write the entry without `check`, and put one sentence in the PR description: "No upgrade check: <why>."

### Rules a check must follow

- **Strict schema.** Every object is strict: a field the schema does not know makes the check fail validation now, and on an older instance it makes the check `unsupported`, which shows as "review by hand". Use only the fields in the `UpgradeCheck` schema, and always set `schemaVersion: 1` on the root.
- **Worker env limit.** The app checks its own env fully. Workers report only the names of their `AP_*` variables, so on workers `present` and `absent` work for any variable, but value comparisons (`in`, `notIn`, `gt`, `gte`, `lt`, `lte`) work only for `AP_EXECUTION_MODE`, `AP_WORKER_CONCURRENCY`, `AP_SANDBOX_MEMORY_LIMIT` and `AP_REUSE_SANDBOX`. A value comparison on any other variable with `on: workers` or `on: all` comes back `unsupported`. Use `on: app` for a value only the app reads.
- **Rows rules.** `rows` reads only tables with a `platformId` or `projectId` column that are not excluded (personal data, sensitive config, log-sized tables such as `flow_run`, and tables with no scope). It never reads secret columns (`value` of `app_connection` and `variable`, and any column named like secret, password, token, apiKey, hash, salt, credential, auth). It returns counts and IDs only, never row contents: `subject.column` must be `id` or a `<name>Id` column, and `subject.field` names it as a `flowId` or a `connectionId`; or `subject: { field: projectId, column: projectId }` names the projects the rows belong to, on an entity with a `projectId` column. The full lists are in `packages/core/shared/src/lib/core/upgrade-check/upgrade-rows-rules.ts`.
- **Match the affected, not the population.** A check that matches every instance is noise. `absent` is right only when the missing variable is what makes the instance affected (a default that changes under it).

## Step 4: Render, validate, record

Run from the repo root:

```bash
bun tools/scripts/breaking-changes-render.ts
bun tools/scripts/breaking-change-check.ts --entry docs/install/reference/breaking-changes/entries/<id>.md
```

The second command runs the same schema, check and rows rules as CI, and fails until the check is in the published-checks fixture. Append the line it prints to the JSON list in `packages/server/api/test/fixtures/upgrade-checks/published-checks.json`:

```json
  { "id": "<entry id>", "check": { "schemaVersion": 1, "kind": "env", "name": "AP_FLOW_WORKER_CONCURRENCY", "op": "present" } }
```

That fixture is replayed against every future engine, so a later change to the check format cannot silently break a check that is already published. Never edit or remove a line for an entry that has shipped.

Commit the entry, `breaking-changes-unreleased.mdx` and the fixture together. In the PR: tick `yes — technical` or `yes — functional`, apply the `⛓️‍💥 breaking-change` label, and say in the description which check you wrote and why it matches exactly the affected instances (or why there is none).

## Step 5 (optional): Try the check on your local instance

When a dev stack is running (`npm run dev` with `AP_EDITION=ee`, since the Upgrades endpoints are EE-only, and `AP_ENVIRONMENT=dev`), run the check against it:

```bash
bun tools/scripts/upgrade-check-try.ts --entry docs/install/reference/breaking-changes/entries/<id>.md
```

It signs in as the seeded dev user (`dev@ap.com`), posts the check to the development-only `POST /api/v1/upgrades/checks/try`, and prints the status and one line per finding. `--url` changes the instance (default `http://localhost:4200`), and `--token`, or `--email` and `--password`, sign in as another platform admin. The endpoint answers 404 unless `AP_ENVIRONMENT=dev`, and runs the same read-only evaluators the Upgrades page does.

Seed the case the check is for (a flow with the old piece version, the old env var set), see it reported as `affected`, then remove it and see `pass`. Skip this step when no dev stack is up; the validation in step 4 is what CI requires.
