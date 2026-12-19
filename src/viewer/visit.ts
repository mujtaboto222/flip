// What a viewer tells the owner's analytics when it leaves: seconds the book was on screen, which page
// numbers were seen, and whether the back cover was reached. Nothing else: no address, link or cookie.
let token: string | null = null, endpoint = '';
const seen = new Set<number>();
let shownMs = 0, since: number | null = null, last = false, sent = false;

export function deviceKind(): 'phone' | 'tablet' | 'desktop' {
  const w = Math.min(screen.width, screen.height);
  return w < 600 ? 'phone' : matchMedia('(pointer: coarse)').matches && w < 1100 ? 'tablet' : 'desktop';
}

export function startVisit(viewToken: string | undefined, url: string) {
  if (!viewToken || token) return;
  token = viewToken; endpoint = url;
  if (document.visibilityState === 'visible') since = performance.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { since ??= performance.now(); return; }
    pause(); send();
  });
  addEventListener('pagehide', () => { pause(); send(); });
}
export function seePages(pages: number[], isLast: boolean) {
  for (const p of pages) if (p >= 0 && p < 400) seen.add(p);
  if (isLast) last = true;
}
function pause() { if (since !== null) { shownMs += performance.now() - since; since = null; } }
function send() {
  if (!token || sent) return;
  sent = true;
  const body = JSON.stringify({ token, visit: { seconds: Math.round(shownMs / 1000), pages: [...seen], last } });
  try { if (navigator.sendBeacon?.(endpoint, new Blob([body], { type: 'text/plain' }))) return; } catch { /* fall through */ }
  void fetch(endpoint, { method: 'POST', body, keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'text/plain' } }).catch(() => undefined);
}
