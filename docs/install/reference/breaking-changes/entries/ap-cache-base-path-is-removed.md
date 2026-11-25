---
id: ap-cache-base-path-is-removed
title: "`AP_CACHE_BASE_PATH` is removed"
added: '2026-11-30'
impact: behavior-changes
affects:
  editions: [ce, ee]
  installMethods: [compose, helm, kubernetes, ecs, other]
---

Workers no longer read `AP_CACHE_BASE_PATH`. The piece and code cache is always the `cache` folder under the worker's working directory: `/usr/src/app/cache` in the main image, and `/app/cache` in the worker-only image built with `Dockerfile.worker`. The main image already used that path by default. The worker-only image used `/tmp/cache`.

#### What you need to do

If you set `AP_CACHE_BASE_PATH`, remove it. If you mount a volume for the cache, mount it at `/usr/src/app/cache` for the main image, or at `/app/cache` for the worker-only image.
