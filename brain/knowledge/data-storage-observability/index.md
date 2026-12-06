---
icon: 💾
---

# Data, Storage & Observability

How Activepieces stores data, secrets, files, and how it surfaces platform activity. One section per subsystem.

### Tables

Built-in relational store (no external DB needed) — typed fields, cell-level values, spreadsheet UI. Entities: `Table`, `Field` (TEXT/NUMBER/DATE/DATETIME/STATIC_DROPDOWN), `Record`, `Cell`, `TableWebhook`. `table.service.ts` + `record-side-effects.ts`. All CE/EE/Cloud. Gotchas: record filtering is in-memory, missing cell = `''` (so NEQ/NOT_EXISTS match unset columns); only GT/GTE/LT/LTE are date-aware, EQ compares raw strings; DATE and DATETIME store the identical ISO instant and differ only in editor and display; routes need `securityAccess.project(..., permission)` — passing `undefined` skips RBAC. Integrates with flows via the Tables piece (triggers register/delete a TableWebhook).

### Store Entry (key-value)

Backend-only persistent KV cache for piece steps during execution — no UI. Project-scoped, `jsonb` value, upsert on `(projectId, key)`. Key ≤128 chars, value ≤512KB (413 if over). All 3 endpoints are `securityAccess.engine()` only; projectId comes from the engine principal. Pieces use `storage.get/put/delete`. No list endpoint — opaque cache, not queryable.

### Variables

Project-scoped encrypted secrets referenced in flows as `{{variables['NAME']}}`. Separate `variable` table (not app_connection). AES-256-CBC at rest; plaintext only via reveal endpoint (USER-only, audit-logged `VARIABLE_VALUE_REVEALED`) or the engine-only `/v1/worker/variables/:name`. Perms: READ/WRITE_VARIABLE. Gotcha: the create dialog value field is deliberately `type="text"` + CSS masking, not `type="password"` — avoids Chrome's breach-check popup and password-manager save (GIT-1619).

### File Storage

Central binary persistence with two backends: DB (`bytea`) or S3-compatible (AWS/R2/MinIO/OCI). `FileType` decides location + retention — expiring execution files (logs, step files, payloads) follow `FILE_STORAGE_LOCATION`; non-expiring files (assets, avatars, releases) always DB. Optional Zstd compression, transparent on read. Hourly cleanup job deletes stale execution files past `EXECUTION_DATA_RETENTION_DAYS`. `FLOW_BUNDLE` is the one non-expiring type that's configurable (S3 signed URLs let workers fetch directly). Step files download via short-lived JWT. Files reach pieces in two shapes: **ApFile** (buffered `Buffer` + `base64`, from a plain `Property.File()`) and **ApStreamingFile** (`{ filename, extension?, size?, body: Readable }`, from `Property.File({ streaming: true })`) — a one-shot lazy file the engine never buffers, for uploading large files out to an external service.

### Secret Managers (EE)

Resolve flow/connection secrets from external vaults (HashiCorp, AWS Secrets Manager, CyberArk Conjur, 1Password) instead of the DB. Reference syntax `{{connectionId|path}}`. Config encrypted at rest, secrets + connection status cached in Redis. Scope PLATFORM or PROJECT (projectIds `@>` containment). Gated by `platform.plan.secretManagersEnabled`. EE/Cloud only.

### Audit Logs (EE)

Security-relevant actions persisted to `audit_event`, queryable by platform admins (filter user/action/project/date). Captured transparently via listeners on the `applicationEvents` bus (userEvent + workerEvent) — no caller coupling. 27 `ApplicationEventName` values (flow CRUD/lifecycle, run lifecycle, auth, connections, roles, releases). Gated by `platform.plan.auditLogEnabled`. EE/Cloud only.

### Analytics

_Avoid_: "Impact" (retired name of the page; `/impact` redirects to `/platform/analytics`).

