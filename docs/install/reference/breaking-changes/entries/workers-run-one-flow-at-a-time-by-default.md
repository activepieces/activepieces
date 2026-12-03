---
id: workers-run-one-flow-at-a-time-by-default
title: "Workers run one flow at a time by default"
added: '2026-12-06'
impact: behavior-changes
affects:
  editions: [ce, ee]
  installMethods: [compose, helm, kubernetes, ecs, other]
---

`AP_WORKER_CONCURRENCY` now defaults to `1` instead of `5`, matching the recommended production setup. A worker that does not set the variable runs one flow at a time, so the same number of workers handles a fifth of the concurrent flows.

#### What you need to do

If you do not set `AP_WORKER_CONCURRENCY`, choose one before you upgrade:

- Keep today's behaviour: set `AP_WORKER_CONCURRENCY=5` on every worker.
- Move to the recommended setup: leave it unset and run five times as many workers, each sized for one flow (about 0.5 vCPU and 1 GB).
