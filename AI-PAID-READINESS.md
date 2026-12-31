# Nova paid-model switch (disabled by default)

Keep `OPENROUTER_FREE_ONLY=true` to preserve the current free deployment. Do not edit production secrets until the approved model has passed an isolated test.

For an authorized paid text trial:
- Create a new dedicated OpenRouter key with a finite, non-resetting credit limit. Revoke exposed keys; use a server-side secret, never a browser variable.
- Set `OPENROUTER_PAID_API_KEY`, `OPENROUTER_PAID_KEY_LIMIT_USD`, `OPENROUTER_PAID_MAX_PROMPT_PER_MILLION`, and `OPENROUTER_PAID_MAX_COMPLETION_PER_MILLION`. Set price ceilings in USD/million tokens for the selected exact model. Do not set these before agreeing a budget.
- Change the desired `OPENROUTER_CHAT_MODEL`, `OPENROUTER_CONTENT_MODEL` and/or `OPENROUTER_TUTOR_MODEL` to exact supported model IDs. Leave `OPENROUTER_FALLBACK_MODEL` free. Finally set `OPENROUTER_FREE_ONLY=false` in the isolated trial. Free routes stay zero-price even with the paid switch on.
- The adapter validates current key metadata against the configured all-time limit before paid generation, with a short coalesced cache. Missing/bad key metadata fails closed to free/local fallback. The provider enforces the key cap; in-flight requests can overshoot it, so set a conservative limit and do not share the paid key elsewhere. The price ceilings limit token rates, not a mathematically exact per-request dollar cost.
- Keep `AI_WEB_MODE=public` and local keyword embeddings. Paid search plugins are off unless explicitly enabled as `OPENROUTER_PAID_WEB_ENABLED=true` with a guarded paid text model; plugin charges are separate, so do not enable as part of the text trial. Paid embedding calls are blocked.
- A paid key failure or capacity limit can fall back to zero-price providers and then verified local answers; free failure must not silently activate a paid alternate. Model output remains subject to existing source/format/science checks.
- Rollback: restore free model IDs and `OPENROUTER_FREE_ONLY=true`; no database migration required. Revoke the dedicated test key when finished.

Acceptance before production: test actual provider JSON, Persian science and English, normal and follow-up queries, source attachment/revocation, web citations, teacher authoring, review and repair, quota and timeout behavior, mobile/desktop display, end-to-end timings (warm vs cold) and usage cost. The fake-transport tests establish adapter and worker behavior, not real provider quality. Never claim a three-second end-to-end guarantee.
