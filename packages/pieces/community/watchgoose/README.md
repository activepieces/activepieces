# Watchgoose Piece for Activepieces

Official [Watchgoose](https://watchgoose.com) integration (`@activepieces/piece-watchgoose`) for monitoring cron jobs, scheduled AI agents, Activepieces flows, database backups, and heartbeat checks (dead man's switch).

## Actions & Triggers

- **Trigger:**
  - `Check Status Changed` — Polls recent check status transitions (`up` / `down`) and triggers whenever a check flips state.
- **Actions (enabled for both Flows and Activepieces AI Agents / MCP):**
  - `List Checks` — List project checks with optional tag and status filters.
  - `Get Check` — Fetch status, schedule, grace period, and last ping for one check.
  - `Create or Upsert Check` — Create or upsert a Simple (`timeout`), Cron, or systemd `OnCalendar` heartbeat check.
  - `Send Ping / Report Run` — Send a `start`, `success`, `fail`, or `log` heartbeat signal without exposing secret ping URLs.
  - `Pause Check` — Pause monitoring before maintenance.
  - `Resume Check` — Resume monitoring on a paused check.
  - `Custom API Call` — Call any Watchgoose Management API v3 endpoint.
