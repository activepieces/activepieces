---
id: prewarm-is-one-variable-and-no-longer-compiles-code-steps
title: "Prewarm is one variable and no longer compiles code steps"
added: '2026-12-01'
impact: behavior-changes
affects:
  editions: [ce, ee]
  installMethods: [compose, helm, kubernetes, ecs, other]
---

`AP_PREWARM_CACHE_ON_STARTUP` (workers) and `AP_SKIP_PREWARM_CODES` (app) are removed. `AP_ENABLE_PREWARM_PIECES` replaces them: set on a worker, it installs the pieces used by every enabled flow at startup. Code steps are never prewarmed; they compile on a flow's first run.

#### What you need to do

- If you set `AP_PREWARM_CACHE_ON_STARTUP=true`, set `AP_ENABLE_PREWARM_PIECES=true` on your workers instead. Without it, workers start with a cold cache.
- Remove `AP_PREWARM_CACHE_ON_STARTUP` and `AP_SKIP_PREWARM_CODES`.
