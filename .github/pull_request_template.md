## Description

<!-- A clear description of what this PR does — this is used by the marketing team to generate release notes. -->
<!-- Add sub-sections as needed, e.g. the issue it solves, how it works, relevant user scenarios, or a short screen recording. -->



## How was this tested?

<!-- How did you verify the change: manual steps, automated tests, and which edition paths (CE / EE / Cloud) you checked. -->



### If this goes wrong

<!-- Required when the PR is labelled tier-high (database, run path, billing/auth, code pieces share, CI/deploy). How do we undo it: revert, flag, follow-up migration? Or write "irreversible:" and why it is safe. Delete this section otherwise. -->



### Linear ticket

<!-- "Fixes" on the last PR of the work, "Refs" on an earlier PR in a stack. Any team key works: ENG, AI, SRE, GIT, PIE. -->

Fixes ENG-

<!-- In a co-owned project, add a "### Project" section under "Linear ticket": the approach note link, the AC IDs this PR covers, and the file to start reading at. -->

### Breaking change?  (required — CI fails if this is left unedited)

<!-- Tick exactly one box. If either "yes", apply the "⛓️‍💥 breaking-change" label AND add an entry file to docs/install/reference/breaking-changes/entries/ (front-matter with id, title, added, impact and affects.editions; add affects.installMethods only when the change affects specific setups, since leaving it out means every install method; then what changed + the action self-hosters must take), then run: bun tools/scripts/breaking-changes-render.ts. The release sets its release field; never write one by hand. -->
<!-- A PR that only changes pieces (packages/pieces/community, core or custom) is never a platform breaking change: no label, no entry file. If it changes how an existing action or trigger behaves, tick "no (pieces only)" and bump the piece's minor version (major once the piece is at 1.0). Slack, Square, Facebook Leads, Intercom, Microsoft Teams Bot, MCP, Forms, Webhook and Subflows also run inside the platform, and the engine depends on HTTP, Delay, Approval and Data Mapper, so these follow the normal rule. -->

- [ ] no — reviewed, not breaking
- [ ] no (pieces only): changes how an existing action or trigger behaves, piece minor version bumped (major from 1.0)
- [ ] yes — technical (removed/renamed API field or endpoint, dropped column, new required field, removed/required env var)
- [ ] yes — functional (default/limit/behaviour change, new self-hosted setup step)

### Security impact?  (required — CI fails if this is left unedited)

<!-- Tick exactly one box. "Security-sensitive" = touches authentication, secrets, permissions/roles, cryptography, SSRF / outbound HTTP, or file handling. -->

- [ ] no — reviewed, no security impact
- [ ] yes — security-sensitive (call out the risk and mitigation in the description above)
