---
icon: 🔌
---

# API & Endpoints

The Activepieces REST API reference. Source: `docs/endpoints/` plus generated `openapi.json`.

## Basics
- **Auth** — API keys, generated in the Platform Dashboard (Platform/Enterprise editions; contact sales@activepieces.com). Pass as a Bearer token: `Authorization: Bearer {API_KEY}`.
- **Pagination** — seek pagination via `limit` and `cursor` query params. Responses are `{ data, next, previous }` where `next`/`previous` are cursors. One internal exception: `GET /v1/users/with-invitations` merges two tables, so its cursor is an offset (see `platform-editions-ee/users.md`).

## Endpoint groups
Each group has a schema page plus CRUD operations:
- **Projects** — create, update, list, delete.
- **Users** — update, list, delete.
- **User Invitations** — upsert, list, delete.
- **Project Members** — list, delete.
- **Connections** — upsert, list, get, delete; **Global Connections** — upsert, update, list, delete.
- **Variables** — create, list, update, delete. Reveal and owners are hidden from the reference.
- **Flows** — create, update, get, list, delete; **Flow Runs** — get, list.
- **Sample Data** — get.
- **Pieces** — schema, install.
- **Project Releases** — create.
- **Git Sync** (git-repos) — configure.
- **Folders** — create, update, get, list, delete.
- **Templates** — create, delete, get, list.
- **Worker Machines** — queue metrics.
- **Embedding** — add allowed embed origins.
- **AI Center** — provider keys (list, models, suggested models, test a model, model options, create, recheck, update, delete), model tiers (list, create, reorder, update, delete), capabilities (list, set up, update, reset), usage (overview, items, item detail), and platform configuration update (default chat model). Platform-admin routes; an API key acts for its platform.

## Gotchas
- **A published route needs a `response` schema for each real status, or the reference lies.** With no response schema Swagger documents `200 Default Response` with no body, so a list loses its fields and a `reply.status(204)` delete is documented as 200. Declare `[StatusCodes.OK]: <schema>` and `[StatusCodes.NO_CONTENT]: z.never()`. Two traps: `fastify-type-provider-zod` types the handler's return against the schema's *input* type, so a field built with `z.preprocess` (input `unknown`, required) rejects real rows at compile time; use `optional().transform(...)` instead. And the declared schema is enforced at runtime, so run the route's integration tests after adding one. When patching `docs/openapi.json` by hand from a Zod schema, use `z.toJSONSchema(schema, { io: 'input' })`: a field with `.transform` has no JSON Schema output, so `io: 'output'` documents it as a required `{}`.
- `docs/openapi.json` is a committed dump of `GET /api/v1/docs`, not generated in CI, and it drifts. Dump it from a **cloud** edition server: the EE modules (project members, git sync, releases, global connections) only register in the cloud and enterprise editions, so a CE dump deletes them. Merge only the paths you changed instead of replacing the file, or unreviewed internal routes get published. No local database is needed: a throwaway test in `test/integration/cloud` that injects `GET /api/v1/docs` (run with `AP_EDITION=cloud`) returns the same dump. A query param whose Zod schema starts with a transform is documented as `required` unless the whole field is wrapped in `z.optional(...)`: Zod takes `required` from the input side, and a transform is never optional.
- A route with `tags` and `SERVICE_KEY_SECURITY_OPENAPI` shows up in the reference as API-key callable. If its `securityAccess` excludes `PrincipalType.SERVICE`, set `hide: true` instead.
