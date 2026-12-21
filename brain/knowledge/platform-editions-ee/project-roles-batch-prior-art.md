---
title: Batch project roles prior art
icon: 🧭
---

# Batch project roles prior art

The cross-project Workflows and Tables pages (ENG-1661) have to hide edit actions on view-only projects. Today
`useProjectsAuthorization` sends one `GET /v1/project-members/role` per project, with no `staleTime`, so a
platform admin on an embedding platform with thousands of projects sends thousands of requests on every load
and every tab focus. Products with the same problem almost never ask "what is my role here?" once per scope.
They put the caller's role (or scopes) on each row of the **workspace/project list** (n8n, Baserow, NocoDB,
Vercel, Airtable, GitLab) or on each **resource row** (GitHub, GitLab, n8n `includeScopes`). Admins
short-circuit (n8n's global scopes, Linear's `admin`). Clients cache the result and invalidate it on events,
not on a timer. For us this points to one batch call, `GET /v1/project-members/roles`, where privileged users
get a single "every project" answer with no per-project rows. Code and docs were read on 2026-12-20. Commits are
pinned in the links. Activepieces paths are at `1a4066509c`.

## Summary

| Product | How per-scope permissions reach the client | Bulk? | Client caching | Source |
| --- | --- | --- | --- | --- |
| GitHub REST / GraphQL | `permissions {admin, maintain, push, triage, pull}` on every repo in `GET /user/repos`; GraphQL `viewerPermission` / `viewerCan*` per repo | Yes, on the list (`per_page` ≤ 100) | HTTP ETag; a `304` is free against the rate limit | [REST docs](https://docs.github.com/en/rest/repos/repos?apiVersion=2022-11-28#list-repositories-for-the-authenticated-user), [GraphQL repos](https://docs.github.com/en/graphql/reference/repos), [best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api) |
| GitLab REST | `permissions.project_access` / `group_access` on every project in `GET /projects`; `min_access_level` filter; memberships preloaded once per page | Yes, on the list (`per_page` ≤ 100) | None specified | [projects.rb](https://github.com/gitlabhq/gitlabhq/blob/d7b9a6176ab4e279465ba3ee09922cde2b74de47/lib/api/projects.rb#L252-L273), [project_with_access.rb](https://github.com/gitlabhq/gitlabhq/blob/d7b9a6176ab4e279465ba3ee09922cde2b74de47/lib/api/entities/project_with_access.rb) |
| n8n | `GET /rest/projects/my-projects` returns `role` + `scopes` per project; `GET /rest/workflows?includeScopes=true` returns `scopes` per workflow | Yes, both | Loaded once into a Pinia store and patched on create/rename/delete | [project.controller.ts](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/cli/src/controllers/project.controller.ts#L123-L129), [project.service.ee.ts](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/cli/src/services/project.service.ee.ts#L608-L660) |
| Baserow | Role string (`permissions`) on every workspace in `GET /api/workspaces/`; the detailed permission object is one call per workspace, made when the workspace is selected | Role yes; detail per scope | Fetched once (`permissionsLoaded`), re-fetched on the `permissions_updated` websocket event | [views.py](https://github.com/baserow/baserow/blob/fc788d050ab0d9280b24cb147e6613b18b4cd44b/backend/src/baserow/api/workspaces/views.py#L91-L133), [workspace store](https://github.com/baserow/baserow/blob/fc788d050ab0d9280b24cb147e6613b18b4cd44b/web-frontend/modules/core/store/workspace.js#L522-L543) |
| NocoDB | `project_role` + `workspace_role` selected onto every base in the base list query; the "me" call is scoped to one base | List yes; "me" per scope | `loadRoles(baseId)` on navigation | [BaseUser.ts](https://github.com/nocodb/nocodb/blob/0a7ef2153282a24d0eb72dd97329552f0d07fa8c/packages/nocodb/src/models/BaseUser.ts#L510-L590), [useRoles](https://github.com/nocodb/nocodb/blob/0a7ef2153282a24d0eb72dd97329552f0d07fa8c/packages/nc-gui/composables/useRoles/index.ts#L86-L158) |
| Linear (GraphQL) | `viewer { admin owner guest teamMemberships { owner team } }` in one query | Yes (`first` ≤ 250) | Not public | [schema.graphql](https://github.com/linear/linear/blob/aacef3137086c3c57fd854227919e997e58f62dc/packages/sdk/src/schema.graphql#L43988) |
| Vercel (closed; docs only) | `membership.role` / `teamRoles` / `teamPermissions` on every team in `GET /v2/teams` | Yes, paged by timestamp | Not specified | [docs](https://vercel.com/docs/rest-api/teams/list-all-teams) |
| Airtable (closed; docs only) | `permissionLevel` on every base in `GET /v0/meta/bases` | Yes, 1000 per page with an `offset` | Not specified | [docs](https://airtable.com/developers/web/api/list-bases) |

Not checked: Slack, Notion, Supabase, Netlify, Retool and Budibase. Nothing here describes them.

## GitHub

- `GET /user/repos` returns a `permissions` object on every repository, with `admin`, `push` and `pull` required
  and `maintain` and `triage` optional. `GET /orgs/{org}/repos` adds `role_name`. `per_page` defaults to 30,
  max 100 ([docs](https://docs.github.com/en/rest/repos/repos?apiVersion=2022-11-28#list-repositories-for-the-authenticated-user)).
- In GraphQL the same information is a field on the node. `viewerPermission` is "The users permission level on
  the repository", next to booleans such as `viewerCanAdminister` and `viewerCanCreateIssues`
  ([reference](https://docs.github.com/en/graphql/reference/repos)).
- There is no "my permissions in every repo" endpoint. Permissions come with whatever list you already fetched.
- Caching uses HTTP. Most endpoints return an `etag`, and a conditional request that gets a `304` does not
  count against the primary rate limit
  ([best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api)).

## GitLab

- When the caller is authenticated, `GET /projects` presents rows with `Entities::ProjectWithAccess`. The
  `simple` parameter falls back to `BasicProjectDetails`, which has no permissions
  ([projects.rb `present_projects`](https://github.com/gitlabhq/gitlabhq/blob/d7b9a6176ab4e279465ba3ee09922cde2b74de47/lib/api/projects.rb#L252-L273)).
- `ProjectWithAccess` exposes `permissions.project_access` and `permissions.group_access`. Its
  `postload_relation` loads the caller's project members and highest group membership **once for the page**
  (`where(source_id: projects_relation.subquery(:id))`), so there is no query per row
  ([project_with_access.rb](https://github.com/gitlabhq/gitlabhq/blob/d7b9a6176ab4e279465ba3ee09922cde2b74de47/lib/api/entities/project_with_access.rb)).
- `min_access_level` is a filter: "Return results where the current user has at least the specified access
  level" ([projects.rb](https://github.com/gitlabhq/gitlabhq/blob/d7b9a6176ab4e279465ba3ee09922cde2b74de47/lib/api/projects.rb#L199),
  [docs](https://docs.gitlab.com/api/projects/)). Offset pagination defaults to 20 and allows at most 100
  ([REST docs](https://docs.gitlab.com/api/rest/)).

## n8n

- `GET /rest/projects/my-projects` returns each project the user belongs to, with `role` and the merged
  global + project `scopes`. A user with the global `project:read` scope also gets every other team project,
  tagged with their global role. That second set is fetched unpaginated by `findTeamProjectsExcluding`
  ([project.service.ee.ts `getMyProjects`](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/cli/src/services/project.service.ee.ts#L608-L660),
  [project.repository.ts](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/@n8n/db/src/repositories/project.repository.ts#L284-L286)).
- `GET /rest/projects` adds `role` + `scopes` only when `take`/`skip` are passed. Otherwise it returns a bare
  array "for backward compatibility with existing callers". The enrichment is one `findByUserAndProjects`
  (`userId = :me AND projectId IN (:page)`)
  ([project.controller.ts](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/cli/src/controllers/project.controller.ts#L56-L75),
  [`addUserScopes`](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/cli/src/services/project.service.ee.ts#L461-L489),
  [project-relation.repository.ts](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/@n8n/db/src/repositories/project-relation.repository.ts#L20-L25)).
- The workflow list adds per-item `scopes` when `includeScopes` is set. It loads the user's project relations
  once and maps them over the rows
  ([workflow.service.ts](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/cli/src/workflows/workflow.service.ts#L628-L637)).
  The frontend sends it by default
  ([workflows.ts](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/frontend/editor-ui/src/app/api/workflows.ts#L84-L97)).
- `WorkflowCard` gates actions on `getResourcePermissions(props.data.scopes)`, falling back to the home
  project's scopes from `projectsStore.myProjects`
  ([WorkflowCard.vue](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/frontend/editor-ui/src/app/components/WorkflowCard.vue#L155-L165)).
  The store loads `myProjects` once and patches it locally
  ([projects.store.ts](https://github.com/n8n-io/n8n/blob/0caa2266801a1433453df1ccf1aa6cd81897819a/packages/frontend/editor-ui/src/features/collaboration/projects/projects.store.ts#L129-L143)).

## Baserow

- `GET /api/workspaces/` lists every workspace the user is in. Each row carries `permissions`, "The requesting
  user's permissions for the workspace" (a role string)
  ([views.py](https://github.com/baserow/baserow/blob/fc788d050ab0d9280b24cb147e6613b18b4cd44b/backend/src/baserow/api/workspaces/views.py#L91-L133),
  [serializer](https://github.com/baserow/baserow/blob/fc788d050ab0d9280b24cb147e6613b18b4cd44b/backend/src/baserow/api/workspaces/users/serializers.py#L159-L161)).
- The full permission object comes from a separate call per workspace, `GET /api/workspaces/{id}/permissions/`
  ([views.py `WorkspacePermissionsView`](https://github.com/baserow/baserow/blob/fc788d050ab0d9280b24cb147e6613b18b4cd44b/backend/src/baserow/api/workspaces/views.py#L343-L384)).
  The frontend calls it only when a workspace is **selected**, once ("The permissions only have to be loaded
  once") ([workspace.js](https://github.com/baserow/baserow/blob/fc788d050ab0d9280b24cb147e6613b18b4cd44b/web-frontend/modules/core/store/workspace.js#L522-L543)).
- Invalidation is pushed. The enterprise realtime handler re-fetches on `permissions_updated`
  ([realtime.js](https://github.com/baserow/baserow/blob/fc788d050ab0d9280b24cb147e6613b18b4cd44b/enterprise/web-frontend/modules/baserow_enterprise/realtime.js#L18-L23)).

## NocoDB

- `BaseUser.getProjectsList` is one knex query. It selects `base_users.roles as project_role` and, with a
  workspace, `workspace_user.roles as workspace_role` onto each base row
  ([BaseUser.ts](https://github.com/nocodb/nocodb/blob/0a7ef2153282a24d0eb72dd97329552f0d07fa8c/packages/nocodb/src/models/BaseUser.ts#L510-L590)).
- The client's effective roles come from `api.auth.me({ base_id })`, scoped to one base and called by
  `loadRoles(baseId)` as the user navigates
  ([useRoles](https://github.com/nocodb/nocodb/blob/0a7ef2153282a24d0eb72dd97329552f0d07fa8c/packages/nc-gui/composables/useRoles/index.ts#L86-L158)).
  This is the per-scope pattern, but it never fans out over a list.

## Linear

- One `viewer` query returns the workspace-level `admin`, `owner` and `guest` flags
  ([schema](https://github.com/linear/linear/blob/aacef3137086c3c57fd854227919e997e58f62dc/packages/sdk/src/schema.graphql#L43739))
  plus `teamMemberships`, each with an `owner` flag. The connection is paged, `first` 1–250, default 50
  ([schema](https://github.com/linear/linear/blob/aacef3137086c3c57fd854227919e997e58f62dc/packages/sdk/src/schema.graphql#L43988),
  [TeamMembership.owner](https://github.com/linear/linear/blob/aacef3137086c3c57fd854227919e997e58f62dc/packages/sdk/src/schema.graphql#L41486-L41488)).
- Teams also expose `viewerCanJoin` / `viewerCanLeave` per node
  ([schema](https://github.com/linear/linear/blob/aacef3137086c3c57fd854227919e997e58f62dc/packages/sdk/src/schema.graphql#L41091)).

## Vercel and Airtable (closed source, docs only)

- Vercel `GET /v2/teams` lists the teams the user belongs to. Each one embeds `membership` with `role`,
  `teamRoles` and `teamPermissions`, paged by `limit` / `since` / `until`
  ([docs](https://vercel.com/docs/rest-api/teams/list-all-teams)).
- Airtable `GET /v0/meta/bases` returns `id`, `name` and `permissionLevel` (`none`, `read`, `comment`, `edit`,
  `create`, …) for every base, "1000 bases at a time", with an `offset` cursor
  ([docs](https://airtable.com/developers/web/api/list-bases)).

## What this means for Activepieces

- **Done in ENG-1661 (PR 5):** `useProjectsAuthorization` skips the per-project role requests for platform admins and operators (`useIsPlatformPrivileged`), whose roles are always ADMIN or EDITOR, which can write flows and tables. Members still make one request per project. No `staleTime` was added (decided against). The batch roles endpoint below is the follow-up.

- **The agents page already does the same thing, but bounded.** Each agent card or row renders `AgentActionsMenu`, which calls `useAuthorization(agent.projectId)`: one query per distinct project on screen, deduped by the `['project-role', projectId]` key, with no `staleTime`, so it refetches on every mount and tab focus, and each run makes two requests (`platformApi.getCurrentPlatform()`, then `GET /v1/project-members/role`). It stays cheap because the agent list pages at 100, while the cross-project Workflows/Tables pages ask about every project with items (and every project for the New button). A batch roles endpoint would serve both.

How it works today:

- `GET /v1/project-members/role` is `securityAccess.project([USER], undefined, QUERY)`. The middleware runs
  `rbacService.assertPrinicpalAccessToProject`, which calls `projectMemberService.getRole`, and then the handler
  calls `getRole` again. Each `getRole` does about 3–4 queries (project, user, member, role), so one request
  costs about 6–8 queries. N projects means N requests (`project-member.controller.ts`, `rbac-service.ts`).
- The cross-project lists already resolve access in two queries: `projectAccess.listReadable` →
  `projectService.getAllForUser` + `projectAccessHooks.filterByPermission`. The EE hook calls
  `projectMemberService.listProjectIdsWithPermission`, which is one `project_member ⋈ project_role ⋈ project`
  query (`project-access.ts`, `ee-project-access-hooks.ts`).
- Only privileged users (platform ADMIN or OPERATOR, `userService.isUserPrivileged`) can see thousands of
  projects. Members see only their memberships and personal project (`applyProjectsAccessFilters`).

### (a) Batch endpoint: `GET /v1/project-members/roles`

- Response: `{ allProjects: ProjectRole | null, projects: { projectId, role: ProjectRole }[] }`.
  - **Privileged**: `allProjects` = ADMIN (platform admin) or EDITOR (operator), and `projects` is `[]`. This is
    constant size and zero extra queries after the user lookup, n8n's global-scope / Linear's `admin` idea.
  - **Member**: one query, `project_member ⋈ project_role ⋈ project WHERE userId = :me AND platformId = :platform
    AND project.deleted IS NULL`. It is `listProjectIdsWithPermission` without the permission predicate, also
    selecting `project_role.*`. Add the projects with `ownerId = :me`, which get ADMIN, matching `getRole`. Cap
    the result at `crossProjectPage.MAX_PAGE_SIZE` (1000).
- Files: `project-member.service.ts` (new `listRolesForUser`), `project-member.controller.ts` (route), the
  `@activepieces/shared` DTO plus a version bump, `authorization-hooks.ts` and `authentication-api.ts`.
- Security: `securityAccess.nonEmbedUsersOnly([PrincipalType.USER])`, the same audience as the cross-project
  lists (embedded users are refused there by `assertCanActAcrossProjects`). Take `userId` and `platformId`
  **only from the principal**, never from the query. Leave out `tags`/`SERVICE_KEY_SECURITY_OPENAPI` so the
  route stays out of the public docs. The response holds only the caller's own memberships, so it cannot leak
  other projects.
- Compatibility: purely additive. `/role` and every per-project response stay unchanged. The route is in the EE
  `projectMemberModule`, which is registered only for Cloud and EE, and CE keeps today's "always allowed" client
  path.
- Client: a single query keyed `['project-roles']`, with a `staleTime` (minutes) and
  `refetchOnWindowFocus: false`. It is invalidated after member/role mutations and on a `PERMISSION_DENIED`
  error. `useProjectsAuthorization` becomes a lookup against it. It can also seed the existing
  `['project-role', id]` keys so `useAuthorization` stops re-fetching.

### (b) Embed `canEdit` on cross-project list rows

- Only in the no-`projectId` branch of `GET /v1/flows` and `GET /v1/tables`. Per-project responses stay
  byte-identical.
- Cost: one more `projectAccess.listReadableIds({ permission: WRITE_FLOW | WRITE_TABLE })` per page, or zero for
  privileged users. It reuses the hook, so CE stays edition-safe (the default hook allows everything).
- Files: `flow.controller.ts`, `table.controller.ts`, `project-access.ts`, and the shared DTOs. `TableListItem`
  already has cross-project-only optional fields; flows need a `PopulatedFlow` list-item extension. The Zod
  response schema strips unknown keys, so the field must be declared, and it then appears in the OpenAPI docs.
- Gap: `useWritableProjects` (the "create in project" picker) needs writability for projects with **no**
  items. Row-level data does not answer that, so (b) does not replace a project-level answer. This is GitHub's
  and GitLab's shape: good for rows, not for pickers.

### (c) Client-only

- Skip the per-project queries when `useIsPlatformPrivileged()`. ADMIN gets ADMIN and OPERATOR gets EDITOR, and
  both have `WRITE_FLOW` and `WRITE_TABLE` (`access-control-list.ts`). Add `staleTime` and turn off focus
  refetch.
- No server change. It removes the thousands-of-requests case, because only privileged users reach thousands of
  projects. Members still send N small requests, one per membership.

### (d) Opt-in role on the project list

- `GET /v1/projects?includeRole=true`, the shape used by n8n (`take`/`skip` gate), Baserow, NocoDB, Vercel and
  Airtable. The web already loads this list with `limit: 30000` (`project-collection.ts`).
- Closest to prior art. It does touch a public route's output behind a flag, and the collection is shared app
  state, so the change has a wider blast radius than (a).

### Recommendation

Ship **(c)** with this PR: a tiny change that removes the pathological case. Follow with **(a)**: one call,
constant-size for admins, one indexed query for members, no change to existing responses, and it also covers
the create picker. Keep (b) as an optional refinement and (d) for when the project list is reworked. Every
option is UI gating only. The real check stays server-side in `rbacService` on each mutation, so a stale cache
costs a 403 toast, not a leak.

## Gaps / unverified

- **Indexes**: which `project_member` index serves `userId + platformId` lookups was not confirmed. Migrations
  create both `("projectId","userId")` and `("userId","projectId")` variants under the same name. Run `EXPLAIN`
  before relying on (a)'s cost claim.
- **OPERATOR mismatch**: `projectAccess.listReadable` treats OPERATOR as privileged for every permission, but
  `getRole` gives OPERATOR the EDITOR role. (a) must follow `getRole`, since that is what `rbacService`
  enforces.
- **Plan flag**: the web skips role checks when `platform.plan.projectRolesEnabled` is false, but no runtime
  server code reads that flag. Not investigated.
- Linear's client sync/caching, and Vercel's and Airtable's caching, are not public.
- The n8n `my-projects` call for global-scope users is unpaginated. How it behaves at thousands of projects was
  not measured.
