---
status: proposed
icon: 📧
---

# SMTP settings fall back to the env var live

## Decision

The seven SMTP settings are nullable columns on `platform_configuration`. Sender name and sender email each resolve as saved value, then `AP_SMTP_*` env var, then default. The connection (host, port, username, password, TLS check) resolves as one group: once any of the five is saved, all five are read from saved values and the env vars are ignored, and host, port, username and password must be saved together. `NULL` means "not saved", so the env vars keep working until an admin saves a connection. Each app instance holds the saved values in memory so readers stay synchronous; a save reloads them and publishes an invalidation over Redis pub/sub, with an hourly reload as the safety net.

## Context

Self-hosters had to redeploy to change their mail server, and the docs still described an SMTP admin screen that was removed. Decision 000033 seeds a `platform_configuration` row from the env var once, on first read, and never consults the env var again.

## Why

Seeding once would freeze today's env value into the row, so a later env edit would silently stop working in the same release that introduces the UI. A live fallback changes nothing for an install that saves nothing. The connection is a group because a per-field fallback would send the env username and password to a host typed into the UI. The rejected alternative was an async per-platform read in the email sender; it is called from sync code (`isSmtpConfigured`) and a self-hosted install has one platform.

## Consequences

The settings are install-wide: they come from the oldest platform's row, and Cloud ignores saved values, reads the env var and lists no settings. Only a signed-in admin can save them (not an API key), and each save records an `smtp.settings.updated` audit event with field names only. The password is stored as an `EncryptedObject` and never returned. Other settings can follow the same pattern by adding a column and a `PLATFORM_SETTING_SPECS` entry.