Platform reporting: daily runs, active flows/users, time-saved estimates. `PlatformAnalyticsReport` cached (5-min TTL) refreshed under a distributed lock; separate daily cron (12:00 UTC) tallies per-piece usage into `pieceMetadata.usage`. Time saved = runs × flow.timeSavedPerRun, where `timeSavedPerRun` is in seconds. Powers the platform admin Analytics page `/platform/analytics` (Summary/Trends/Details). Gated by `analyticsEnabled`, which is on in every edition: `OPEN_SOURCE_PLAN` and `AUTUMN_FREE_PLAN` set it, and the flag still gates the page and the API. Frontend queries carry `enabled: platform.plan.analyticsEnabled`.

### Logging & Metrics (evlog)

All structured logging goes through **evlog** — one wide event per unit of work, one remote drain (Axiom / HyperDX / Loki / Better Stack / OTLP; first match wins). Metrics on ClickStack are **log-based**: dashboards and alerts query numeric fields (`durationMs`, `memRssMb`, `eventLoopDelayP99Ms`) on wide events. Both API and worker emit a 60s `system.snapshot` event with process RSS / heap / event-loop lag so those charts exist at all. BullMQ queue depth is the one signal exported as a **native OTLP gauge** (`bullmq.job.count`), because per-queue-per-state cardinality would bloat wide events. Worker CPU / RAM travels in-band on the poll healthcheck (not to ClickStack) and surfaces on `GET /v1/health/system`.

Gotchas:
- **The top-level `error` key belongs to the wide event, and a string you put there is silently thrown away.** `RequestLogger.error` ends with `context.error = errorObj`, built from whatever the call passed — so `log.error({ error: String(e) }, 'msg')` is overwritten by an object derived from `'msg'`, and the real error text is gone with no warning (GIT-1876; the same line shipped in `execute-polling.ts` for a year). Pass the **Error object** instead — `ap-logger` normalizes `obj.err ?? obj.error` through `toError` and hands it to the wide event, keeping name, message and stack — or, for an error that belongs to something else, name it after its owner (`engine: { status, error }`). The rule only bites the reserved top-level key; nested and descriptive error fields are safe.
- **The job logger already binds the request and flow ids, so handler logs rarely need to repeat them.** `executeJob` seeds each job's wide event with `requestId`, `project`, `platform`, `flow`, `flowVersion` and `job` from the job data. One exception worth knowing: `flowVersion` is bound from a `flowVersionId` field, and `WebhookJobData` calls it `flowVersionIdToRun` — so webhook jobs are the one case where the handler has to add `flowVersion: { id }` itself.

### Product Telemetry

Anonymous product analytics to PostHog, from both the browser and the app container. Gated per platform by `platform_configuration.isProductTelemetryEnabled`, edited at Platform Admin > Account > Configurations; `AP_TELEMETRY_ENABLED` survives only as the value a platform's row is *born* with. See [000033](../decisions/000033-platform-configuration-rows-are-authoritative-and-created-on-first-read.md).

