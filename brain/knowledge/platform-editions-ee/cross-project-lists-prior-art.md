---
title: Cross-project lists prior art
icon: 🧭
---

# Cross-project lists prior art

How n8n, Windmill, NocoDB, Baserow, Zapier and Make list a user's items across every project/workspace they
can reach, and how they keep the permission check inside the query. Gathered for the cross-project Workflows
and Tables pages (ENG-1661), against three review concerns: don't muddle the public list API, don't let the
endpoint hammer the DB, and make access a join rather than `projectId IN (<huge list>)`. Every claim links to
the code or doc that owns it, pinned to the commit read on 2026-12-07.

## Summary

| Product | Endpoint shape | Public / private | Permission query style | Pagination / limits |
| --- | --- | --- | --- | --- |
| n8n | Same list endpoint, `projectId` **optional** filter | Public API (`GET /api/v1/workflows`) and internal UI list share one query path | One query: `workflow.id IN (subquery on shared_workflow ⋈ project_relation WHERE userId = :me AND role IN (...))`; global-scope users skip the join | Offset under an opaque cursor; `limit` default 100, max 250; `getManyAndCount` |
| Windmill | Per-workspace only (`/w/:workspace/scripts/list`) | Public, workspace-scoped | Postgres row-level security driven by session settings (user, groups, folders) | `page` / `per_page`, default 1000, max 10000 (list_scripts uses the uncapped variant) |
| NocoDB | Base list per workspace; legacy path lists all bases with a user row | Internal/meta API | One knex query: `base LEFT JOIN base_users (userId) LEFT JOIN workspace_user`, role predicates in `WHERE` | None in the query; whole list returned |
| Baserow | Separate endpoint: `GET /api/applications/` (all workspaces) beside the per-workspace one | Documented in the OpenAPI spec | Resolves the user's workspaces first, then applications in those workspaces | None; whole list returned |
| Zapier | `GET /v2/zaps`, scope-based (`include_shared` needs `zap:account:all`) | Public partner API | Not visible (closed source) | `limit` (default 10) + `offset` |
| Make | `GET /scenarios` needs `teamId` **or** `organizationId` | Public API | Not visible (closed source) | `pg[limit]` / `pg[offset]` |

Not checked: Appsmith, Budibase, Directus, Automatisch, Node-RED (Node-RED has no multi-project model). Anything
about them would be unverified.

## n8n

