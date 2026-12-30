---
icon: 🔀
---

# Flows & Execution

How flows are authored, triggered, executed, and organized in Activepieces. Skim map of the core automation domain.

### Flows
Versioned directed graph (trigger + actions) stored as JSONB. All 26 modification types go through ONE endpoint: `POST /v1/flows/:id` with a `FlowOperationRequest` discriminated union.
- Entities: `flow` (status, folderId, publishedVersionId, externalId, createdBy) + `flow_version` (immutable once LOCKED; DRAFT is the editable copy). Current schemaVersion `'22'`.
- Draft/Published split: edits hit DRAFT; `LOCK_AND_PUBLISH` snapshots to LOCKED and can enable. Publishing registers the trigger source; disabling unregisters it.
- Frontend builder = XYFlow canvas + Zustand state slices. Supports vertical/horizontal layout and PNG export.
- Gotcha: `createdBy` (MCP/AGENT) drives the "AI" badge; distinct from `ownerId`.
- Flow Approval (EE, `environmentsEnabled`): in a project marked `sensitive`, a publish by a user without `PUBLISH_SENSITIVE_FLOW_ACCESS` (of the default roles only Admin has it; the role editor cannot add it to a custom role, but the API can) locks the draft into a pending `flow_approval_request` instead of going live. An Admin approves or rejects it on `/approvals` or the builder banner; see the approval gotchas in [Flows](flows.md).

### Flow Runs
One execution instance per flow version, trigger → terminal state. 12 statuses (3 non-terminal: QUEUED/RUNNING/PAUSED; 9 terminal incl. FAILED/TIMEOUT/QUOTA_EXCEEDED/MEMORY_LIMIT_EXCEEDED).
- Logs: full execution context stored as zstd-compressed File (`FLOW_RUN_LOG`); step outputs >32KB offloaded to `FLOW_RUN_LOG_SLICE` files (`LogSliceRef`). State backed up every 15s for crash recovery.
- Retry: FROM_FAILED_STEP (resume, keep prior outputs) or ON_LATEST_VERSION (fresh run). Failed-trigger is a special case — restarts with `executeTrigger: true`. Only terminal states within `EXECUTION_DATA_RETENTION_DAYS`.
- `failedStep` JSONB snapshot powers filtered retries, error search, failure emails, jump-to-failed-step.
- Paid editions emit AI usage billing (`ai_usage_per_run`) on terminal runs.

### Action Runs
A single piece action or code step executed directly, outside any flow, synchronously — the unit behind MCP `ap_run_action` and the chat action/code tools. Execution only; nothing is persisted yet. Vocabulary for the job lifecycle, which four distinct stages share one overloaded word:
- **Never started** — a *proof that nothing could have written*, not a lifecycle stage. **Sound** (never true when a write was possible — up to one accepted, effectively unreachable race; see [Action Runs](action-run.md)), deliberately **not complete** (may be false when nothing in fact ran). Two independent producers feed it: the sandbox refusing a run whose deadline already passed, and the API proving the job was never dequeued. *Avoid:* "didn't run", "not executed" — both invite reading it as a stage and weakening it.
- **Dequeued** — the app moved the job `wait → active` and owns it. Marked durably by BullMQ's `processedOn`. Precedes delivery to a worker, so it is **not** evidence that user code ran. *Avoid:* "picked up", "claimed".
- **Dispatched** — handed to a live worker connection (`jobAssignmentTracker`). In-memory and per-app-instance, so it is not durable evidence.
- **Started** — the engine began executing the step. The only stage at which a side effect becomes possible, and the one stage the platform cannot observe directly.
- Because only *dequeued* is durably observable, `neverStarted` is derived from its absence — which is why the flag is sound but incomplete.