Gotchas:
- **Two independent PostHog paths exist and they are gated differently.** Product analytics obeys the per-platform switch; the license-key events (`total_runs_per_day`, `ai_usage_per_run`, `chat_message`) go through `captureLicenseKeyEvent` and deliberately do **not**, because PostHog is also the billing transport and a customer must not be able to switch off their own meter. Never "consistency-fix" that by routing a billing event through the gate.
- **`AP_POSTHOG_PROJECT_TOKEN` picks the PostHog project for everything except the meter.** Unset keeps the built-in production token, so Cloud and self-hosted need nothing. A token sends product analytics, MCP instrumentation, AI traces and the browser (which reads it from the `POSTHOG_PROJECT_TOKEN` flag) to that project; an empty value sends none of them. It exists because every `AP_EDITION=cloud` instance, test environments included, otherwise writes into production data. License-key events ignore it and keep `posthogConfig.meteringProjectToken`, for the billing reason above. The app sends it to each worker in the worker settings, so a test instance sets it on the app only; a worker connected to an app older than this setting gets no value and sends no AI traces.
- **`platform_setup_report` is the one license-key event that *is* opt-out, and it has its own switch.** It rides the same daily job and the same `captureLicenseKeyEvent` transport as the meter, but it is not billing data, so `isInfraSetupTelemetryEnabled` gates it — a second toggle on the same Configurations page, filtered in bulk by `filterPlatformsWithInfraSetupTelemetryEnabled` before the setup is collected at all. It defaults **on** and, unlike product analytics, is *not* seeded from `AP_TELEMETRY_ENABLED`: an operator who set that variable to `false` is opted out of product analytics but still sends the setup snapshot until they switch it off in the UI.
- **On Cloud the switch is not consulted at all — `isProductTelemetryEnabled` returns `true` before it reads a row.** The Configurations page is hidden on Cloud, but nothing stops a platform admin `POST`ing the flag to the API, so the edition check is what actually makes "Cloud is always on" true. All three gates short-circuit the same way — `filterProjectsWithProductTelemetryEnabled` and `filterPlatformsWithInfraSetupTelemetryEnabled` return their input unqueried — so Cloud never creates a `platform_configuration` row through the telemetry path. The browser mirrors the same rule — `telemetry-provider.tsx` treats a signed-in Cloud session as enabled without reading the row — because otherwise a Cloud admin who `POST`s `false` silences their own browser while the server keeps capturing.
- **Switching product analytics off does not stop the browser on its own, so the Configurations page reloads the app instead.** `telemetry-provider.tsx` calls `posthog.init` behind a ref that is never reset, with `capture_pageview: 'history_change'` and `capture_pageleave: true` (plus autocapture, heatmaps, rageclick and dead clicks on Cloud). Gating the provider's own `capture()` therefore stops only the events the app sends deliberately; PostHog keeps emitting pageview and pageleave itself. Rather than sync that at runtime, saving the page calls `window.location.reload()` whenever `isProductTelemetryEnabled` actually changed — the decision is made once at boot, in the init effect's guard, and there is no live transition to handle. Two consequences to know: a **second open tab keeps auto-capturing** until it is reloaded (accepted, an admin with two tabs), and anything new that turns capture off must either ride that reload or call `posthog.opt_out_capturing()` itself, because muting the call site is not enough.
- **Metadata the disclosure promises has to be `posthog.register`ed, not passed to `identify`.** Properties handed to `posthog.identify` are *person* properties set once after login, so they never appear on an event's own properties; `activepiecesVersion` and `activepiecesEnvironment` were set that way and were consequently absent from every browser-emitted event, while the server side had them all along via `getMetadata()` in `telemetry.utils.ts`. They are registered as super properties next to `activepiecesEdition` now. When adding a field the events-dialog claims every event carries, register it.
- **The setup report does not collect the deployment itself — it borrows the diagnostics collector.** `platform_setup_report` used to hand-roll `appMachineCache.list()` and `checkDatabaseHealth()`, duplicating what `GET /v1/health/diagnostics` already did while carrying no app-level config at all. Both now call `healthStatusService.collectDeploymentDiagnostics()`, which is deployment-wide and platform-agnostic so the daily job collects once per run rather than once per platform. The Cloud guard stays on `getDiagnostics` — the endpoint that hands the payload to a tenant — not on the collector, because the report runs on Cloud too. The report projects the result to strip `hostname` and `s3Endpoint`; add a field to the projection, never send the collector's output verbatim.

