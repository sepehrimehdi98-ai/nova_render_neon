# Nova — Login and role-action consistency verification

Date: 7 December 2026. Scope: independent administrator, teacher and student accounts; private data boundaries; shared workflow effects; persistence and concurrency. This report describes executed checks, not expected output.

## Results

| Layer | Executed checks | Result |
|---|---|---|
| Existing automated suite | `npm test`: 130 tests | 130 passed, zero failed |
| Integrated backend suite with new regression | `npm --prefix backend test`: 98 tests | 98 passed, zero failed; overlaps the existing suite |
| Final six-account regression | `node --test backend/test/role-action-consistency.test.js`: 145 HTTP checks | Passed, including added password re-login and session expiry checks |
| Live portals on Render / production data store | 72 HTTP checks with six independent real accounts | Passed; temporary records removed |
| Isolated concurrency / recovery | 12 learners, 180 requests including repeated exam submissions | Zero errors, no duplicate scores or submission audit records |
| Teacher/admin browser workflow | Real Chromium, widths 390 / 820 / 1440 | Passed; zero JavaScript errors |
| Student browser resilience | Real Chromium, widths 320 / 390 / 844 / 1440 and short landscape layouts | Passed; zero JavaScript errors |

The automated totals overlap: the permanent suite now contains 131 tests (130 existing plus the new six-account regression), not the sum of all rows above. No paid AI calls were made.

## Login and session safety

The new regression uses normal password authentication with demo access disabled, two accounts per role and actual role-specific portal gateways. All six logins arrive concurrently; IDs remain distinct and the role is loaded from stored user data despite a forged role field. Wrong passwords, SQL-style login strings, demo-role bypass, wrong-role login, tampered cookies and another role's cookie are rejected. Anonymous requests and untrusted-origin writes are rejected.

Cookies are HttpOnly, SameSite=Strict and host-only; Secure was also verified on live HTTPS portals. Session expiration, logout, disabled accounts and password rotation invalidate the affected sessions. Two sessions belonging to the account that changes its password become unusable; another user's session remains valid. The old password stops working and the new password works. Administrator-only user management and secondary-admin creation remain inaccessible to both teachers and students.

## Actions produce the intended shared effects

An administrator creates a course and assigns both teachers and students. Either assigned teacher can work on that course; either administrator sees and manages the shared records. Students cannot create courses, publish lessons or create shared class events.

Teacher-created content remains a draft until publication. Two different teachers editing the same draft concurrently yield one successful write and one 409 conflict. A stale publication is rejected; publishing the winning revision exposes exactly that version to both students.

Class events created by either administrator or either teacher appear in both students' planners and in both staff roles' event views. A student's personal plan remains private and cannot be overwritten by the other student.

Two students submit different answers to a weighted exam. Scores are computed on the server as 25% and 75%, despite supplied score/userId fields. Duplicate submissions preserve the original answers and generate exactly one submission audit record per student. Both administrators and both teachers see exactly two learners and a 50% average. Revoking the second student's enrollment immediately denies course/lesson/attempt access and changes the active-class average to 25%; restoring enrollment restores access to the existing 75% result.

Private notes, personal plans and lesson notes remain separate even within the same role. Supplying another user's note ID cannot overwrite or delete that note. A stale lesson-note revision is rejected. After closing and reopening the application and its SQLite store, all six valid sessions, both distinct exam results and private lesson notes remain intact.

## Live verification and cleanup

The existing and second administrator, teacher and student accounts were used through their matching public portals. Each role's two accounts saw identical course IDs. A temporary personal note was created in each second account; it was visible only to its owner among all six accounts, and an attempted cross-user overwrite was rejected.

The second teacher added one explicitly labeled temporary library item in an existing shared course. Both administrators, both teachers and both students read the identical item from the shared store. The item was then deleted and its absence verified from every account. All three temporary private notes were deleted and checked, and only the verification sessions were logged out. Cleanup completed with zero errors. Existing grades, published lessons, passwords and other people's sessions were not changed.

## Browser and resilience coverage

The executed publishing browser workflow covers the admin course wizard, membership assignment, chapter creation/movement, teacher lesson creation/publication, admin publication controls, teacher/admin class scheduling, student API visibility, event audit, unpublication and course archiving. Mobile, tablet and desktop layouts stayed within the viewport.

The student browser workflow covers failed autosave, reload with an unsaved draft, reconnection, concurrent-edit conflict resolution, inert XSS-like note text, the actual Persian RTL report download, failed catalog requests followed by retry, modal keyboard navigation and keyboard-constrained/landscape viewports.

The isolated recovery run also checks file authorization and MIME spoofing rejection, encrypted backup restoration matching all 59 included tables, and abrupt process termination with committed data retained and an unfinished transaction rolled back. Its local 180-request run recorded 141 ms p95; this is a local measurement, not production capacity.

## Limits and next step

No defect requiring an application behavior change was found in the covered paths. This update adds a repeatable regression to the normal test command. The prior password-work queue remains in place for small-instance memory safety.

The 12-user concurrency run uses an isolated SQLite store. Live checks exercise the production store, but do not constitute a sustained Render/Neon load test or a complete security audit. Production password reset/disable operations were tested only on isolated fixture accounts. AI answer quality and external-provider quotas were outside this run and no AI quota was consumed. A representative staging environment and agreed target concurrency are needed before stating a production capacity guarantee.
