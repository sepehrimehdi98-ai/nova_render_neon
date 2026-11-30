# AI answer quality — 2026-11-30

## Problem and intended behavior

The live audit found that a student could successfully discuss a practice label, then receive a withheld answer when asking to recall it with the sentence “It is not the workshop code from the lesson.” The old citation heuristic matched the words “from the” even though the question explicitly excluded the lesson. A reworded question recalled the label correctly.

This release focuses on AI answers, retrieval and authorized context. It does not redesign the portals, change enrollment or authentication, migrate the database, enable paid embeddings, switch models, change provider credentials, or enable code execution on the web server.

## Changes

| Area | Result |
| --- | --- |
| Citation policy | Source requests are recognized by source nouns and clause context. Negated source mentions and ordinary conversation recall no longer automatically require document citations. Explicit source questions still require valid IDs; invented citations remain rejected. |
| Conversation context | Up to 24 recent authorized records are considered. Up to eight relevant/recent records are selected within a 10,000-character text budget. Original user turns are used rather than an AI-generated memory summary. Explicit beginner preferences and remembered labels can survive beyond the old four-turn student window. |
| Reviewer context | The student reviewer receives the same bounded history as the answer generator. It is told that an exact fact from authorized conversation history does not need a document citation. Source facts still need support. |
| Retrieval | Existing vectors are combined with a bounded bilingual lexical score. Persian letter/digit variants and a small, auditable Python concept vocabulary improve matching across English/Persian and common paraphrases. Exact query terms carry more weight than expansions. |
| Document grounding | Dedicated document Q&A now uses at most three selected page excerpts, each at most 2,200 characters, instead of sending the entire extracted document. Original page numbers and document identity are retained. Broad summaries use beginning/middle/end coverage; specific questions select relevant pages and passages. |
| Teaching guidance | Prompts respond to explicitly stated level and confusion. They encourage a direct explanation, a useful hint for practice, and at most one optional comprehension check. Exact-format and brief requests take precedence. No grades, mastery or learner attributes are invented. |
| Persian responses | Consistent technical terminology and literal-code preservation are reinforced. Dedicated document answers now use the existing bounded validation/repair mechanism too. Structured citation IDs are not mistaken for unwanted English prose. Observed accented foreign-language fragments in Persian prose are rejected unless explicitly requested; literal code is preserved. |
| Citation presentation | Valid internal reference IDs in prose are replaced with readable titles and page/section labels. Source metadata, URLs, inline/fenced code and exact unrelated identifiers remain unchanged. Document citation previews select a relevant passage within the evidence instead of always taking its opening text. |

The hybrid score is 65% existing cosine similarity and 35% normalized lexical coverage. The vocabulary is intentionally small; this is not a new semantic embedding model. Source approval, visibility, ownership and revocation checks remain authoritative. Existing source vectors do not need to be rebuilt.

## Boundaries and costs

- Context selection and query expansion are deterministic and add no external requests. History remains account/course/thread or lesson scoped. Student historical evidence is filtered for current source approval, document ownership and lesson access before use.
- No permanent memory table or model-generated memory summary is introduced. History outside the bounded recent window can still be unavailable. This is improved context selection, not unlimited memory.
- Existing token budgets and model/provider routing are retained. Dedicated document Q&A may make one bounded repair attempt after invalid shape, citations or language, matching the other teacher flows. There is no unconditional extra review call for every teacher answer.
- A valid reference ID is not proof that every generated claim is true. Student factual review remains a model-based check; teacher content still requires review and explicit approval/publication.
- Code proposals remain unexecuted until a supported isolated runner is available. Nothing in this release executes untrusted Python on the API host.
- Partial document summaries must be described as based on the supplied excerpts. The maximum-page/excerpt budget means complete coverage is not guaranteed.

## Verification

`backend/test/ai-answer-quality.test.js` is included in the ordinary backend test command. It exercises:

