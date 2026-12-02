---
icon: 🧭
---

# Engineering

The **Activepieces engineering brain**: how the system works, and *why* it was built that way. Read this first, then jump to an Area. Written for both people and agents — every page names its topic, front-loads the point, and stands alone.

## 🗺️ Areas

- 🏛️ [Architecture Spine](https://craftspace.app/o/activepieces/pages/pg_lf5wM8ajqA9wI85PV54uT) — the non-obvious cross-cutting rules (multi-tenancy, editions, entity registration, SSRF, package layout). Start here for "how do I not break things".
  - 🧩 [Pieces & Engine](https://craftspace.app/o/activepieces/pages/pg_EaDBCAoHuQIw6fQcc9UCf) — piece catalog, visibility, formulas, workers, AI agents.
  - 🏢 [Platform & Editions (EE)](https://craftspace.app/o/activepieces/pages/pg_3Vdh9lQJTzG9VTQFxcgDx) — Platform → Project → User, plans, CE/EE/Cloud gating.
- 🔀 [Flows & Execution](https://craftspace.app/o/activepieces/pages/pg_pjh7gNWz3aPrRAASslKT5) — how flows are authored, triggered, run, and organized.
  - ⚙️ [Execution Runtime](https://craftspace.app/o/activepieces/pages/pg_xLVaOvA8hs9XVLj7kNZNE) — where and how a job runs: Worker-is-Sandbox, Resolver, Slots, Reservations. The execution glossary.
- 🤖 [AI & MCP](https://craftspace.app/o/activepieces/pages/pg_fApFNfXCXWZr3y3cyqqg3) — AI providers, credits, copilot, exposing Activepieces as an MCP server.
- 🔐 [Connections & Auth](https://craftspace.app/o/activepieces/pages/pg_Tu9nuosfHV1MCIHXcKL1l) — login, RBAC, audit, connections, secrets.
- 💾 [Data, Storage & Observability](https://craftspace.app/o/activepieces/pages/pg_vpiOe3lf7N9ox2XhxrJyH) — Tables, Files, KV, variables, audit logs, analytics.

## 🧭 How this wiki is organized

- 📄 **Area pages** are the skim-map of a subsystem — one section per component, gotchas called out. They hold *what a thing is now*.
- ⚠️ **A gotcha is never its own page.** It belongs in the `Gotchas` section of the page for the feature it bites, so whoever reads about that feature meets it in place instead of having to already know it exists. Add a bullet there; only start a new page when the *topic* is new.
- 🧠 **Decisions** are filed under the Area they touch — they hold *why* a hard-to-reverse call was made, and the alternatives rejected. Read them before you change how a subsystem works.
- 🛠️ **A skill is an investigation; a rule is a page.** If the procedure can be written as a numbered list that is true every time, it belongs on a wiki page — the agent needs it *known*, not *executed*. It is only a skill when what you do at step 3 depends on what step 2 turned up: interrogating a live system, following evidence across ClickHouse/BullMQ/Postgres, judging per-finding reachability, capturing real output against a live connection. Note that "runs a CLI command" is **not** the test — one command plus a page of conventions is still a page. Conventions filed as skills go stale in four places at once (`CLAUDE.md`, `.claude/rules/`, Architecture Spine, and the skill) and only ever load when a description happens to match.
- **Vocabulary** lives inline on the Area pages — especially Execution Runtime. One term, one meaning; match it.

## Pages

- **Engineering Handbook & Playbooks** — how we build and ship
- **API & Endpoints** — route conventions and the security contract
- **Server Module Anatomy** — the six files of a server module (entity → migration → repo → service → controller → module), and the manual registration steps nothing auto-discovers
- **Web Feature Anatomy** — the frontend feature folder, its barrel, route guards, and how a failed primary query reports itself in place
- **Web Navigation Shell** — the rail, the three sidebars and the layouts that choose between them, which primitives are shared, and why platform admin renders without the rail
- **Platform Admin Structure** — the rules for what is a group, page, sub-page, section, sheet or dialog in platform admin, the six groups, flat URLs, and what is applied vs planned
- **Cloud Deployment Paths** — the Cloud gate (candidate, checks, one approval unless a scheduled run is safe, the `RELEASES_PAUSED` pause, canary → fleet) and the migration list the approver reads
- **Release Feed** — the signed `releases.json` that instances read, served from Cloudflare R2 at `releases.activepieces.com`, who can write it, how to rotate its key and rerun a publish
- **Helm Chart** — the Kubernetes install we ship to self-hosters, its two competing paths for an `AP_*` variable, and the secrets it never creates
- **CI Pipeline** — the PR checks that build and test a change: the affected-packages gate, the api matrix, and why install and test time grew
- **CI PR Review Hygiene** — draft-first Greptile review, the per-area PR size gate, and the workflow conventions reviewers keep re-litigating
- **Linear Tickets** — the Feature and Bug templates of the Engineering team, their section names, and the E2E tag on each acceptance criterion
- **Project Co-Ownership** — the Co-Owner of a project, the approach note and its 1-business-day window, the "Scope approved" gate, late concerns and blocking classes, and the five cost questions
- **Discord Questions** — the `#questions` forum, one post per ticket, the `/ask` and `/decide` commands, and the bot's MCP server that lets Claude Code ask, read and decide
- **E2E Tests & Monitors** — the one Playwright suite behind CI, the Checkly monitors that run it against production Cloud, and the BetterStack script the repo pushes on merge
- **Architecture Spine** — the load-bearing structure of the codebase, and the gotchas that come with it: request-body `.max()` as data loss, TypeORM soft-delete across a canary window, and canary not proxying websockets
- **Reproduce a Self-Hoster's Proxy Topology** — standing up a reverse proxy, a second hostname, a path prefix and a real SAML IdP locally, so a redirect or discovery bug can be measured instead of argued about