- The public `GET /workflows` lists across all projects the API key's user can read; `projectId` is just an
  optional query filter. Spec:
  [getWorkflows.generated.yml](https://github.com/n8n-io/n8n/blob/08571ec32810d710f527f90453aefff22092e6a9/packages/cli/src/public-api/v1/handlers/workflows/spec/paths/getWorkflows.generated.yml).
  `limit` default 100, maximum 250
  ([limit.yml](https://github.com/n8n-io/n8n/blob/08571ec32810d710f527f90453aefff22092e6a9/packages/cli/src/public-api/v1/shared/spec/parameters/limit.yml));
  the cursor is an encoded offset
  ([controller `getWorkflows`](https://github.com/n8n-io/n8n/blob/08571ec32810d710f527f90453aefff22092e6a9/packages/cli/src/public-api/v1/controllers/workflows.public.controller.ts)).
- The controller calls `WorkflowFinderService.findWorkflowsForUser`, which resolves *roles* (not projects) that
  carry `workflow:read`, then hands them to the repository; sort is fixed `id:asc`
  ([workflow-finder.service.ts](https://github.com/n8n-io/n8n/blob/08571ec32810d710f527f90453aefff22092e6a9/packages/cli/src/workflows/workflow-finder.service.ts)).
- `getManyAndCountWithSharingSubquery` adds `workflow.id IN (<subquery>)` and runs `getManyAndCount`
  (page query + count from one builder); `skip/take` only when `take` is set
  ([workflow.repository.ts](https://github.com/n8n-io/n8n/blob/08571ec32810d710f527f90453aefff22092e6a9/packages/@n8n/db/src/repositories/workflow.repository.ts)).
- The subquery is `SELECT sw.workflowId FROM shared_workflow sw JOIN project p JOIN project_relation pr WHERE
  sw.role IN (:workflowRoles) AND pr.userId = :me AND pr.role IN (:projectRoles) [AND sw.projectId = :projectId]`.
  Users with the global scope (owner/admin) get no join at all
  ([shared-workflow.repository.ts `buildSharedWorkflowIdsSubquery`](https://github.com/n8n-io/n8n/blob/08571ec32810d710f527f90453aefff22092e6a9/packages/@n8n/db/src/repositories/shared-workflow.repository.ts)).
- The internal UI list (`WorkflowService.getMany`) uses the same repository method, with role lists from
  `roleService.rolesWithScope`
  ([workflow.service.ts](https://github.com/n8n-io/n8n/blob/08571ec32810d710f527f90453aefff22092e6a9/packages/cli/src/workflows/workflow.service.ts)).
- Unverified: the n8n "Overview" page's exact REST call (the internal `/rest/workflows` route was not read).

## Windmill

- No cross-workspace listing: `list_scripts` takes `w_id` from the path and every query filters
  `o.workspace_id`
  ([scripts.rs](https://github.com/windmill-labs/windmill/blob/5cddf4d01a2b3ec35be990692ad55fbe54ee172b/backend/windmill-api-scripts/src/scripts.rs)).
- Access is enforced by Postgres RLS: queries run through `user_db.begin(&authed)`, and policies read
  `current_setting('session.user' | 'session.groups' | 'session.folders_read')`
  ([improve_policies migration](https://github.com/windmill-labs/windmill/blob/5cddf4d01a2b3ec35be990692ad55fbe54ee172b/backend/migrations/20240216100535_improve_policies.up.sql),
  [access.rs](https://github.com/windmill-labs/windmill/blob/5cddf4d01a2b3ec35be990692ad55fbe54ee172b/backend/windmill-api-groups/src/access.rs)).
  Unverified: the exact line that sets those session values.
- `paginate` clamps `per_page` to 1..10000 (default 1000); `list_scripts` uses `paginate_without_limits`, which
  does not clamp
  ([utils.rs](https://github.com/windmill-labs/windmill/blob/5cddf4d01a2b3ec35be990692ad55fbe54ee172b/backend/windmill-common/src/utils.rs)).
  A token-scope filter runs in Rust *after* `LIMIT`, so pages can come back short.

## NocoDB

- `BasesService.baseList`: super admins get `Base.list(workspace)`, everyone else
  `BaseUser.getProjectsList(userId, …)`
  ([bases.service.ts](https://github.com/nocodb/nocodb/blob/e5addca371e9ce1913b14876c4767b9756469ce9/packages/nocodb/src/services/bases.service.ts)).
- `getProjectsList` is one knex query: `base LEFT JOIN base_users ON base_id AND fk_user_id = :me LEFT JOIN
  workspace_user ON fk_user_id = :me AND fk_workspace_id = :ws`, with role rules (explicit base role, or
  inherit from workspace role, excluding `NO_ACCESS`) in `WHERE`. No `LIMIT`; a `TODO implement
  CacheScope.USER_BASE` notes it is uncached
  ([BaseUser.ts](https://github.com/nocodb/nocodb/blob/e5addca371e9ce1913b14876c4767b9756469ce9/packages/nocodb/src/models/BaseUser.ts)).

## Baserow

- Two endpoints: `GET /api/applications/` (`list_all_applications`, "all the applications of the workspaces
  that the user has access to") and a per-workspace one
  ([views.py `AllApplicationsView`](https://github.com/baserow/baserow/blob/4ef81861193b354b2a217b8005a2b5a0091ab890/backend/src/baserow/api/applications/views.py),
  [urls.py](https://github.com/baserow/baserow/blob/4ef81861193b354b2a217b8005a2b5a0091ab890/backend/src/baserow/api/applications/urls.py)).
- It loads `list_workspaces(user)` into a Python list first, then `list_applications_in_workspaces(user,
  workspaces)`, unpaginated. This is the "ids first" shape, tolerable because workspaces per user are few.

## Zapier and Make (API design only)

- Zapier `GET /v2/zaps`: `limit` (default 10) + `offset`; cross-sharing is gated by an OAuth scope
  (`include_shared` "has no effect" without `zap:account:all`), not a new endpoint
  ([docs](https://docs.zapier.com/powered-by-zapier/api-reference/zaps/get-zaps-[v2])).
- Make `GET /scenarios`: "either `teamId` or `organizationId` must be defined", paged by `pg[limit]` /
  `pg[offset]` ([docs](https://developers.make.com/api-documentation/api-reference/scenarios)). The wider
  scope is a different required filter, never "no filter".

## What this means for Activepieces

1. **Make access a subquery/join, not a resolved id list.** n8n's shape transfers directly:
   `flow.projectId IN (SELECT project_id FROM project_member WHERE user_id = :me AND role IN (:readRoles))`
   plus `platformId = :platform`, with platform admins/owners skipping the join. That answers concern 3 and keeps
   one round trip; NocoDB's single `LEFT JOIN` query is the same idea.
2. **Paginate on the server and cap the page.** Nobody in the sample fetches everything into the browser; n8n
   caps at 250, Windmill at 10000 and regrets the uncapped variant (short pages after post-filtering). Use our
   existing cursor `SeekPage` with a hard max (≈100), server-side name search and a fixed sort; drop the
   1000-per-request fetch-all loop in the web. This is the main defence for concern 2.
3. **Keep `GET /v1/flows` and `GET /v1/tables` unchanged for API keys.** n8n shows optional `projectId` is a
   legitimate public design, but Make and Zapier show the cautious alternative: widen scope with an explicit
   filter or scope, never by omission. Safest for us: a separate internal route (e.g. a user-scoped list
   reachable only with a user session, hidden from the OpenAPI docs), so no customer integration changes behaviour.
4. **Skip the total count, or make it cheap.** n8n pays a second `COUNT` per page (`getManyAndCount`); our cursor
   paging does not need it. If a count is shown, compute it once, not per keystroke.
5. **Debounce and cache on the client.** None of the sources add server caching for this list (NocoDB left it a
   TODO), so rely on React Query staleness and debounced search rather than a new cache layer.
