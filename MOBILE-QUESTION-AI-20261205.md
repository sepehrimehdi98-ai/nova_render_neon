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

Live AI file/web response results and final cleanup are recorded after deployment below.
