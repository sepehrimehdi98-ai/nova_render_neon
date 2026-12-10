# Nova portal error pages

The student, teacher and administrator portals share one status-page design. The requested URL stays in place. There is deliberately no artificial `/504` route that could display a timeout without evidence.

| Situation | Portal behavior |
| --- | --- |
| Missing document route | 404 with Nova's document shell; no authentication lookup. Missing assets and API routes are not replaced with the page. |
| Confirmed wrong portal after credential verification | 403 only for the API's explicit `PORTAL_ACCESS_DENIED` response. Other login errors, such as an unverified origin, stay inline. |
| Session rejected on document entry | The server must return `401 SESSION_REQUIRED`, and the same browser tab must have verified a signed-in session. New visitors and generic login failures see the normal login form. Logout clears the hint. The hint is not an authorization credential. |
| Entry request explicitly returns 503 or 504 | Full-page status outside exam routes. The gateway reports a 504 only for entry requests it timed out before it sent any response. An offline browser, client-side wait limit or a 502 is not called a 504. |
| Retry | A navigation retry rechecks the current entry. A login retry reopens the form without automatically submitting the previous credentials. |
| Exam or other already loaded screen | No global status-page switch, even if an API request fails. An exam entry with service trouble uses an inline message; the existing assessment interactions are unchanged. |

Server-side access checks stay authoritative. Changes cover separate role portals, not Expo/physical devices or the unified local demo's unrelated login screen. If a hosting edge fails before serving the portal shell, it controls that response, not Nova.

## Checks

- `npm run build && npm run build:portals`
- `npm test`
- `node --test scripts/portal-error-pages.test.cjs scripts/render-gateway.test.cjs scripts/render-startup.test.cjs`
- `NOVA_BROWSER_TOOLS=/path/to/node_modules NOVA_CHROMIUM_PATH=/path/to/chromium node scripts/portal-error-browser-check.cjs` (requires Playwright Core and built portals, uses an isolated response fixture)
