# @activepieces/core-guardrails

Agent Shield's check engine: rule types, deterministic detectors, policy merge and the LLM-check request and parser.

## Principles

- **Thin and framework-agnostic.** May import other `@activepieces/core-*` packages only, never `shared`, `server`, `pieces` or `web`.
- **Detectors return spans, never copies of a matched value.** Callers log hits, not text.
- **Deterministic checks enforce; LLM checks score.** The model call itself lives in the worker and the API, which pass its result to `shieldLlm.parseResponse`.
