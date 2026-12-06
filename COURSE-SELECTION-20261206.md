# Course selection in student and teacher portals

The existing catalog now has a prominent labeled native course selector, compact course metadata/cover and accurate chapter, published-lesson and exam counts. Chapter authoring, lessons, exams and role permissions retain their existing behavior. No mock progress or teacher/student counts are introduced.

## Navigation and fixes

- Only the server-authorized course list is selectable. Unassigned course catalog requests remain forbidden.
- Course and chapter are recorded in the URL. Reload and direct links restore an authorized selection.
- Changing course clears previous catalog data, chapter/filter/search state and an open edit dialog. Aborted or delayed responses cannot replace a newer selection.
- Course metadata remains separate from the catalog request. Loading, no-assignment and retry states are explicit.
- Student lesson links, back navigation, breadcrumbs and next-lesson links retain the course. Portal header links and the teacher mobile menu retain the selected course when entering exams.
- Teacher course initialization honors the URL rather than always selecting the first course.
- Responsive rules apply to the shared course selector/catalog, with compact summaries, wrapping controls and touch-sized primary actions.

## Verification

`npm test` and `npm run build:portals` passed (all three portals type-checked and built).

A real Chromium run against the built portals and a real isolated in-memory backend verified: two assigned courses per role, URL reload, changing courses, clearing a search filter, a deliberately delayed response during rapid switching, student lesson/back navigation, teacher lesson editing, both exam navigation paths including the teacher mobile menu, forbidden access to an unassigned course, and admin course review/create smoke checks. Browser JavaScript errors were checked.

Desktop 1440px, tablet 820px and mobile 390px screenshots were captured for each student/teacher portal and visually reviewed. Additional 320px and 1024px widths were checked for horizontal page overflow. Admin review/create also received responsive smoke checks at 390/820/1440px. These are Chromium viewport checks, not a claim that every physical device or browser engine has been tested. Screenshots use synthetic local demo accounts/content; production learning records were not modified.

Reproduce the browser checks (after building portals):

```sh
npm install --prefix /tmp/nova-browser @sparticuz/chromium playwright-core
NOVA_SCREENSHOTS=/tmp/nova-course-screenshots node scripts/course-catalog-browser-check.cjs
```

Optional `NOVA_BROWSER_TOOLS` points to the installed node_modules directory. Test tools are outside the application dependency tree. No CDN/hosting/billing changes are included.
