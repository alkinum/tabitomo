export const APP_VISIT_KEY = 'tabitomo.web.app-visited.v1';
let visitedInThisSession = false;

export function hasVisitedApp(): boolean {
  if (visitedInThisSession) return true;
  try {
    // Preserve the direct-to-app experience for existing users after migration.
    return localStorage.getItem(APP_VISIT_KEY) === 'true' || localStorage.getItem('tabitomo_ai_settings') !== null;
  } catch { return false; }
}

export function rememberAppVisit(): void {
  visitedInThisSession = true;
  try { localStorage.setItem(APP_VISIT_KEY, 'true'); } catch { /* Private browsing may disable persistent storage. */ }
}
