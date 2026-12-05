# Nova presentation preparation — 2026-12-05

## Changes

- Student AI daily quota errors now fail over through configured free backup credentials. A credential already exhausted in this request is skipped, shared keys share cooldown, authentication failures remain explicit, and fallback is bounded. Credit exhaustion also switches to a configured independent backup, with a short credential cooldown to avoid repeated empty-account requests. If all configured accounts are exhausted, the real quota error is returned; the change does not create unlimited capacity.
- The automatic execution-status paragraph was removed from new answers and from rendering historical answers. Internal `code-not-executed` metadata remains accurate; no generated code runs on the API host and no execution claim was added.
- Opening the student assistant starts with an empty conversation. Existing conversations remain available in history. Historical withheld/error answers are excluded from model context, and recovered repeats do not keep displaying the earlier failure as a second answer.
- The student model and reviewer receive the same authorized personal record: name, self-entered learning profile, current-course completed lessons, released exam scores and correct/wrong/unanswered counts, and that student's pending plans. Other students' records, hidden results and assessment answer keys are excluded.
- File attachments use the existing bounded PDF/DOCX/TXT/Markdown extraction and ownership checks. Explicit requests to search the web trigger public retrieval as well as the UI search switch. Retrieved source titles and safe clickable public links appear with the answer. Missing web evidence is disclosed rather than fabricated.
- The teacher progress page clears the previous snapshot on refresh/error, provides Persian connectivity feedback and retry, and displays mobile roster cards so student names and metrics are visible. Course/exam changes cannot leave a previous snapshot presented as current data.
- Submitted exam reports include score/percentage, points, correct/wrong/unanswered totals and question-level status. Answer keys and explanations are released after the exam's public closing time, subject to teacher result visibility. Practice quizzes return their full review after submission, including idempotent repeats.
- Text/code lessons may be published with an explicit `completion.video=false`; the usual video requirement remains for video-based lessons.

## Demonstration package

An authenticated administrator can use **Health and events → Presentation preparation**, or `POST /api/platform/portal/admin/admin/presentation` with `action: "prepare"`.

The operation is transactional and idempotent. It creates a separate, clearly labelled demonstration course:

**نووا — مسیر نمایشی یادگیری پایتون**

Two chapters contain four lessons: variables/output, conditionals, loops, and functions with a study-report project. Each includes explanatory text, executable example, practice and quiz. Three exams include two finished assessments with varied submitted answers and one live assessment. Five learner records, teacher-reviewed exercises, varied completion and synthetic 15-second activity events populate progress reports. Personal study plans and a visible reference source support the AI demonstration. Synthetic users have random unrevealed credentials; existing presenter accounts remain usable. All performance records in this course are explicitly demonstration data, not evidence of real learning.

`GET /admin/presentation` previews the identified test conversations. `action: "cleanup"` requires an explicit list of those IDs, is administrator-only, refuses active jobs, removes related synthetic turns/jobs, and subtracts only removed turns from the test account's application chat counter. It does not erase provider usage or alter unrelated conversations.

## Verification

- 84 backend tests passed, including independent-credential daily failover, opt-out, same-key cooldown, privacy/context, presentation idempotence, cleanup boundaries, actual lesson create/publish/quiz/complete, released/hidden exam reviews, role access and personal-plan create/update.
- The root test suite and all three portal TypeScript/production builds passed. Startup/gateway checks passed.
- Production deployment, live role checks, data preparation and limited real AI/file/web checks are recorded below after the release completes. Automated mocks alone do not prove provider capacity or browser layout.

## Presentation flow

1. Sign in as administrator and select the demonstration course. Open Health and events to inspect readiness and preparation status.
2. In the teacher portal, select that course, open progress, choose a student, compare exam trends and inspect lesson completion/activity. Use the mobile roster cards or the class exports.
3. In the student portal, select the same course. Show a completed exam's detailed report, then open the live exam without submitting if it is reserved for the presentation.
4. Open a lesson, run its short Python example in the browser, and show practice/quiz feedback. Open the personal planner and edit one demonstration study block.
5. Open AI: it should be blank. Ask a personal-progress question, attach a short document, and enable public web search for an official Python reference. Sources should match the question. Avoid repeatedly consuming the free account quota during rehearsal.

## Boundaries

Free provider quota, connectivity, externally retrieved sources and the isolated grading service remain operational dependencies. Source citations and model review are not mathematical proof of correctness. A browser/network error must not be interpreted as a complete current report. No claim is made that every unrelated platform issue has been eliminated.
