---
icon: 🧪
---
# Testing Model Tiers Locally

How to see the published tier file drive chat, agents and the pickers on a dev box, without publishing anything. The server fetches through `safeHttp`, which blocks loopback, so the allow-list line is not optional.

1. Write a tier file with both lists. Put something in it that the release does not ship, such as a chat-only tier `turbo` and a relabelled `smart` ("Expert (from file)"), so you can tell the file from the bundled constants at a glance. Every tier needs `id`, `label`, `modelId` (an OpenRouter id) and `thinkingBudget`; the file needs `version`, `publishedAt`, `publishedBy`, `tiers`, `defaultTierId`, and `chatTiers` with `chatDefaultTierId` together or not at all.
2. Serve it: `python3 -m http.server 8787` in that folder.
3. In `.env.dev`: `AP_MODEL_TIERS_URL=http://127.0.0.1:8787/tiers.json` and `AP_SSRF_ALLOW_LIST=127.0.0.1`. Start with `npm run dev`. The boot log must not say "Failed to load the AI model tiers file".
4. Chat page: the picker shows the chat list, with the chat default selected on a fresh chat. Agent model picker: the flow list only. A tier on one list and not the other proves the surfaces are told apart.
5. Send one chat message without picking. The `Chat config resolved` log line carries `tier.id`, `surface` and the model id the turn ran on.
6. To see a re-point, change a `modelId` in the file, restart the backend (the catalog cache is in-process, 15 minutes) and reload the page (the web refetches every 15 minutes). Same label, new model in the log.

The Activepieces provider must be enabled for chat under Platform, AI, which needs `AP_EDITION=cloud` and `AP_OPENROUTER_PROVISION_KEY` on the dev box.

**Changed a curated model list (`core-piece-types`)?** Rebuild it with `npx turbo run build --filter=@activepieces/core-piece-types`, then restart the backend, or touch any file under `packages/server/api/src`. The running API keeps the old build in memory, while the web already has the new list, so the picker sorts with old data but stars with new data.

## Gotchas
- **A test run of an AI step needs every piece in the flow in `AP_DEV_PIECES`**, the trigger too (`ai,webhook`). Otherwise the worker fails with `PieceNotFoundError` for the webhook piece, and the builder just shows the step as still testing.
- **Anthropic calls time out on a box with Tailscale** (`Connect Timeout Error ... api.anthropic.com:443`). Tailscale gives the box IPv6, and Anthropic's IPv6 address does not answer. Start the API and the worker with `NODE_OPTIONS=--dns-result-order=ipv4first`.
- **A key drops out of every model picker while its model list fails**, so a step pinned to it shows "Unavailable" while it still runs. On a flaky network, reload before you call it a bug.
- **A step seeded through `IMPORT_FLOW` needs `[]` for its optional array props** (`inputImages`, `structuredOutput`), or it stays "Incomplete" and Test Step is disabled. A step added in the builder gets these values on its own.
