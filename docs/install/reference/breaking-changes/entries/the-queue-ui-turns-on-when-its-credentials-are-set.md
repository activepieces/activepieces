---
id: the-queue-ui-turns-on-when-its-credentials-are-set
title: "The queue UI turns on when its credentials are set"
added: '2026-11-30'
impact: behavior-changes
affects:
  editions: [ce, ee]
  installMethods: [compose, helm, kubernetes, ecs, other]
---

`AP_QUEUE_UI_ENABLED` is no longer read. The queue UI at `/api/ui` is served whenever both `AP_QUEUE_UI_USERNAME` and `AP_QUEUE_UI_PASSWORD` are set, and is off otherwise.

#### What you need to do

Remove `AP_QUEUE_UI_ENABLED`. If you set a username and password but kept the UI off, remove `AP_QUEUE_UI_USERNAME` and `AP_QUEUE_UI_PASSWORD` to keep it off.