### Triggers
Defines how/when a flow starts. Registered as a `TriggerSource` (unique per projectId/flowId/simulate); dedup state in Redis.
- 4 strategies: POLLING (BullMQ cron + Redis INCR dedup on `__DEDUPE_KEY_PROPERTY`), WEBHOOK (external push), APP_WEBHOOK (routed via `AppEventRouting` table, e.g. Slack/GitHub), MANUAL.
- Enable/disable side effects: schedule/remove BullMQ jobs, register/unregister external webhooks (ON_ENABLE/ON_DISABLE worker hooks), create/delete routing rows.
- `TriggerEvent` = captured payload (File ref) used as test/sample data. `simulate=true` sources are test-mode.

### Webhooks
Primary entry point for inbound HTTP → flow execution. 5 public routes: sync/async × prod/draft + test-only.
- Sync (`/:flowId/sync`) blocks the connection and returns the flow response via `engineResponseWatcher` (default 30s timeout). Async returns 200 + `x-webhook-id` and queues a BullMQ job.
- Payloads >512KB offloaded to a `WEBHOOK_PAYLOAD` file; job carries an inline-or-ref `JobPayload`. Engine resolves the ref at exec time — workers no longer fetch payloads.
- Handshake verification (HEADER/QUERY/BODY_PARAM/HEAD_REQUEST) runs BEFORE the disabled-flow guard. Version resolution = `LOCKED_FALL_BACK_TO_LATEST`. Payload cap `AP_MAX_WEBHOOK_PAYLOAD_SIZE_MB` (5MB → 413).

### Human Input (Forms & Chat)
Public read-only endpoints returning UI metadata for flows whose trigger is `@activepieces/piece-forms`. Triggers: `form_submission`, `file_submission`, `chat_submission`.
- `GET /v1/human-input/form/:flowId` and `/chat/:flowId` — return title, input schema, platform branding (white-labeled). `useDraft=true` loads the draft version.
- Gotcha: these endpoints only return the UI definition; the actual submission goes through the WEBHOOK endpoint. Unpublished flows 404 unless `useDraft=true`.

### Subflows
A **Subflow** is a flow invoked by another flow rather than by its own external trigger — reached by a webhook POST to `/v1/webhooks/:flowId`, never a dedicated transport. Vocabulary from `@activepieces/piece-subflows`:
- **Callable Flow** — the trigger that makes a flow callable; carries the parent's `data` payload and an optional `callbackUrl`. *Avoid:* child flow, nested flow, sub-workflow.
- **Call Flow** — the action that invokes one subflow once, optionally waiting on a waitpoint for its `Respond` callback.
- **Subflow fan-out** — many calls dispatched from one parent step (e.g. one per CSV batch), fire-and-forget, no waiting per call. Not the barrier's server-side fan-out, whose parent waits for every child. *Avoid:* scatter, broadcast.
- **Batch** — the rows carried by one fan-out call: `{ batchIndex, headers, rows, extraData }`. *Avoid:* chunk, csv table, sub-table, shard.
- Parent linkage is two headers (`x-parent-run-id`, `x-fail-parent-on-failure`); fan-out sets the latter false. Streaming bounds memory, not time — the step is still capped by `FLOW_TIMEOUT_SECONDS`.

