# @activepieces/piece-railwatch

Connect **RailWatch by Listingrail** to Activepieces to watch Wellfound startup job searches for new roles and changes to title, role, locations or published salary ceiling, and to manage RailWatch monitors. RailWatch is an independent service and is not affiliated with or endorsed by Wellfound.

## Auth

OAuth 2.0 (RailWatch OAuth 2.1 with PKCE `S256`).

- Authorization URL: `https://alerts.change-monitor-alerts.com/oauth/authorize`
- Token URL: `https://alerts.change-monitor-alerts.com/oauth/token`
- Scopes: `monitors:read`, `monitors:write`
- Connection test: calls `list_my_monitors` on `POST https://alerts.change-monitor-alerts.com/mcp`.

## Trigger

- **New Change Alert** (`new_change_alert`): Polling trigger calling `get_recent_alerts` with `eventId` deduplication via the flow store. Defaults the vertical to `wellfound-jobs-saas` and emits Wellfound `new_job`, `price_increase`, `price_drop` and `details_changed` events.

## Actions

- **Create Monitor** (`create_monitor`): Creates a RailWatch monitor via `create_free_monitor`. For `wellfound-jobs-saas` it accepts structured Wellfound inputs (up to 20 locations, up to 20 role keywords, remote-only, job types, minimum salary, salary-only filter, 1 to 100 results per location, 1 to 50 pages per location) or a Wellfound location URL / raw query. Strips `dashboardToken` and `dashboardUrl` from step outputs.
- **Find Monitors** (`find_monitors`): Lists and filters active monitors via `list_my_monitors`.
- **Pause Monitor** (`pause_monitor`): Pauses a monitor by `watchId` via `pause_my_monitor`.

## Plans

Free `$0` (three watches), Starter `$9/mo`, Pro `$29/mo`, Agency `$99/mo`. See https://alerts.change-monitor-alerts.com/monitors/wellfound-jobs-saas/ for details.
