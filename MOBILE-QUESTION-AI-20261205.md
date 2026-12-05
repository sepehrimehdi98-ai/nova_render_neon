# Question cards and mobile AI follow-up — 2026-12-05

## Released behavior

- Exam and practice-quiz questions share a rounded question card with a number badge, readable prompt/image/code and a two-column choice grid. Active exams retain autosave, bookmarking, clear-choice, timer and review/submit flow.
- Completed reports display every option. The learner's incorrect selection is red with a cross and a text label; the correct option has a filled green circle, check and label. Correct selections are marked as both chosen and correct. Hidden answer keys remain hidden until the public exam deadline and teacher result release; correctness is never revealed during an active attempt.
- Student and teacher writing areas start at one line and grow to a bounded height. Keyboard viewport changes reduce the writing area's cap instead of consuming the full visible page. Advanced web/source controls are collapsed by default, while attachments and sending remain accessible.
- Failed jobs are no longer rendered repeatedly as assistant answers. Only jobs submitted in the current visit create a transient, dismissible notice; typing or starting a new conversation clears it. Polling does not re-announce the same failed job. Both assistants open on a blank conversation, with saved threads available deliberately through history.
- The historical automatic code-execution paragraph is stripped only from displayed prose, not from literal code strings. Internal non-execution metadata remains truthful; no execution claim was added.
- Credit exhaustion (HTTP 402) joins daily quota failure in bounded failover to configured backup credentials. Empty accounts get a short cooldown; authentication failures are not silently rerouted. All configured free accounts can still run out of capacity.
- Explicit public-web requests in Persian/English are recognized in student, teacher conversation and lesson-builder flows. Asking about binary search or searching an attached local file does not itself trigger a web request. File ownership and citation checks remain enforced.
- Test-chat cleanup now subtracts only removed turns inside the current application-throttle window, preserving unrelated recent usage.

## Checks

Backend routing, privacy, web-intent, presentation and workflow tests pass. Frontend typechecking and all three production portal builds pass. Component rendering checks cover wrong/correct choice mapping, hidden keys, a single selected radio, clearing a choice, collapsed composer controls and safe removal of the old disclaimer. Keyboard-height calculations are checked with a reduced mobile viewport and long input. These automated checks do not substitute for a physical-device keyboard test.

## Live presentation data confirmed

The production presentation course contains four lessons, three exams and five learners. Student and teacher APIs returned the expected records; the example completed student exam had six correct, one wrong and one unanswered question (75%, 15/20). Teacher class reports returned five learners with varied completion/activity and scores. These remain explicitly synthetic presentation data.

## Live release verification

Code commit `f332014913cc9eda5bbee2abada2c027ab1aec7a` became live on the API, student, teacher and admin Render services.

- Six real AI requests finished successfully: student file, web and fenced-code responses; teacher file and web responses; and lesson-builder document consultation. Jobs were polled to their final state and their returned content was inspected.
- Distinct private documents contained 25 minutes for the student and 35 for the teacher. Both assistants answered their own value and returned the matching document/page citation. The lesson builder also read the teacher's 35-minute value and suggested a relevant learning objective without modifying a lesson.
- Both assistants retrieved a public `docs.python.org` page (`webStatus: retrieved`) and correctly explained that `range(3)` yields 0, 1, 2. This verifies public web retrieval, not unrestricted access to every website.
- Teacher requests encountered `AI_DAILY_LIMIT` on the preferred model and completed through the configured free backup. HTTP 402 credit exhaustion and cooldown are covered by backend tests; this live sample exercised daily quota failover.
- The student returned a correct `for i in range(3): print(i)` fenced example without the old disclaimer. Its exact code was independently executed during verification and printed 0, 1, 2 on separate lines. Nova itself truthfully reported `not_executed` internally because its isolated execution runtime is unavailable; this follow-up did not add a runtime.
- A student request referencing the teacher's private document was rejected with HTTP 403 before generation.

86 backend tests and 18 frontend/support/component tests passed, with all three portal builds and typechecking successful. Mobile behavior was checked through component rendering and keyboard viewport calculations; physical-phone visual testing remains outstanding.

Test-chat cleanup is restricted to identified QA/test conversations in the three authorized presentation accounts; genuine conversations and learner records are retained.

Cleanup completed: four identified test conversations and 32 associated jobs removed; the final admin preview reported zero remaining test-chat candidates.

