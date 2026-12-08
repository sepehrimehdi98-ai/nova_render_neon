# Nova course analytics, league, and exam results

- Teacher → Progress: choose a course to see the connected score chart, class metrics, weighted league and **important** exams. Select a course member directly beside the course filter to see that member’s individual report without losing the class trend or league. Existing date filters, member drill-down, HTML/CSV/JSON reports and the personal progress report remain available.
- Teacher → Exams → Create exam: The exam builder adds only an **important exam** checkbox. Newly marked exams use equal default weight (1); previously stored weights are preserved. The league normalizes weights against the sum of all published important exams in the course. Unmarked exams retain the standard analysis on the Exams page. They do not appear in reports rendered on Progress or get the new important-exam answer sheet. Full export remains available.
- Student → Progress: the course selector switches both the original analytics and private league card. Students receive only their own rank and score; student access still requires active enrollment. A ranked result appears after all counted exams have ended and their results are released. Equal rounded scores share a rank; missing exams are not assigned zero. The dashboard compares the two latest closed, released important results in the selected course over 90 days. The result is a difference in percentage points, not a percent growth rate.
- Student → Exams → View result: score and the ordinary publication setting remain intact. The correct/wrong/unanswered breakdown is available after the exam closes and the new filterable answer sheet requires the important flag and released results. Ordinary exams retain the existing analysis in the same Exams route after closure and release. Progress also embeds the important result directly: the student sees their released answer sheet and the teacher sees course exam grades.
- The migration adds only the optional `nova_exam_league` metadata table; it does not rewrite existing attempts or courses. Authenticated encrypted snapshots created before the table existed can still be restored while other missing tables remain errors.

## Isolated validation
```sh
node --test --test-isolation=none backend/test/{course-league,cross-role-assessment,backup-safety}.test.js
npm test
npm run build:portals
NOVA_BROWSER_TOOLS=/path/to/node_modules NOVA_CHROMIUM_PATH=/path/to/chromium node scripts/course-league-browser-check.cjs
```
The browser check creates two synthetic courses and four sample exams in an in-memory database (regular exercise, Python midterm and final, and a distinct logic exam). It also creates a fifth, draft exam through the teacher UI. No demonstration records are added to the live database.
