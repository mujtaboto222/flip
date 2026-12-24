// Public site: landing page, demo book and legal pages. No sign-in, no Firebase, no third-party scripts.
import { BRAND, LEGAL } from '../shared/config';
import { renderReader } from '../viewer/reader';
import { demoBook } from './demo';
import { featureArt } from './feature-art';
import { landingBook } from './landing-book';
import { LEGAL_PAGES } from './legal';
import { LEGAL_PATHS } from './legal-paths';
import '../shared/fonts.css';
import '../viewer/book.css';
import '../viewer/viewer.css';
import './site.css';

const root = document.getElementById('site')!;
const path = location.pathname.replace(/\/+$/, '') || '/';
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const header = `
  <header class="s-top"><a class="s-brand" href="/">${esc(BRAND.name)}</a><span class="s-sp"></span>
    <a href="/demo">Demo</a><a href="/signin">Sign in</a><a class="s-btn" href="/signup">Create your portfolio</a></header>`;
const footer = `
  <footer class="s-foot"><span>© ${new Date().getFullYear()} ${esc(BRAND.name)}</span><span class="s-sp"></span>
    <a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/dpa">Data processing</a><a href="/patient-consent">Consent form</a><a href="/report">Report a portfolio</a><a href="/licenses.txt">Licences</a>${BRAND.supportEmail ? `<a href="mailto:${esc(BRAND.supportEmail)}">Contact</a>` : ''}</footer>`;

const landingHeader = `
  <header class="s-top"><a class="s-brand" href="/">${esc(BRAND.name)}</a><span class="s-sp"></span>
    <a href="/demo">Demo</a><a class="s-in" href="/signin">Sign in</a></header>`;

function landing() {
  document.title = `${BRAND.name} · Create your digital portfolio`;
  root.className = 's-page s-home';
  root.innerHTML = `${landingHeader}
  <main>
    <section class="s-hero">
      <div class="s-hero-text">
        <h1>Create your digital portfolio</h1>
        <p class="s-lead">In the digital era, present yourself in a professional, up-to-date manner.</p>
        <div class="s-cta"><a class="s-btn big" href="/signup">Create your portfolio</a><a class="s-link" href="/demo">Open the demo book</a></div>
      </div>
      <div id="hero-book" class="s-hero-book"></div>
    </section>

    <section class="s-grid" aria-labelledby="features-h">
      <h2 id="features-h">One book for every kind of dentistry</h2>
      <div><canvas data-art="compare" aria-hidden="true"></canvas><h3>Before and After, side by side</h3><p>Each case opens as its own spread, matched view by view. Move any photo if you prefer another arrangement.</p></div>
      <div><canvas data-art="sort" aria-hidden="true"></canvas><h3>Sorted on your computer</h3><p>Portraits, close-ups and radiographs are sorted by a model that runs in your browser. Nothing goes to an outside AI service.</p></div>
      <div><canvas data-art="magazine" aria-hidden="true"></canvas><h3>Set like a magazine</h3><p>Your case notes flow into the space around the photographs. Pick a template, a cover, a colour and a type style.</p></div>
      <div><canvas data-art="lock" aria-hidden="true"></canvas><h3>Encrypted before upload</h3><p>Photos and case notes are encrypted in your browser with keys only you hold. If you make a book public, anyone can open it, including us.</p></div>
      <div><canvas data-art="privacy" aria-hidden="true"></canvas><h3>Privacy tools built in</h3><p>Crop and adjust photos, and cover eyes, faces or names. A shared book gets the covered copy. Always check it before you share.</p></div>
      <div><canvas data-art="share" aria-hidden="true"></canvas><h3>Share your way</h3><p>Private links, password-protected links or public pages, with QR codes, website embedding and PDF export.</p></div>
    </section>

    <section class="s-steps">
      <h2>From photos to a finished book</h2>
      <ol>
        <li><strong>Add your cases</strong> Drop or paste photos into Before and After. They are encrypted on your computer as they upload.</li>
        <li><strong>Build a portfolio</strong> Choose the cases and a design, then adjust the text and photos for this book only.</li>
        <li><strong>Publish and share</strong> Send the link or the QR code. Readers open the book in their browser, on any device.</li>
      </ol>
      <a class="s-btn big" href="/signup">Create your portfolio</a>
      <p class="s-note">Free to start. Building is done on a desktop or laptop.</p>
    </section>

    <section class="s-fine">
      <h2>Your responsibility, our safeguards</h2>
      <p>You need each patient’s written consent, and you confirm it for every case you add. A <a href="/patient-consent">sample consent form</a> is ready to print. Use the privacy tools to remove anything that identifies a patient before sharing, and check the advertising rules for dentists where you practise. Cases are stored in the European Union (Belgium). Read the <a href="/privacy">Privacy Policy</a> for details. The people and cases in the book above are invented.</p>
    </section>
  </main>${footer}`;
  void document.fonts.load('300 20px "Folio Display"').catch(() => []).then(() => featureArt(root));
  landingBook(document.getElementById('hero-book')!).catch(e => console.error('landing book', e));
}

function demo() {
  document.title = `Demo book · ${BRAND.name}`;
  root.className = 's-demo';
  root.innerHTML = `<header class="s-demo-bar"><a href="/">← ${esc(BRAND.name)}</a><span class="s-sp"></span><span class="s-muted">Sample book: invented cases and illustrations, no patient photos.</span><span class="s-sp"></span><a class="s-btn" href="/signup">Create yours</a></header><main id="demo-book" class="s-demo-book" aria-label="Sample book"></main>`;
  const { manifest, photos } = demoBook();
  renderReader(document.getElementById('demo-book')!, manifest, photos, BRAND.watermark, { badgeHref: '/' });
}

function legal(key: typeof LEGAL_PATHS[number]) {
  const p = LEGAL_PAGES[key];
  document.title = `${p.title} · ${BRAND.name}`;
  root.className = 's-page';
  root.innerHTML = `${header}<main class="s-legal"><h1>${esc(p.title)}</h1>
    <p class="s-muted">${key === 'terms' || key === 'privacy' ? `Version ${LEGAL[key].version} · last` : 'Last'} updated ${esc(LEGAL[key === 'privacy' ? 'privacy' : 'terms'].updated)}</p>
    <p class="s-draft">Working draft. A lawyer has not reviewed this text yet, and the marked details are still to be added.</p>
    ${p.html}</main>${footer}`;
  root.querySelector('[data-print]')?.addEventListener('click', () => print());
}

function notFound() {
  root.className = 's-page';
  root.innerHTML = `${header}<main class="s-legal"><h1>Page not found</h1><p><a href="/">Go to the home page</a></p></main>${footer}`;
}

if (path === '/') landing();
else if (path === '/demo') demo();
else {
  const key = LEGAL_PATHS.find(p => path === `/${p}`);
  if (key) legal(key); else notFound();
}
