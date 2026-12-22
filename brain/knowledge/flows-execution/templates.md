---
icon: 📋
---

# Templates

Templates are a library of reusable flow (and table) blueprints users can browse, import, and build on. Before saving, flows inside a template are validated and their piece names extracted into a searchable `pieces` array.

### Entities & services
- **Template** entity: name, summary, description, type, status, platformId (nullable), flows (jsonb `FlowVersionTemplate[]`), tables, tags, categories (indexed text[]), pieces (indexed text[]).
- **TemplateType**: `OFFICIAL` (AP-curated, platformId=null), `CUSTOM` (platform-owned, needs `manageTemplatesEnabled`), `SHARED` (ad-hoc share URL, not listable).
- **TemplateStatus**: `PUBLISHED` (visible) or `ARCHIVED` (hidden).
- Services: `template.service.ts` (CRUD + list), `template-validator.ts`, `community-templates.service.ts`, EE `platform-template.service.ts`.

### How it works
- Routes under `/v1/templates`: `GET /categories`, `GET /popular` (signed-in users; the platform's most used template ids, up to 500, counted from `flow.templateId`; the ids can name deleted or unlisted templates, so the gallery drops those first and then shows the top 12), `GET /:id`, `GET /` (public list, official + custom merged), `POST /`, `POST /:id`, `DELETE /:id` (platform-owner only).
- **Official template storage differs by edition**: on Cloud they live in the DB with null platformId; on self-hosted (CE/EE) they're proxied at request time from `https://cloud.activepieces.com/api/v1/templates` via `communityTemplates`.
- List filtering: ArrayOverlap for `pieces`, ArrayContains for `categories`, ILIKE for `search`. Only PUBLISHED templates returned.
- `FlowVersionTemplate` is a flow version stripped of runtime-only fields (id, flowId, state) for embedding.

### Gotchas
- **Custom templates require the `manageTemplatesEnabled` plan flag** (off by default in CE). When disabled, custom listing is skipped silently — returns empty array, no error.
- **The flag gates the list, not the create.** `POST /v1/templates` with `type: CUSTOM` checks only that the caller owns the platform, so a template created without the flag is stored and never listed. With the flag on and `platform.showOfficialTemplates` off (the default), every template list asks for `type=CUSTOM` only: the official library disappears and the list makes no call to Cloud. When a platform admin turns the setting on, the lists send no `type` and `GET /` returns the platform's own templates first, then the official ones.
- **`templatesHooks.useListedTemplates` is the one place that decides own, official or both.** The home gallery, `/templates`, the browse dialog and the empty Automations page all read it; do not check `manageTemplatesEnabled` again in a new list. It is a display choice, not access control: official templates are public and open by link either way. The Popular chip shows only where official templates are listed. With the setting on, a self-hosted install that silently drops outbound traffic waits for the 10 s cloud timeout before its own templates appear, because `GET /` loads both before it answers.
- **The admin dialogs save custom templates without categories**, so anything that groups by category drops them. `/templates` shows them in their own section above the official categories.
- OFFICIAL and SHARED templates cannot be updated or deleted via API; ownership is double-checked (`template.platformId === principal.platform.id`).
- Flow version migration (`migrateFlowVersionTemplateList`) runs as a `preValidation` hook on create/update to handle schema evolution in stored flows.
- An update only replaces a template's workflow when it carries a non-empty `flows`. The update `preValidation` turns an absent `flows` into `[]`, so `templateService.update` treats an empty list as "keep what's stored": it validates and prepares flows (against the template's own platform) only when some are sent, then hands those prepared `flows` and `pieces` to `platformTemplateService.update` for CUSTOM. Before GIT-1834 the CUSTOM branch got the raw request instead, so a details-only edit wrote `flows: []` over the export, skipped validation, and took `pieces` from the first flow only.
- **`templatesHooks.useTemplates` keeps its search and category in the page URL.** Reusing it on another page writes `?search=` and `?category=` into that page's address and refetches on every change. For a gallery inside another page use `templatesHooks.useTemplateGallery()`, which fetches the list once, and filter in the browser with `templateGallery.view`.
- **The official library is over 400 templates (420 in December 2026), and the list returns all of them, flows included, with no paging (about 4 MB of JSON).** A local database has a few dozen, so a grid that feels fine locally can crawl on Cloud. In a dev build on a 120 Hz Mac, 420 mounted `TemplateArtCard`s dropped to about 70 fps while 120 held 120 fps, so `TemplateGallery` mounts 24 at a time and passes a moving `settle` value only to the first three.
- **The chat panel must keep one React tree on every layout.** `ChatGalleryScroller` wraps the chat on the side, on the phone sheet and on the full page, and only its classes change (`contents` when there is no gallery). Returning bare `children` when the gallery is off remounts the chat, which loses the draft and a reply in progress. While the gallery shows, the chat is `inert`, so anything that must reach the composer has to scroll back first. It turns `inert` at the click on Browse all, not on arrival: a chat field that focuses itself on load makes the browser scroll back up and cancels the move.
- **About a quarter of the official templates still name retired AI pieces** (`piece-text-ai`, `piece-utility-ai`, `piece-agent`), which are not in the piece list, so those steps have no logo. Creating a flow from the template migrates them (`migrate-v9-ai-pieces.ts`), but the template list is served as stored.
- `pieces` and `categories` are denormalized + indexed for fast filtering.
- **On CE/EE the official templates are optional data fetched live from `cloud.activepieces.com` on every request.** Air-gapped and egress-restricted installs are supported, so every `communityTemplates` call goes through `fetchFromCloud` (`safeHttp.axios`, 10 s timeout) and degrades to "none" on any failure: categories `null`, list `[]`, detail 404. A call that throws turns Explore and Automations into a 500 and hides the platform's custom templates too (ENG-829). If DNS sends the host to a private IP (an internal egress proxy), the SSRF filter blocks it until the IP is added to `AP_SSRF_ALLOW_LIST`.
- **A flow export (`GET /v1/flows/:id/template`) keeps its connection refs.** `removeConnectionsFromInput` in `flow-version.service.ts` strips only the old `{{connections.x}}` dot syntax, and the builder has written `{{connections['x']}}` since 2023. Import keeps the ref, so a flow re-imported where a connection with that External ID exists just works, and users rely on it. Fixing the regex is a functional breaking change, not a cleanup (GIT-1957).

- **`POST /v1/templates-telemetry/event` serves two callers, and only one of them is the relay — do not gate it on edition or skip the gate.** It is `securityAccess.public()`, and the local browser posts to it directly for VIEW, INSTALL and EXPLORE_VIEW (`packages/web/src/features/templates/api/templates-telemetry-api.ts`, four call sites); a self-hosted instance *also* posts to Cloud's copy of the same route via `sendToCloud`. Those three event types travel **only** this path, so treating the route as "the relay hop, already consented upstream" silently un-gates them for every opted-out self-hoster. The controller therefore resolves `platformUtils.getPlatformIdForRequest` and the service gates on that platform's row when one resolves; a null platform means the genuine relay case (a Cloud request with no principal, whose `projectId`/`templateId` belong to the sending deployment's database) and is forwarded. ACTIVATE/DEACTIVATE come from `trigger-source-service` with a real `projectId` and are gated through the project. Also note `sendToCloud`/`sendToInternal` use raw `fetch`, not `safeHttp`/`apAxios` — pre-existing, and only sound because both URLs are hardcoded.

### Editions
CE/EE proxy official templates from cloud; custom needs `manageTemplatesEnabled`. Cloud stores official in DB directly; custom needs `manageTemplatesEnabled`.

### Key files
Entry point: `templateController`, registered in `template.module.ts` under the `/v1/templates` prefix.

- `packages/server/api/src/app/template/` — controller, module, service, entity, validator, and the community-templates cloud proxy
- `packages/server/api/src/app/ee/template/platform-template.service.ts` — EE only, creates and updates CUSTOM templates for a platform
- `packages/core/shared/src/lib/management/template/` — shared types and request schemas (`Template`, `TemplateType`, `TemplateStatus`, `FlowVersionTemplate`, `TableTemplate`, `TemplateTag`, the Create/Update/List request bodies)
- `packages/web/src/features/templates/api/` — frontend API client
- `packages/web/src/features/templates/components/` — browse dialog, use-template import dialog, share dialog, explore card
- `packages/web/src/features/templates/hooks/` — templates data hooks
- `packages/web/src/features/templates/lib/` — `templateGallery.view`, the pure search, chip and ordering rules of the home gallery
- `packages/web/src/app/components/chat-panel/` — `ChatGalleryScroller` puts the gallery under the full-page chat
- `packages/web/src/app/routes/templates/` — public-facing template gallery page
- `packages/web/src/app/routes/platform/setup/templates/` — the platform admin page (`PlatformTemplatesPage`) with the create and edit dialogs

Paths verified 2026-07-17.
