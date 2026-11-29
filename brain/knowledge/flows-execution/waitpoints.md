---
icon: ⏸️
---

# Waitpoints

A **waitpoint** is the row that records what a paused run waits for: a time (`DELAY`), an HTTP call (`WEBHOOK`), or a set of awaited things (`BARRIER`). The vocabulary (release, resume, consume, signal) is on the [Flows & Execution](index.md) page, and the schema and lifecycle are in the public [Waitpoints](https://www.activepieces.com/docs/install/architecture/waitpoints) page. This page adds run approvals, the most common `WEBHOOK` waitpoint that a person answers.

**Run approval** — a run that pauses until a person picks Approve or Disapprove, then continues on that path. _Avoid_: "Flow Approvals", which is the publish gate for sensitive projects (`/approvals`), not a run pause.
**Approval link** — `<resume URL>/confirm`, the route `/v1/flow-runs/:id/waitpoints/:waitpointId/confirm`. A `GET` or `HEAD` serves the Resume Confirmation Page and never resumes. Any other method resumes; the page's buttons `POST` with `?action=approve|disapprove`.
**Resume Confirmation Page** — the HTML page that the approval link serves, rendered by the server (Mustache in `resumeController`), not a route of `packages/web`. Titles: "Confirm your response", "Response recorded", "Already responded". `resumePageHooks` gives it the platform branding.
**Approval (Legacy) piece** — `@activepieces/piece-approval`. **Create Approval Links** mints a `WEBHOOK` waitpoint and returns its approval link without a pause. **Wait for Approval** pauses on a waitpoint of its own and returns `approved: true` only when the resume has `action=approve`.
**Approvals tab actions** — the approval actions of Slack, Discord, Microsoft Teams, Gmail, Outlook and Telegram: each sends the request and waits on one `WEBHOOK` waitpoint in one step. All but Slack send an approval link; Slack resumes from its own interaction webhook.

## Gotchas

- An approval link resumes the run, not the step that minted it. Create Approval Links and Wait for Approval hold two waitpoints, and the first one's link resumes the pause of the second. See the flow-runs gotchas in [Flow Runs](flow-runs.md).
- The approval link and the disapproval link of Create Approval Links are the same URL. The button that the person clicks decides the answer.
- A run that holds an approval link and also pauses on a Delay can resume twice and lose the approval (ENG-1499). Keep test flows to one pause.
- `POST /confirm` with `Content-Type: application/json` and no body gets a 400 from Fastify, and the run stays paused. A browser form post is fine.
- E2E: `scenarios/public/run-approvals.spec.ts` covers approve, disapprove, and a scanner `GET` that does not resume.

## Key files

- `packages/server/api/src/app/waitpoints/` — `resumeController` (the approval link and the Resume Confirmation Page), `resumeService`, `waitpointService`
- `packages/pieces/core/approval/` — `createApprovalLink`, `waitForApprovalLink`
- `packages/tests-e2e/scenarios/public/` — the run approvals spec
