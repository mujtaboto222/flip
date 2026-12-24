// Public viewer entry (/p/<slug>#k=<secret>). No sign-in, no React, no third-party scripts.
// The fragment is read once and removed from the address bar, so it is not copied into screenshots of
// the URL, analytics or error reports. The fragment is never sent over HTTP; keys never leave this page.
import { initializeApp } from 'firebase/app';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { deriveShareKeys } from '../crypto';
import { APP_ORIGINS, FIREBASE_PROJECTS, type FirebaseEnv } from '../shared/firebase-projects';
import { BRAND } from '../shared/config';
import { startAppCheck } from '../shared/app-check';
import { openManifest, openPhoto, photoKey, type Manifest } from '../shared/publish';
import { type PhotoSource } from './book';
import { renderReader } from './reader';
import { deviceKind, seePages, startVisit } from './visit';
import '../shared/fonts.css';
import './book.css';
import './viewer.css';

const fragment = new URLSearchParams(location.hash.slice(1));
const linkSecret = fragment.get('k');
if (location.hash) history.replaceState(null, '', location.pathname + location.search);

const env = import.meta.env;
const target = (env.VITE_FIREBASE_ENV || 'dev') as FirebaseEnv;
const app = initializeApp(FIREBASE_PROJECTS[target]);
startAppCheck(app, target);
const functions = getFunctions(app, 'europe-west1');
if (env.VITE_USE_EMULATORS === 'true') connectFunctionsEmulator(functions, '127.0.0.1', 5001);

const root = document.getElementById('viewer')!;
const embedded = (() => { try { return window.top !== window.self; } catch { return true; } })();
if (embedded) document.documentElement.classList.add('embedded');
const slug = location.pathname.match(/^\/p\/([a-z0-9-]{3,40})\/?$/)?.[1] ?? '';

type Opened = { pid: string; vid: string; mode: string; wrappedVK: string; manifestUrl: string; watermark: boolean; publicSecret?: string; viewToken?: string };
const projectId = FIREBASE_PROJECTS[target].projectId;
const viewEndUrl = env.VITE_USE_EMULATORS === 'true' ? `http://127.0.0.1:5001/${projectId}/europe-west1/viewEnd` : `https://europe-west1-${projectId}.cloudfunctions.net/viewEnd`;
const device = deviceKind();
type First = { mode: string; needsPassword?: boolean; pwSalt?: string } & Partial<Opened>;

function message(title: string, detail = '') {
  root.className = 'state';
  root.innerHTML = '';
  const box = document.createElement('div'); box.className = 'msg';
  const h = document.createElement('h1'); h.textContent = title; box.append(h);
  if (detail) { const p = document.createElement('p'); p.textContent = detail; box.append(p); }
  root.append(box);
}

const fnError = (e: unknown) => {
  const c = (e as { code?: string }).code ?? '';
  const msg = String((e as { message?: string }).message ?? '').replace(/\s*\[\d+\]$/, '');
  return { code: c.replace('functions/', ''), msg };
};

async function retry<T>(f: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await f(); } catch (e) { if (i + 1 >= tries) throw e; await new Promise(r => setTimeout(r, 400 * 2 ** i)); }
  }
}

