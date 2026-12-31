# Synthetic showcase activity enrichment
This is an isolated QA change, **not deployed**. It only appends rows to the
three courses identified by the original synthetic audit seed marker. It
preserves the original 40/60 exam weights, deliberate final absence, existing
exam scores, lesson completion states, media, accounts and monitoring data.

Run the bundled isolated SQLite integration test (no hosted credentials or external media required):

```sh
cd backend
node --test test/showcase-enrich.test.cjs
```

The fixture's placeholder media is used only for data assertions and never served in production. For the operator, the apply command is `NOVA_SHOWCASE_ENRICH_CONFIRM=synthetic-showcase-activity-v2 node scripts/showcase-enrich.cjs apply`.
The same apply command can run only after separate authorization on a hosted
process whose active showcase override has passed the existing database target
guard. The script refuses hosted use when showcase mode is disabled; it never
changes DATABASE_URL. It runs in one transaction, detects the exact marker,
requires the expected synthetic administrator/courses/active learners and
uses its own enhancement marker to prevent duplicate execution.

Rollback, if specifically authorized later, is `node scripts/showcase-enrich.cjs rollback`
with the same confirmation and database selection settings. It validates every
record against the exact manifest before deleting anything. If a synthetic
record has been edited, removed, or acquired foreign-key dependents, rollback
refuses and keeps everything. The enhancement creates no replacement original
records. It does not erase real or unrelated synthetic activities.

The original seed may have gained additional activities after it first ran;
the enrichment skips matching ordinary exam titles, matching personal planner
titles and already-open practice reviews for a given current lesson version.
Existing course league membership, scopes and current final absence are not
changed by these additional ordinary exams.
