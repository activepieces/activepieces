---
status: proposed
icon: 📧
---

# SMTP settings fall back to the env var live

## Decision

The seven SMTP settings are nullable columns on `platform_configuration`. Each resolves as saved value, then `AP_SMTP_*` env var, then default. `NULL` means "not saved", so the env var keeps working until an admin saves a value. Each app instance holds the saved values in memory so readers stay synchronous; a save reloads them and publishes an invalidation over Redis pub/sub, with an hourly reload as the safety net.

## Context

Self-hosters had to redeploy to change their mail server, and the docs still described an SMTP admin screen that was removed. Decision 000033 seeds a `platform_configuration` row from the env var once, on first read, and never consults the env var again.

## Why

Seeding once would freeze today's env value into the row, so a later env edit would silently stop working in the same release that introduces the UI. A live fallback changes nothing for an install that saves nothing. The rejected alternative was an async per-platform read in the email sender; it is called from sync code (`isSmtpConfigured`) and a self-hosted install has one platform.

## Consequences

The settings are install-wide: they come from the oldest platform's row, and Cloud ignores saved values and reads the env var. The password is stored as an `EncryptedObject` and never returned. Other settings can follow the same pattern by adding a column and a `PLATFORM_SETTING_SPECS` entry.