async function fetchBytes(url: string) {
  const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

function photoSource(m: Manifest, psk: CryptoKey, proof: string | undefined): PhotoSource {
  const call = httpsCallable<unknown, { urls: Record<string, string> }>(functions, 'photoUrls');
  return {
    async load(ids, onPhoto) {
      const out = new Map<string, Blob>();
      for (let i = 0; i < ids.length; i += 24) {
        const batch = ids.slice(i, i + 24);
        const { data } = await call({ slug, proof, versionId: m.vid, assetIds: batch });
        // At most 6 downloads at a time.
        const queue = [...batch];
        await Promise.all(Array.from({ length: 6 }, async () => {
          for (let id = queue.shift(); id; id = queue.shift()) {
            const url = data.urls[id];
            if (!url) continue;
            try {
              const sealed = await retry(() => fetchBytes(url));
              const plain = await openPhoto(await photoKey(m, psk, id), id, sealed);
              const blob = new Blob([plain as BlobPart], { type: 'image/jpeg' });
              if (onPhoto) onPhoto(id, blob); else out.set(id, blob);
            } catch { /* this photo shows as unavailable; the rest still load */ }
          }
        }));
      }
      return out;
    },
  };
}

function askPassword(error = ''): Promise<string> {
  root.className = 'state';
  root.innerHTML = `<form class="msg pw"><h1>This portfolio is protected</h1><p>Enter the password you were given.</p>
    <input type="password" autocomplete="off" required aria-label="Password"><p class="err" role="alert"></p><button type="submit">Open</button></form>`;
  const form = root.querySelector('form')!, input = form.querySelector('input')!;
  form.querySelector('.err')!.textContent = error;
  input.focus();
  return new Promise(resolve => form.addEventListener('submit', e => {
    e.preventDefault();
    form.querySelector('button')!.disabled = true;
    form.querySelector('button')!.textContent = 'Opening…';
    resolve(input.value);
  }, { once: true }));
}

async function start() {
  if (!slug) return message('This portfolio link is incomplete.');
  if (!globalThis.crypto?.subtle) return message('This portfolio cannot be opened here.', 'Encrypted portfolios need a secure (https) page. Open the link directly instead.');
  message('Opening portfolio…');
  const open = httpsCallable<unknown, First>(functions, 'openPortfolio');
  let first: First;
  try { first = (await open({ slug, embedded, device })).data; } catch (e) {
    const { code, msg } = fnError(e);
    if (embedded && code === 'permission-denied') return message('This portfolio cannot be shown here.', 'Open it directly from its link instead.');
    return message(code === 'not-found' ? 'This portfolio is not available.' : 'This portfolio could not be opened.', code === 'not-found' ? 'The link may have been withdrawn by its owner.' : msg);
  }

  let opened: Opened, keys: Awaited<ReturnType<typeof deriveShareKeys>>;
  if (first.mode === 'public' && first.publicSecret) {
    keys = await deriveShareKeys(first.publicSecret);
    opened = first as Opened;
  } else {
    if (!linkSecret) return message('This portfolio link is incomplete.', 'Ask the sender for the full link.');
    let error = '';
    for (;;) {
      try {
        const password = first.needsPassword ? await askPassword(error) : undefined;
        if (first.needsPassword) message('Opening portfolio…');
        keys = await deriveShareKeys(linkSecret, password !== undefined ? { value: password, salt: first.pwSalt! } : undefined);
        opened = (await open({ slug, proof: keys.accessProof, embedded, device })).data as Opened;
        break;
      } catch (e) {
        const { code, msg } = fnError(e);
        if (first.needsPassword && (code === 'permission-denied' || msg === 'Empty password')) { error = 'That password did not work.'; continue; }
        if (code === 'resource-exhausted') return message('Too many attempts.', 'Try again in 15 minutes.');
        return message('This portfolio could not be opened.', code === 'permission-denied' ? 'The link is incomplete or has been replaced by a newer one.' : msg);
      }
    }
  }

  let m: Manifest;
  try {
    m = await openManifest(await retry(() => fetchBytes(opened.manifestUrl)), opened.wrappedVK, keys.psk, opened.pid, opened.vid);
  } catch {
    return message('This portfolio could not be opened.', 'Reload the page to try again.');
  }
  document.title = m.title || 'Portfolio';
  // Our icon in the browser tab only where the book also says who made it.
  if (opened.watermark) document.head.append(Object.assign(document.createElement('link'), { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' }));
  startVisit(opened.viewToken, viewEndUrl);
  renderReader(root, m, photoSource(m, keys.psk, opened.mode === 'public' ? undefined : keys.accessProof), opened.watermark ? BRAND.watermark : null,
    { embedded, fullHref: location.pathname + (linkSecret ? `#k=${linkSecret}` : ''), onPages: seePages,
      privacyHref: `${env.DEV ? '' : APP_ORIGINS[target]}/privacy`, confidential: opened.mode !== 'public',
      report: (reason, detail, email) => httpsCallable(functions, 'reportPortfolio')({ slug, reason, detail, ...(email ? { email } : {}) }).then(() => undefined) });
}

void start();
