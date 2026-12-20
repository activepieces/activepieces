# Check kinds

The code is the source of truth for fields; read it before writing a check:

- Schema: `UpgradeCheck` in `packages/core/shared/src/lib/core/upgrade-check/upgrade-check.ts`. Rows rules: `upgrade-rows-rules.ts` next to it.
- Evaluators, one per kind: `packages/server/api/src/app/upgrades/checks/` (`env-check.ts`, `steps-check.ts`, `code-check.ts`, `connections-check.ts`, `rows-check.ts`, `infra-check.ts`).

This file keeps only what the code does not say.

## Which kind

| The change hits instances that... | Kind |
|---|---|
| set, do not set, or set a value of an `AP_*` env var | `env` |
| have flow steps of a piece in a version range (optionally some actions/triggers) | `steps` |
| have code steps whose source matches a pattern | `code` |
| have connections of a piece (optionally of one auth type) | `connections` |
| have rows in a readable table (a feature in use) | `rows` |
| run Postgres, Redis, Node or pgvector below a version, lack a privilege, or have a Postgres setting | `infra` |
| need two conditions at once, or one of several | `allOf` / `anyOf` |

## Limits

- **Strict parsing.** Every object is strict. An unknown field fails validation today, and on an older instance it makes the check `unsupported` ("review by hand"). Set `schemaVersion: 1` on the root.
- **Worker env.** The app reads its own env in full. Workers report only the names of their `AP_*` vars, so `present` / `absent` work anywhere, but value comparisons on workers work only for `AP_EXECUTION_MODE`, `AP_WORKER_CONCURRENCY`, `AP_SANDBOX_MEMORY_LIMIT` and `AP_REUSE_SANDBOX`. Any other value comparison with `on: workers` or `all` is `unsupported`; use `on: app`.
- **Rows.** Only readable entities (a `platformId` or `projectId` column, not in `UPGRADE_ROWS_EXCLUSIONS`). Never secret columns. The query returns a count and IDs, never row contents. `subject` is `flowId` or `connectionId` (column `id` or a `<name>Id` column holding that kind of ID), or `{ field: projectId, column: projectId }` for anything else, on an entity with a `projectId` column. CI checks entity and columns against the server code.
- `code` runs its pattern over every code step on the platform: keep it specific.

## One example per kind

```yaml
check: { schemaVersion: 1, kind: env, name: AP_EXECUTION_MODE, op: in, values: [UNSANDBOXED], on: app }
check: { schemaVersion: 1, kind: steps, pieceName: "@activepieces/piece-slack", versionRange: "<0.10.0", actions: [send_message] }
check: { schemaVersion: 1, kind: code, pattern: "require\\(['\"]fs['\"]\\)", runtime: node }
check: { schemaVersion: 1, kind: connections, pieceName: "@activepieces/piece-google-sheets", authType: PLATFORM_OAUTH2 }
check: { schemaVersion: 1, kind: rows, entity: app_connection, where: [{ op: eq, column: pieceName, value: "@activepieces/piece-slack" }], min: 1, subject: { field: connectionId, column: id } }
check: { schemaVersion: 1, kind: infra, probe: version, component: pgvector, min: "0.5.0" }
check:
  schemaVersion: 1
  kind: allOf
  checks:
    - { kind: env, name: AP_EXECUTION_MODE, op: in, values: [UNSANDBOXED], on: app }
    - { kind: code, pattern: "child_process", runtime: node }
```