1. The exact live citation regression, positive source questions, negations, mixed clauses and Persian requests.
2. Citation-label cleanup with overlapping IDs, literal code, URLs and source provenance preservation.
3. A fixed multilingual/paraphrase retrieval corpus, including Arabic/Persian letter variants and rare identifiers.
4. Older relevant conversation selection, recent-turn retention, explicit learner level and text-budget limits.
5. Hybrid retrieval when the existing vectors have no cross-language overlap, followed by source revocation.
6. Rejection of observed Vietnamese translation debris in Persian prose, with preservation of explicitly requested names and literal code.
7. The real local HTTP routes and worker with controlled provider replies: older private context reaches generation and review; revoked evidence is excluded; another role cannot retrieve the job; uncited source answers are still withheld; Persian document replies repair once and retain the correct source page.

Local verification passed: 77 backend tests, the complete root test command (including note-autosave lifecycle checks), TypeScript and all three production portal builds, and all three Render gateway/startup checks. Controlled-provider checks do not replace live model evaluation.

Local release checks:

```bash
npm test
npm run build:portals
node --test --test-isolation=none scripts/render-gateway.test.cjs scripts/render-startup.test.cjs
```

The Render startup test's AI-routing mock was updated to match the existing startup dependency. No production startup behavior was changed.

Automated provider replies are controlled test doubles. After deployment, separately verify real requests and wait for terminal results: exact conversation recall, Persian explanation, a paraphrased file question, an unknown fact, a source-dependent answer with citations, and a builder proposal that does not auto-apply. Record actual answers, model repair/fallback, latency, failures and test-data cleanup in the release report. A green health endpoint alone is not an AI quality test.

## Rollout and rollback

The authorized `main` push automatically deploys all four existing Render services. Wait until the intended commit is live, then check API health and real AI answers. This release requires no environment changes or schema migration. Reverting this commit restores the earlier AI behavior without a data-format migration; it does not remove test conversations or other user data.

## Remaining evaluation work

The concept vocabulary does not cover arbitrary paraphrases, all Persian morphology or all programming topics. Expanded context should be measured on longer conversations and adversarial documents. Teaching quality and Persian fluency require human review across a larger fixed question set; prompt guidance alone cannot certify an improvement on every answer. Browser/mobile UI, load testing, induced provider outages and isolated code-runner execution are outside this release's answer-quality verification.

## First deployed evaluation and follow-up

Commit `51aa3f2` became live on all four services. Real API requests confirmed the original citation regression was fixed and a student label remained available after four intervening greeting jobs. Greetings still made zero provider calls. Unknown document facts were acknowledged as missing, and AI summary proposals did not change draft revisions or published versions.

Human review found an imprecise Persian explanation, an unrelated Vietnamese phrase in a document answer, and a citation preview showing introductory filler instead of the answer-bearing passage. The follow-up strengthens the assignment/comparison guidance, rejects unrequested accented translation fragments, and selects relevant citation previews. The fixed corpus and local HTTP regression now cover the latter two failures. This is why language-script presence and a successful job status are not sufficient quality checks. Final live follow-up results are recorded separately below when verified.

## Verified final live follow-up

Application commit `1cce92cedbe862f50299649a65cebf2438980825` is live on the API, student, teacher and admin services. All four health endpoints returned HTTP 200; the API reported PostgreSQL and AI readiness. Authentication succeeded for each supplied role.

Real provider requests were submitted and polled to completion. Final checks passed for:

- Student explanation of reassignment and the exact original citation-regression wording, returning the newly supplied practice label.
- Persian assignment/equality explanation after the terminology refinement.
- A Persian paraphrase over an English passage near the end of a long uploaded document. The response had source metadata, a supporting excerpt containing the actual loop passage, readable references and no accented foreign-language debris.
- An unspecified classroom number correctly acknowledged as missing from the document.

The earlier deployed evaluation also verified recall after four intervening zero-provider greeting jobs, a review-only summary proposal, unchanged draft/published versions, and student denial from teacher tools. The follow-up did not change those mechanisms. The final model answers were reviewed as samples, not treated as proof of general accuracy.

The synthetic test course was archived again and all three testing sessions logged out. Temporary local credential and cookie files were removed. The separate release report retains actual responses, checks, timing and initial failures for review. This documentation-only verification commit skips Render deployment; the running application remains the verified code commit above.
