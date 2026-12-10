// The chosen mode survives visits; the current date batch belongs to this tab only.
const MODE_KEY = 'archie.feed-mode.v1';
const POSITION_KEY = 'archie.time-position.v1';
let currentPosition = null;

export function readFeedMode() {
  try { return localStorage.getItem(MODE_KEY) === 'date' ? 'date' : 'shuffle'; }
  catch { return 'shuffle'; }
}

export function saveFeedMode(mode) {
  try { localStorage.setItem(MODE_KEY, mode); }
  catch { /* Storage can be blocked; the current page still works normally. */ }
}

export function clearTimePosition() {
  currentPosition = null;
  try { sessionStorage.removeItem(POSITION_KEY); }
  catch { /* Continue with the in-memory position when storage is unavailable. */ }
}

export function readTimePosition() {
  if (currentPosition) return currentPosition;
  try {
    const saved = JSON.parse(sessionStorage.getItem(POSITION_KEY));
    currentPosition = saved?.version === 1 ? saved : null;
  } catch { /* Keep the same-document fallback when browser storage is blocked. */ }
  return currentPosition;
}

export function saveTimePosition(position) {
  currentPosition = { version: 1, ...position };
  try { sessionStorage.setItem(POSITION_KEY, JSON.stringify(currentPosition)); }
  catch { /* Storage limits must not interrupt browsing. */ }
}

// sessionStorage survives reloads and can be copied from an opener into a new tab.
// Run on every site page so a newly opened Help/Control Panel tab also starts fresh.
const navigationType = performance.getEntriesByType('navigation')[0]?.type;
const siteRoot = new URL('./', import.meta.url);
const onFeed = location.pathname === siteRoot.pathname
  || location.pathname === new URL('index.html', siteRoot).pathname;
if ((navigationType === 'reload' && onFeed)
  || (navigationType === 'navigate' && history.length === 1)) clearTimePosition();
