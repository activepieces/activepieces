# Check kinds

The schema is `UpgradeCheck` in `packages/core/shared/src/lib/core/upgrade-check/upgrade-check.ts`; the evaluators are in `packages/server/api/src/app/upgrades/checks/`. Every object is strict: an unknown field fails validation. The root needs `schemaVersion: 1`; children of `allOf` / `anyOf` may leave it out.

A check reports `affected` with one finding per thing it matched, `pass` when nothing matched, `unsupported` when this instance's version cannot run it (shown as "review by hand"), and `error` when it failed to run.

## env

```yaml
check: { schemaVersion: 1, kind: env, name: AP_EXECUTION_MODE, op: in, values: [UNSANDBOXED], on: app }
```

| Field | Values |
|---|---|
| `name` | `AP_` followed by `A-Z0-9_` |
| `op` | `present`, `absent`, `in` / `notIn` (`values`: list of strings), `gt` / `gte` / `lt` / `lte` (`value`: number) |
| `on` | `app`, `workers`, `all` (default `all`) |

- An empty string counts as not set.
- The app's own env is read in full.
- Workers report the names of their `AP_*` variables, so `present` and `absent` work on workers for any name. Values are reported only for `AP_EXECUTION_MODE`, `AP_WORKER_CONCURRENCY`, `AP_SANDBOX_MEMORY_LIMIT` and `AP_REUSE_SANDBOX`; a value comparison on another name with `on: workers` or `all` is `unsupported`.
- Numeric ops compare `Number(value)`; a value that is not a number never matches.

## steps

```yaml
check: { schemaVersion: 1, kind: steps, pieceName: "@activepieces/piece-slack", versionRange: "<0.10.0", actions: [send_message] }
```

| Field | Values |
|---|---|
| `pieceName` | the npm name, `@activepieces/piece-<name>` |
| `versionRange` | a semver range; a step matches when its pinned version intersects it |
| `actions` / `triggers` | optional lists of action or trigger names (the `name:` in `createAction` / `createTrigger`, not the display name). With either list set, only steps of those names match. |

Walks the published and the latest draft version of every flow on the platform. Findings name the flow and the step.

## code

```yaml
check: { schemaVersion: 1, kind: code, pattern: "require\\(['\"]fs['\"]\\)", runtime: node }
```

| Field | Values |
|---|---|
| `pattern` | a JavaScript regular expression, tested against each code step's source |
| `ignoreCase` | optional boolean |
| `runtime` | optional `node` or `deno` (a step without `useDeno: false` runs on Deno) |

Keep the pattern specific; it is run over every code step of every flow.

## connections

```yaml
check: { schemaVersion: 1, kind: connections, pieceName: "@activepieces/piece-google-sheets", authType: PLATFORM_OAUTH2 }
```

`authType` is optional: `OAUTH2`, `PLATFORM_OAUTH2`, `CLOUD_OAUTH2`, `SECRET_TEXT`, `BASIC_AUTH`, `CUSTOM_AUTH`, `OIDC`, `NO_AUTH`. Without it, or with `PLATFORM_OAUTH2`, the platform's own OAuth app for the piece also matches.

## rows

```yaml
check:
  schemaVersion: 1
  kind: rows
  entity: app_connection
  where:
    - { op: eq, column: pieceName, value: "@activepieces/piece-slack" }
    - { op: notNull, column: externalId }
  min: 1
  subject: { field: connectionId, column: id }
```

| Field | Values |
|---|---|
| `entity` | the TypeORM entity name (`name:` in the `*.entity.ts` file), not the class |
| `where` | up to 10 conditions, all must hold: `eq` (`value`: string, number or boolean; with `path`, a list of keys into a jsonb column), `in` (`values`), `isNull`, `notNull`. Only `eq`, `in`, `isNull` and `notNull` exist. |
| `min` | how many matching rows make the instance affected (at least 1) |
| `subject` | `field`: `flowId` or `connectionId`, with `column`: `id` or a `<name>Id` column whose values are that kind of ID; or `field: projectId` with `column: projectId`, which reports the projects the matching rows belong to |

- Readable entities: those with a `platformId` or `projectId` column that `UPGRADE_ROWS_EXCLUSIONS` (in `upgrade-rows-rules.ts`) does not exclude. Excluded today: personal data (`user`, `user_identity`, `user_invitation`, `alert`, ...), sensitive config (`secret_manager_connection`, MCP OAuth tables), log-sized tables (`flow_run`, `trigger_event`, `audit_event`, `file`, `record`, `cell`, ...), and tables with no scope (`flag`, `flow_version`, `platform`, ...).
- Secret columns are never readable: `app_connection.value`, `variable.value`, `event_destination.headers` and `url`, `sso_provider.config`, `ai_provider.config`, `ai_tool_config.config`, `otp.value`, and any column whose name contains secret, password, token, hash, salt or credential, ends in apiKey, privateKey or licenseKey, or is `auth`.
- `eq` without `path` and `in` need a scalar column; `eq` with `path` needs a jsonb column.
- The query runs read-only, scoped to the platform, skips soft-deleted rows, and returns a count and at most 50 IDs. It never returns row contents.
- Rows name flows, connections or projects. When the rows you count are neither flows nor connections (a project setting, a release), name their projects: `subject: { field: projectId, column: projectId }`. Only an entity with a `projectId` column can report projects; on any other the check fails validation.
- CI checks every rows check against the entity metadata of the server code (`tools/scripts/upgrade-rows-check.ts`): an unknown entity or column, an excluded entity or a secret column fails the PR.

## infra

```yaml
check: { schemaVersion: 1, kind: infra, probe: version, component: pgvector, min: "0.5.0" }
check: { schemaVersion: 1, kind: infra, probe: privilege, privilege: create_index_concurrently }
check: { schemaVersion: 1, kind: infra, probe: setting, setting: max_connections, op: lt, value: 100 }
```

| Probe | Fields | Matches when |
|---|---|---|
| `version` | `component`: `postgres`, `redis`, `pgvector`, `node`; `min`: a version | the running version is below `min`, or the component is not there (pgvector not installed and not available) |
| `privilege` | `privilege`: `create_index_concurrently` | the database role does not own every table |
| `setting` | `setting`: a Postgres setting name; `op` and `values` / `value` as in env | the setting's reset value compares true |

## allOf / anyOf

```yaml
check:
  schemaVersion: 1
  kind: allOf
  checks:
    - { kind: env, name: AP_EXECUTION_MODE, op: in, values: [UNSANDBOXED], on: app }
    - { kind: code, pattern: "child_process", runtime: node }
```

`allOf` is affected only when every child is; `anyOf` when any child is. 1 to 20 children, and they may nest.
