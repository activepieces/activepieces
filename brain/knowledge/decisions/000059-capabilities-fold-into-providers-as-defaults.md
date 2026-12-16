---
status: accepted
---

# Capabilities fold into the Providers page as Defaults

## Decision
The AI Center has no Capabilities page. The Providers page starts with a **Defaults** section: one row per job (Chat, Web search, Images, Web scraping, Embeddings), each showing its source or **Auto**. Keys show a ★ on the job they are the default for. Picking Auto turns the job's default off and keeps its saved key (AI-365, 2026-12-16).

## Context
Capabilities only overrode what the chat key already did on its own, so admins could not tell why it existed or what happened when it was empty. Keys also never said what they could do. The AI Defaults stack (AI-362 to PR 6) moves the choice next to the keys and later adds per-step pickers in flows, agents and chat.

## Why
"Keys give abilities, defaults pre-select who does each job" fits on one page, next to the keys that make it work. Rejected: keep the Capabilities page and explain the fallback on it. It would still be a second page about the same keys, and the per-step pickers need a "default" to start from anyway.

## Consequences
- `/platform/ai/capabilities` redirects to `/platform/ai`. The docs page keeps the `ai-capabilities` URL because the API and admin MCP link to it.
- `GET /v1/ai-tools` stays one default per job. The page reads `?include=saved` to see saved services.
- CE gets a job row only together with the step that uses it (Web search with Ask AI, Images with Generate Image), so no CE row shows without a consumer.
