# Tables v2 undo paths

These three abilities exist only for the web app (undo, and new records and options that show before the server answers). They are for signed-in users (`PrincipalType.USER`) and refused for API keys and pieces. Record and option ids chosen by the caller go through one guard, `tableV2Security.assertOnlyUsersChooseIds`.

- Record insert accepts an optional `id` on each record. It is marked `x-internal`, so the docs do not show it.
- The Field update endpoint restores a deleted dropdown option when the request sends its `id`, and creates a new option with the `id` the request sends when the Field has no option with that id.
- `POST .../fields/:fieldExternalId/restore` restores a deleted Field. It has `hide: true`.

Never use them in pieces, MCP tools or scripts. Never document them. Keep them marked `x-internal` or `hide: true`.
