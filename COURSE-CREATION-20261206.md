# Admin course creation — 2026-12-06

The admin navigation now separates Create Course from course review/publication. The responsive RTL wizard follows the approved blue/white layout and supports course details, a cropped 16:9 image, teachers, ordered topics, students and a final access review. Existing drafts can be reopened from course review. Save-and-continue commits the current draft before moving forward.

## Access and persistence

All active teacher/student accounts are available for assignment. Members have their existing role capabilities only within their assigned course. Student content remains gated by active enrollment and publication. Dates are educational scheduling metadata, not access-expiry rules. Publication remains in course review and requires a published lesson.

An additive nova_course_settings table stores metadata and an optimistic revision. Course setup saves metadata, modules and memberships atomically, records an audit event and rejects stale metadata/structure revisions. It prevents cross-course module reuse and deletion of topics containing lessons/exams. Enrollment withdrawal preserves learning history. No other course membership is changed.

Covers are compressed PNG/JPEG/WebP, checked for MIME/magic bytes and bounded in size. Authenticated image delivery uses the existing course scope and private no-store caching. Image CSP permits data/blob previews; script policy is unchanged.

## Validation

Backend integration covers admin-only writes, invalid role/date/module/image input, atomic rejection, saved metadata/members/topics, stale edits, publication gating, image delivery and membership revocation. A real Chromium session exercises all five steps, save/reopen, teacher/student assignment and absence of the old form; a 390px mobile viewport is checked for page overflow and JavaScript errors. All three portals are built with type checking.

## Hosting

The inspected Render student service is a free Docker web service in Oregon, with cache.profile=no-cache. Browser asset caching and gzip exist; Render edge caching is not enabled. Render documents edge caching as unavailable for free web services: https://render.com/docs/web-service-caching . No hosting plan or billing changes were made.
