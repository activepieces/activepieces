---
status: proposed
icon: 🎚️
---

# Env-backed platform settings fall back to the env var live

## Decision

Seventeen settings that were env-only (SMTP, open sign-up, SCIM default role, table limits, poll interval, enable-on-publish, the per-project concurrency limit and its switch, webhook timeout and payload size) are nullable columns on `platform_configuration`. Each resolves as saved value, then env var, then default. `NULL` means "not saved", so the env var keeps working until an admin saves a value. Each app instance holds the saved values in memory so readers stay synchronous through `platformSettings`. A save reloads them on the saving instance and publishes an invalidation over Redis pub/sub, so every other instance reloads at once; an hourly reload is the safety net.

## Context

Self-hosters had to redeploy to change any of these. Decision 000033 seeds a `platform_configuration` row from the env var once, on first read, and never consults the env var again.

## Why

Seeding once would freeze today's env value into the row, so a later env edit would silently stop working in the same release that introduces the UI. A live fallback changes nothing for an install that saves nothing, and gives one release for admins to move values into the UI before the env vars are removed. The rejected alternative was threading a `platformId` and an async read through every consumer; several are module-level or run in install-wide jobs with no platform in hand, and a self-hosted install has exactly one platform.

## Consequences

Settings are install-wide: they come from the oldest platform's row, and Cloud ignores saved values and reads the env var. A saved change reaches other app instances as soon as the invalidation message arrives; an instance that misses the message catches up within the hour. Worker-delivered settings (flow timeouts, file size, app webhook secrets) are left out, because workers fetch settings once on connect. Execution data retention also stays env-only, because it is cross-checked against `AP_PAUSED_FLOW_TIMEOUT_DAYS` at startup. The rate-limiter switch can now change while runs hold slots, so a finished run releases its slot whether or not the limiter is on at that moment. Removing the env vars one release later is a breaking change that needs its own entry.
