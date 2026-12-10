// A tab-local UI hint only. The server still verifies every session.
const key = (role: string) => 'nova:had-session:' + role;
export function hadPortalSession(role: string) {
  try { return sessionStorage.getItem(key(role)) === '1'; } catch { return false; }
}
export function rememberPortalSession(role: string) {
  try { sessionStorage.setItem(key(role), '1'); } catch { /* Storage is optional. */ }
}
export function forgetPortalSession(role: string) {
  try { sessionStorage.removeItem(key(role)); } catch { /* Storage is optional. */ }
}
