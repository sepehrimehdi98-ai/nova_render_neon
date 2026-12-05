# Student AI response recovery — 2026-12-05

## Incident and initial evidence

Authenticated production requests for both a brief Persian concept explanation (explicitly without code) and a small addition example returned the same generic withheld message. The previous automated suite passed 77 tests but did not cover the current provider's malformed/language-invalid replies and production's absent isolated execution runtime together.

The first recovery deployment added bounded validation repair through the existing free fallback model and privacy-safe rejection reason codes. Production then answered the concept question correctly after one `reply_language` rejection and fallback. The code request still failed with `INVALID_AI_RESPONSE`, identifying another provider recovery gap. These observations do not establish that every historical failure had the same cause.

## Behavior changes

- Tutor validation failures use one bounded repair attempt with the configured fallback, preserving authorized evidence, history, language and critique.
- Malformed provider JSON can use the existing bounded free fallback; malformed draft/review JSON participates in the tutor's two-attempt limit. Authentication, credit and daily quota failures do not reroute.
- Logs record only rejection reason codes, task kind and attempt count, never prompts, draft answers, account keys or private source contents. Results carry safe reason codes for diagnosis.
- Educational Python examples require independent content review. Executable verification additionally requires a valid expected-input/output contract. When the default runner is explicitly unconfigured, absence of optional execution metadata does not suppress educational content: it stays unexecuted and must pass content review with a visible notice. Supplied malformed contracts remain rejected. When isolation is explicitly unconfigured/unavailable, reviewed examples can be shown with a visible **not executed / expected output** notice and `code-not-executed` metadata. This is model review, not execution verification. No code runs on the API host. Automatic assessment grading is unchanged.
- Known incorrect output, runtime errors, timeouts, malformed examples, unknown runner errors, unsupported source claims and assessment solutions remain rejected. Unavailable isolation cannot override an earlier failed example.

A further production round still withheld a code request (`missing_example_contract`, then `invalid_json`) and a brief follow-up (`needs_teacher_shape`, then `invalid_json`). The next change supplies an explicit tutor output shape, actionable example-contract repair instructions, and larger bounded JSON budgets for Persian/code/repair responses. Malformed JSON logs expose only finish reason and character count to distinguish truncation without retaining response contents. English guidance also separates ordinary `=` assignment from the distinct `:=` assignment expression.

The sampled Persian student requests repeatedly needed fallback because the configured primary content model omitted fields or produced mixed-script prose. Student Persian/document drafts and independent tutor reviews now use the stable free Ultra route with the dedicated content credential by default (`OPENROUTER_TUTOR_MODEL` optionally overrides it). Ordinary English student drafting retains the fast chat route; teacher routes and all credentials are unchanged. The Persian validator also rejects observed Devanagari translation debris outside quoted code, with an explicit Hindi-language exception.

Live testing also exposed malformed reviewer verdicts. The independent review now has its own validation-only system role and a short English verdict contract; it must not answer the student question. A malformed verdict gets one bounded repair against the same authorized draft and evidence, without regenerating or releasing the draft. A genuine negative verdict remains negative, provider quota/auth errors propagate, and persistent verdict-protocol failures produce `INVALID_REVIEW` rather than pretending the question itself was unverifiable.

## Automated checks

82 backend tests passed, including HTTP-level recovery from a missing response field, reviewed code with absent isolation and a visible disclaimer, bounded malformed-JSON fallback, example-contract validation and continued rejection of incorrect output/timeouts. Existing private-file, enrollment, source authorization, citation and grading tests also passed. Two Render startup/health tests passed. No frontend or database schema changes.

Production verification for the final release is recorded below after deployment; passing mocks alone does not establish live response quality.
