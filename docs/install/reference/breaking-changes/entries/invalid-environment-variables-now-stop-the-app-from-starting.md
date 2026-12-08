---
id: invalid-environment-variables-now-stop-the-app-from-starting
title: "Invalid environment variables now stop the app from starting"
added: '2026-12-07'
impact: blocks-upgrade
affects:
  editions: [ce, ee]
---

Before, a variable with an invalid value was only reported as a warning in the logs and the app started with it. Now the app and the workers refuse to start and print every invalid variable with the value they expect.

The checks are also stricter:

- Numbers must be whole numbers in range. Ports accept 1 to 65535; timeouts, limits, pool sizes and retention days accept 1 or more. `0`, `-1`, `10.5` and `30s` are refused.
- Booleans must be exactly `true` or `false`. `TRUE`, `1` and `yes` are refused.
- Lists are checked entry by entry: `AP_ALLOWED_EMBED_ORIGINS` (exact origins, no trailing slash) and `AP_REDIS_SENTINEL_HOSTS` (`host:port`).
- `AP_POSTGRES_URL` must start with `postgres://` or `postgresql://`; `AP_INTERNAL_URL` and `AP_S3_ENDPOINT` must be http or https URLs; `AP_APP_WEBHOOK_SECRETS` must be a JSON object; `AP_REDIS_SENTINEL_ROLE` must be `master` or `slave`.
- Values are checked exactly as set: a trailing space or newline makes a boolean, number or enum invalid. An empty value (`AP_X=`) is not checked and behaves as before.
- On workers, an invalid `AP_WORKER_CONCURRENCY` no longer falls back to 1.

#### What you need to do

- If you set `AP_REDIS_TYPE=DEFAULT` (an older Helm values comment suggested it), nothing breaks: it is read as `STANDALONE`.
- Before upgrading, search your current logs for `[validateEnvPropsOnStartup]`. Every variable listed there will stop the new version from starting; fix or remove it first.
- Check the variables above against the stricter rules, in particular booleans written in upper case and numbers with units.
