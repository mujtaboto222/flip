// Public viewer entry (/p/<slug>#k=<secret>). Built in Phase 5.
// Rule from day one: read the fragment once, then remove it from the address bar so it is not
// copied into screenshots of the URL, analytics or error reports. The fragment is never sent over HTTP.
const fragment = new URLSearchParams(location.hash.slice(1));
const linkSecret = fragment.get('k');
if (location.hash) history.replaceState(null, '', location.pathname + location.search);

const root = document.getElementById('viewer')!;
root.textContent = linkSecret ? 'Opening portfolio…' : 'This portfolio link is incomplete.';