- **The worker container never reads the switch at all** — it has no path to `platform_configuration`.
- **Legacy self-hosted versions emit `run.created` once per flow run, not once per flow per day.** Anything predating the Oct-2024 aggregation commit (`d6f9e31aba`) fires per run and its payload carries no `count` field — that absence is how to recognise one. Current versions fire once per (project, flow, environment) per day, on the `50 23 * * *` cron. So a raw `run.created` count is dominated by whatever old installs are still reporting and is not a measure of activity: split by `activepiecesVersion` before trusting any aggregate over it.
- **A `TelemetryEventName` string value is the PostHog wire contract — deleting a member is cheap, changing one is not.** Renaming or repointing an existing value silently splits every saved insight, funnel and dashboard in two, with no error anywhere; removing a member that nothing emits costs nothing and touches no historical data. Two near-identical names have coexisted since #13822 — dead `pieces.search` and live `piece.selector.search` — so a diff that deletes one and leaves the other adjacent reads exactly like a rename. Diff the name→value pairs, not the lines, before believing one.
- **Every event name must carry a user-facing description, and two gates enforce it.** `tracked-events-catalog.ts` (web, under the Configurations route) is a `Record<TelemetryEventName, …>` powering the in-app "Events we track" dialog, so a new enum member fails `tsc` until it is described, and a test under `packages/web/test/` fails CI for the same reason (web typecheck does not run in CI — see the CI page). The catalog's labels are display text only; they are never the emitted name. Which events the dialog *shows* is derived from `CLOUD_ONLY_TELEMETRY_EVENTS`, not marked by hand, so a new account event is hidden automatically and a group whose events are all Cloud-only disappears.
- **Names and emails only ever leave on Cloud, and one helper is the whole reason.** `pickTelemetryPii` returns `{}` unless `edition === ApEdition.CLOUD`, and both the `signed.up` payload and `identify` build their PII by spreading it — so on CE and EE those events carry a user id and nothing personal, while on Cloud they carry email, first name and last name. Reviewers reading the payload type see the fields and reasonably conclude they are always sent; the gate is one spread away in the call site, not in the type. Since [000034](../decisions/000034-account-and-sign-in-telemetry-is-cloud-only.md) the question is moot for account events, which never leave a self-hosted instance at all; `pickTelemetryPii` still governs what `identify` carries, and `identify` still runs there.
- **Pre-login capture happens only on `cloud.activepieces.com`** — the browser cannot read a platform's row before a session exists, so that hostname is the whole of the exception (see the decision). `canary.activepieces.com` and the `*.preview.activepieces.dev` envs are therefore excluded, which means **the pre-login funnel cannot be exercised on canary or a preview environment** — verify it on `cloud.activepieces.com`, or add the host.

### Sign-up Attribution

The web stashes the marketing params a visitor arrived with (`utm_*`, `gclid`, `fbclid`, `ref`, `ap_cta`, `ap_landing`, `ap_referrer`, `ap_sid`; contract in `attribution.ts` in shared) in local storage at boot and sends them as `attribution` on `SignUpRequest`, `VerifyEmailCodeRequest`, `CompleteSignUpRequest` and `ClaimTokenRequest`. The auth services return `{ response, signedUp }`; `signedUp` comes from `createPlatformWithProject`'s `provisioned` flag and from `getOrCreateWithProject`'s `created` flag. Only when it is true does the controller call `telemetry(log).identifySignUp`, which writes `signup_method` (`SignUpMethod`) and the attribution as PostHog `$set_once` person properties, so later logins never overwrite them.

Gotchas:
- The Google `USER_SIGNED_UP` audit event is gated on `signedUp` too; before that it fired on every login.
- SAML users are never stamped: they are provisioned by their platform admin, not by a campaign link.

### Product Lifecycle Telemetry

Server-side PostHog events for the moments between sign-up and payment: `onboarding.completed` (name step done), `invite.sent` / `invite.accepted`, `checkout.started`, `plan.changed`, `plan.cancelled`, `plan.reactivated`, `trial.started`, plus `flow.published` from the service so API and approval publishes count too. Billing events are emitted by `platform-plan-telemetry.ts`; the entitlement refresh in `autumn-utils.ts` compares the plan before and after and emits `trial.started` or `plan.changed` when it changed, skipping free plans (`FREE`, `FREE_LEGACY`, `APPSUMO`). Platforms are PostHog groups (`groupIdentify`, type `platform`) set on creation and refreshed on plan change. Every event, person and group carries `deployment` (`DeploymentKind`: cloud, self_hosted, dev) because self-hosted instances report into the same project.

