# Worked examples

Real changes from the repo's history, each as: the signal in the diff, the entry, the check, and why.

## Renamed env var: `AP_FLOW_WORKER_CONCURRENCY` (0.69.0)

**Diff signal.** `AP_FLOW_WORKER_CONCURRENCY` and `AP_SCHEDULED_WORKER_CONCURRENCY` stop being read; one queue and `AP_WORKER_CONCURRENCY` replace them (`release-0-69-0.md`).

**Entry.** `impact: flows-may-fail` (an instance that tuned concurrency silently falls back to the default), `affects.editions: [ce, ee]`. What you need to do: rename the variable on the app and every worker.

**Check.**

```yaml
check: { schemaVersion: 1, kind: env, name: AP_FLOW_WORKER_CONCURRENCY, op: present }
```

**Why.** Only instances that still set the old name are affected. `present` works on workers too (they report the names of their `AP_*` variables), so `on` stays at its default `all` and the finding names each worker that still sets it. Add a second `anyOf` child for `AP_SCHEDULED_WORKER_CONCURRENCY` if you want both names reported.

## Changed default: `AP_DEFAULT_CONCURRENT_JOBS_LIMIT` 100 to 5 (0.82.0)

**Diff signal.** `AP_MAX_CONCURRENT_JOBS_PER_PROJECT` is renamed to `AP_DEFAULT_CONCURRENT_JOBS_LIMIT`, and the default in `system-props.ts` drops from `100` to `5` (`ap-max-concurrent-jobs-per-project-is-renamed-and-its.md`).

**Entry.** `impact: behavior-changes` (runs queue behind the lower cap instead of failing), `affects.editions: [ce, ee]`. What you need to do: set `AP_DEFAULT_CONCURRENT_JOBS_LIMIT=100` to keep the old cap.

**Check.**

```yaml
check: { schemaVersion: 1, kind: env, name: AP_DEFAULT_CONCURRENT_JOBS_LIMIT, op: absent, on: app }
```

**Why.** A changed default hits exactly the instances that do not set the variable, and the old name no longer counts, so one `absent` on the new name covers both the rename and the default. The app enforces the limit, so `on: app`; workers are not asked.

## Feature removal: Project Releases (rows)

**Diff signal.** The `project_release` controller and UI go away; the table stays or is dropped later.

**Entry.** `impact: feature-removed`, `affects.editions: [ee]` (the module is under `src/app/ee/`). What you need to do: export what you need before upgrading, and move to the replacement.

**Check.** The instances affected are the ones with release rows, so it is a `rows` check on the readable `project_release` entity (it has `projectId`, and none of its columns is secret):

```yaml
check: { schemaVersion: 1, kind: rows, entity: project_release, where: [], min: 1, subject: { field: projectId, column: projectId } }
```

**Why.** A release is neither a flow nor a connection, so the subject is the project each release belongs to: the Upgrades page lists the projects that still have releases, and an instance with none passes. `project_release` has a `projectId` column, which a `projectId` subject needs. If a narrower question names flows (for example flows a removed feature manages through a column on `flow`), write the rows check on that table instead.

## Removed platform route that breaks old piece steps: Microsoft Teams Bot (#15041, 0.89.0)

**Diff signal.** `teams-bot.controller.ts` (`POST /v1/teams-bot/send`) and the `teams_bot_installation` table are deleted; the piece moves from `0.0.2` to `0.1.0`. Steps pin an exact piece version, so steps still on `0.0.2` call the removed route.

**Entry.** `impact: flows-fail`, `affects.editions: [ce, ee]` (`the-microsoft-teams-bot-piece-no-longer-needs-a-server-side.md`). What you need to do: upgrade each Teams Bot step to `0.1.0`.

**Check.**

```yaml
check: { schemaVersion: 1, kind: steps, pieceName: "@activepieces/piece-microsoft-teams-bot", versionRange: "<0.1.0" }
```

**Why.** It lists every flow and step that will 404 after the upgrade, and nothing on an instance whose steps were already upgraded. This is a platform change even though a piece is involved: the server route goes away.

## Infra floor: pgvector (#13681)

**Diff signal.** The knowledge base needs the `vector` extension and an HNSW index (`AddKnowledgeBaseChunkTable`, `knowledge-base-schema.ts`); HNSW exists from pgvector 0.5.0.

**Entry.** `impact: behavior-changes` (the knowledge base is disabled where pgvector is missing; nothing else stops), `affects.editions: [ce, ee]`. What you need to do: run `CREATE EXTENSION vector;` as a superuser on a Postgres with pgvector 0.5.0 or later, then restart.

**Check.**

```yaml
check: { schemaVersion: 1, kind: infra, probe: version, component: pgvector, min: "0.5.0" }
```

**Why.** The probe reads the installed extension version, or the available one when it is not installed, and matches when it is older than 0.5.0 or absent: exactly the instances that lose the feature.

## No check possible: nginx removal and the health path (#11675, 0.80.0)

**Diff signal.** `nginx.react.conf` is deleted, Fastify serves the UI, and every route moves under `/api`, so `/v1/health` becomes `/api/v1/health` (`nginx-is-removed-and-api-routes-move-under-api.md`).

**Entry.** `impact: blocks-upgrade` for anyone whose probe fails (the orchestrator kills the pod), `affects.editions: [ce, ee]`, `installMethods: [helm, kubernetes, ecs]` if you can name the setups with probes. What you need to do: point health checks at `/api/v1/health`.

**Check.** None.

**Why.** The thing that breaks is a Kubernetes probe, a load balancer health check or a reverse proxy rule, all outside the instance; no evaluator can read them, and the request log of the old path is not a table rows can read. Say in the PR: "No upgrade check: the health probe lives in the orchestrator, which the instance cannot see."