### Waitpoints
A **waitpoint** is a row recording something a run waits on — `DELAY` / `WEBHOOK` / `BARRIER`. A run may hold several at once, and a barrier's row outlives its own delivery, so "the waitpoint a run is parked on" is never a safe singular. Reference lives in the public docs; what belongs here is the vocabulary, because the verbs are easy to swap.
- **Release** — what happens to a **barrier**: close it, write its summary, delete its signals. `barrierService.release`. *Avoid:* "resume the barrier".
- **Resume** — what happens to a **run**: enqueue the job that re-invokes the step. `resumeService.resume*`. A release ends by asking for a resume; the reverse never happens. *Avoid:* "release the run".
- **Trusted resume** — `resumeTrusted` / `resumeTrustedWithoutLock`: resume skipping the barrier guard, for internal callers only. Every HTTP route goes through `resumeFromWaitpoint`, which refuses barriers always.
- **Waitpoint key** — the path-qualified step identity the engine sends in `stepName`, e.g. `loop_1:3/approval`. It is only ever an identity key inside `waitpoint-service`. Gives each loop iteration its own row; without it a pause inside a loop fired on iteration 1 only.
- **Consume** — what happens to a **waitpoint** once its resume has been enqueued: a barrier is tombstoned `CONSUMED` so the run stays provably barrier-owned until it ends, any other type is deleted. `waitpointService.consume`, the single owner of the rule. *Avoid:* "close the waitpoint".
- **Signal** — one `waitpoint_signal` row per awaited thing on a barrier, created up front. Deleted on release, so a returning approver sees only "already responded".
- **Server-side fan-out** — one `POST /v1/waitpoints` hands a barrier its items, and a `fan-out-dispatch` job on the barrier queue creates one child run per signal. See [Server-side fan-out](server-side-fan-out.md).
- Gotcha: a run can hold a COMPLETED leftover *and* an open PENDING pause at once, so any per-run waitpoint lookup must say which it wants — `findUndeliveredCompletedWaitpoint` declines only while a PENDING **barrier** is held, since delivering a resume never leaves a row at COMPLETED. An earlier form declined while *anything* was pending and hung every run holding a second waitpoint.
- Run approvals and the approval link: [Waitpoints](waitpoints.md).
- See [decision 000015](../decisions/000015-fan-in-is-an-event-driven-waitpoint-barrier.md), [decision 000033](../decisions/000033-a-released-barrier-leaves-a-tombstone-until-the-run-ends.md) and the public [Waitpoints](https://www.activepieces.com/docs/install/architecture/waitpoints) page.

### Folders
Lightweight per-project grouping for flows and tables. Name unique case-insensitively per project.
- `folder` entity (displayName, projectId, displayOrder). List returns `numberOfFlows`/`numberOfTables` via correlated subqueries. Create is an upsert by name.
- Sentinel `"NULL"` (`UncategorizedFolderId`) filters flows with no folder. Deleting a folder does NOT delete its flows — they become uncategorized. Fires `FOLDER_CREATED/UPDATED/DELETED` audit events.

### Templates
Reusable flow/table blueprints. Types: OFFICIAL (Activepieces-curated, platformId null), CUSTOM (platform-owned, needs `manageTemplatesEnabled` flag), SHARED (ad-hoc, not listable).
- Self-hosted CE/EE proxy OFFICIAL templates from `cloud.activepieces.com/api/v1/templates`; Cloud stores them in DB. `pieces[]` and `categories[]` are denormalized + indexed for fast filtering.
- Only platform owners manage CUSTOM templates; OFFICIAL/SHARED can't be edited/deleted. Flow validation + piece extraction run before save.

## Pages

- **Flows** — the versioned trigger + action graph, DRAFT/LOCKED, publishing
- **Draft Refresh** — how an open builder tab takes a different writer's save: Draft Write, Draft Push, Editor Session, Resource Lock
- **Flow Runs** — the status state machine, RunTimeline phases, waitpoints and the fan-in barrier
- **Action Runs** — a single step executed outside any flow, synchronously
- **Fan-in entry points** — what a caller of the barrier has to deal with, and what the next one inherits
- **Fan-out prior art** — how n8n / Make / Zapier / Temporal / Inngest / Trigger.dev handle batched fan-out, and which stated reasons transfer
- **Triggers** — POLLING / WEBHOOK / APP_WEBHOOK / MANUAL
- **Human Input** — forms, approvals, the resume confirmation page
- **Subflows** — flow-calls-flow: Callable Flow, Call Flow, streaming fan-out
- **Waitpoints** — how a paused run is parked; release vs resume, barriers, signals
- **Server-side fan-out** — the barrier's child dispatcher: chunks, claims, give-up, entry step
- **Folders** — flow organization; the uncategorized sentinel
- **Templates** — OFFICIAL / CUSTOM / SHARED blueprints
- **Variables** — project-scoped values referenced from steps
- **Formulas** — the `{{ ... }}` evaluator shared by engine, api and web
- **Chat** — the conversational surface over a flow
