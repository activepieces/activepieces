---
icon: 🌐
---

# Global Connections

App connections scoped to a platform (`AppConnectionScope.PLATFORM`) rather than a single project, shared across projects so each doesn't re-authenticate the same service account. A platform admin creates them; accessible to any project in the connection's `projectIds[]`. Gated by `platform.plan.globalConnectionsEnabled` (EE/Cloud only).

### Entities & services
- Stored in the same `app_connection` table as project connections; the `scope` column distinguishes them.
- Module (`global-connection-module.ts`) is controller + registration in one file; delegates everything to the shared `appConnectionService` with `scope: PLATFORM, projectId: null`.
- `projectIds`: projects allowed to use the connection; `externalId`: stable id for upserts from external systems.

### How it works
- Endpoints under `/v1/global-connections`, all `platformAdminOnly` (USER or SERVICE, also accept service-key auth):
  - `POST /` upsert (fires `CONNECTION_UPSERTED`), `POST /:id` update (displayName/projectIds/preSelectForNewProjects only), `GET /` list (strips sensitive data), `DELETE /:id` (fires `CONNECTION_DELETED`).

### Gotchas
- Module gated via `platformMustHaveFeatureEnabled((p) => p.plan.globalConnectionsEnabled)`.
- When shown to project users in the builder picker, the shared `list` call runs with the project's ID; `projectIds` membership, not the `scope` filter, decides visibility. A project member cannot delete one (`AUTHORIZATION`) or rename it (update runs with `scope: PROJECT`, so not found).
- `preSelectForNewProjects` is a web hint only: the Create Project dialog pre-ticks those connections. The server links a new project only to the connections named in `globalConnectionExternalIds` (`platformProjectService.create`), so an API-created project gets none by default.
- Every web surface that creates a global connection goes through `CreateOrEditConnectionDialog` with `isGlobalConnection` and no `reconnectConnection`. That one path renders `GlobalConnectionAccessFields` (All projects / Some projects) and shows External ID only when `plan.embeddingEnabled`. A surface that needs its own piece picker passes it as `pieceField` instead of building a second form; the edit dialog and the platform connection sheet use the same access fields.
- `POST /` matches an existing row by `externalId` only when its `projectIds` contains every requested project. A new project in the list makes a second row with the same `externalId` (no unique index); change projects with `POST /:id`.

### Key files
Entry point: `globalConnectionModule`, registered twice in `packages/server/api/src/app/app.ts` (cloud and enterprise editions).

- `packages/server/api/src/app/ee/global-connections/` — the module, controller and request schemas, all in one file
- `packages/server/api/src/app/app-connection/app-connection-service/` — shared `appConnectionService` the module delegates to with `scope: PLATFORM`
- `packages/core/shared/src/lib/automation/app-connection/dto/` — `UpsertGlobalConnectionRequestBody`, `UpdateGlobalConnectionValueRequestBody`, `ListGlobalConnectionsRequestQuery`
- `packages/core/shared/src/lib/automation/app-connection/app-connection.ts` — `AppConnectionScope`, `AppConnectionWithoutSensitiveData`
- `packages/web/src/features/connections/` — api client, hooks, the edit dialog and `GlobalConnectionAccessFields` for global connections
- `packages/web/src/app/connections/` — create/reconnect dialog, shared with project connections (`isGlobalConnection`)
- `packages/web/src/app/routes/platform/setup/connections/` — the Global Connections page (`/platform/connections/global`)
- `packages/server/api/src/app/ee/projects/` — `platformProjectService` links global connections on project create and update
- `packages/server/api/test/integration/cloud/global-connection/` — endpoint integration tests

Paths verified 2026-11-16. An earlier version pointed at `packages/server/api/src/app/ee/app-connection/app-connection-service/app-connection-service.ts`; the service moved out of `ee/` to `packages/server/api/src/app/app-connection/app-connection-service/`.