Gotchas:
- Pre-login email-code events are keyed by the identity id; `aliasIdentity` merges that person into the user once the user exists, and `trackForIdentity` in `passwordless-auth.service.ts` switches to the user id as soon as one exists for identity+platform.
- Billing and onboarding events are in `CLOUD_ONLY_TELEMETRY_EVENTS`; the tracked-events catalog on the platform settings page hides groups whose events are all cloud-only, so `billing` never shows on self-hosted.
- In a development environment the web sends nothing to PostHog unless `localStorage.ap_posthog_dev` is `'1'`.
- **The event is `plan.changed`, not `plan.upgraded`** — the entitlement refresh only knows the plan differs, not which way, so a downgrade reaches the same code path. Direction is derived in PostHog from the `previousPlan` and `plan` properties. A trial converting to paid emits **nothing**: it is the same `planId` with the trial simply ended, so the plan-equality check returns early, and no previous trialing state is persisted anywhere to compare against (`trialEndsAt` comes from the live Autumn subscription, `platform_plan` has no trial column, and the customer state cache holds only balances).
- **`flow.published` is emitted once, by `flowService`** — the browser capture in `flow-hooks.tsx` was removed when the service emit landed, because the two fired on exactly the same UI publishes. The service emit also counts publishes no user pressed Publish for: the connection-swap republish in `app-connection.handler.ts` and the git-sync project-release import both dispatch `LOCK_AND_PUBLISH`.
- **A platform group's `name` only leaves Cloud** (`pickPlatformGroupPii`): a self-hosted platform name is usually the customer's company name, the same reason `pickTelemetryPii` exists. The group itself is still created on every edition, so `plan`, `createdAt` and `deployment` stay groupable off Cloud.
- **Google and SAML emit `signed.in` only for a returning user**, in the `else` branch of the `signedUp` check, mirroring the password path where sign-up emits `signed.up` and only a later sign-in emits `signed.in`. Emitting it on every claim made SSO sign-in counts run high against password.

### Flow Failure Alerts (EE)

Email on flow-run failure. First failure per flowVersion per 24h window sends; rest suppressed via Redis counter `flow_fail_count:<flowVersionId>` (1-day TTL). Personal projects: single owner-only receiver toggle; team projects: any number of receivers. Platform admins can bulk sub/unsub across projects (max 5 concurrent). Receivers stored/compared lowercase. Edition check (`paidEditions`) in service, no plan flag. No Issues feature — email links straight to the run page. EE/Cloud only.

### Event Destinations (EE)

Streams platform/project events to webhook URLs in real time — internal AP flow webhooks are valid targets (route into a flow, fan out to Slack/Gmail/Teams). Subscribes to a subset of the 27 `ApplicationEventName` events. Delivery via BullMQ (`EVENT_DESTINATION` job) over `safeHttp` for external URLs; same-origin handler-flow URLs skip BullMQ and dispatch through `webhookService.handleWebhook` (no outbound HTTP, dodges SSRF self-call, GIT-1539). Server-side cycle guard prevents recursion. Gated by `auditLogEnabled` (shares audit gating); lives under the Observability sidebar group. Frontend uses a TanStack DB live collection, not React Query.

### Benchmark CLI

`activepieces benchmark` load-tests the sync-webhook path and attributes latency to queue-wait vs service-time. Auto-discovers deployment shape (`GET /v1/worker-machines`) and drives load = execution slots (so a healthy deploy shows \~zero queue-wait; any reported queue-wait is a real finding). Authoritative latency is server/worker-measured (`FlowRun.timeline` QUEUE/PROVISION/BOOT/RUN + `/v1/health/diagnostics` in-region DB/Redis/S3 RTT); client-side numbers are observational only (cross-region). Auth via platform API key. Infra-diagnostics block is self-hosted only (`FEATURE_DISABLED` on Cloud). New App Instance Registry: apps self-register into Redis `appMachines` on their snapshot tick (no inbound healthcheck), kept separate from worker slots.

## Pages

- **Database** — the load-bearing page for all backend DB work: isolation, entity registration, migrations (blocking + background), constraint recipes, CIC helper
- **Tables** — Field / Record / Cell and TableWebhooks
- **File Storage** — blobs in S3 or DB, compression, expiry
- **Key-Value Store** — project-scoped state pieces persist across runs
- **Knowledge Base** — documents chunked into vector embeddings for AI search
- **Analytics** — usage reporting
- **Audit Logs** — the persisted security-action record
- **Logging & Metrics (evlog)** — wide events, drains, log-based metrics, `system.snapshot`, OTLP queue gauge
- **Enterprise OOM Tracker** — daily `MEMORY_LIMIT_EXCEEDED` count per enterprise platform in ClickHouse, with a daily Box signal whose agent finds each platform's cause
