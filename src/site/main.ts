// Public site: landing page, demo book and legal pages. No sign-in, no Firebase, no third-party scripts.
import { BRAND, LEGAL } from '../shared/config';
import { renderReader } from '../viewer/reader';
import { demoBook } from './demo';
import { LEGAL_PAGES } from './legal';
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
    <a href="/privacy">Privacy</a><a href="/terms">Terms</a>${BRAND.supportEmail ? `<a href="mailto:${esc(BRAND.supportEmail)}">Contact</a>` : ''}</footer>`;

function landing() {
  document.title = `${BRAND.name} · Dental case portfolios`;
  root.className = 's-page';
  root.innerHTML = `${header}
  <main>
    <section class="s-hero">
      <div class="s-hero-text">
        <p class="s-eyebrow">For dentists and dental specialists</p>
        <h1><span class="l1">Your best cases,</span> <span class="l2">as a book people turn.</span></h1>
        <p class="s-lead">Build a page-turning portfolio from your clinical photographs and professional profile. Share it with a link, a QR code or on your website.</p>
        <div class="s-cta"><a class="s-btn big" href="/signup">Create your portfolio</a><a class="s-link" href="/demo">Open the demo book →</a></div>
        <p class="s-note">Free to start. Building is done on a desktop or laptop; books open on any device.</p>
      </div>
      <div class="s-hero-book" aria-label="Demo book"><div id="hero-book"></div></div>
    </section>

    <section class="s-grid" aria-labelledby="features-h">
      <h2 id="features-h" class="sr-only">What it does</h2>
      <div><h3>Before and After, side by side</h3><p>Each case opens as its own spread: Before on the left, After on the right, matched by view. Move any photo if you prefer another arrangement.</p></div>
      <div><h3>Sorted for you, on your computer</h3><p>Photos are sorted into extra-oral, intra-oral and radiographs by a model that runs in your browser. Nothing is sent to an outside AI service.</p></div>
      <div><h3>A magazine, not a gallery</h3><p>Case text flows into the free space around the photographs. Choose a text-first or image-first layout per portfolio, or per case.</p></div>
      <div><h3>Encrypted before upload</h3><p>Clinical photos and case notes are encrypted in your browser with keys only you hold, and only encrypted copies are stored. Your passphrase and recovery key never reach our servers.</p></div>
      <div><h3>Privacy tools built in</h3><p>Crop, straighten and adjust photos, and cover eyes, faces or names with pixels or a solid bar. Shared books only ever get the covered copy.</p></div>
      <div><h3>Share your way</h3><p>Private links, password-protected links or public pages; QR codes, website embedding, PDF export and simple view counts that never track who viewed.</p></div>
    </section>

    <section class="s-steps">
      <h2>Three steps</h2>
      <ol>
        <li><strong>Add your cases.</strong> Drop or paste photos into Before and After. They are encrypted on your computer as they upload.</li>
        <li><strong>Build a portfolio.</strong> Pick Clinical, Professional or Flexible, choose cases, and adjust text and photo placement for this book only.</li>
        <li><strong>Publish and share.</strong> Readers open the book in their browser; the link carries the key, so the server never sees your photos unencrypted.</li>
      </ol>
    </section>

    <section class="s-fine">
      <h2>Your responsibility, our safeguards</h2>
      <p>You confirm patient consent for every case you add, and we record that confirmation. Use the privacy tools to remove anything that identifies a patient before sharing. Data is stored in the European Union (Belgium). Read the <a href="/privacy">Privacy Policy</a> for details.</p>
    </section>
  </main>${footer}`;
  // A small live copy of the demo book in the hero.
  const hero = document.getElementById('hero-book')!;
  const { manifest, photos } = demoBook();
  renderReader(hero, manifest, photos, null, { fullHref: '/demo' });
}

function demo() {
  document.title = `Demo book · ${BRAND.name}`;
  root.className = 's-demo';
  root.innerHTML = `<header class="s-demo-bar"><a href="/">← ${esc(BRAND.name)}</a><span class="s-sp"></span><span class="s-muted">Sample book: invented cases and illustrations, no patient photos.</span><span class="s-sp"></span><a class="s-btn" href="/signup">Create yours</a></header><main id="demo-book" class="s-demo-book" aria-label="Sample book"></main>`;
  const { manifest, photos } = demoBook();
  renderReader(document.getElementById('demo-book')!, manifest, photos, BRAND.watermark, { badgeHref: '/' });
}

function legal(key: keyof typeof LEGAL_PAGES) {
  const p = LEGAL_PAGES[key];
  document.title = `${p.title} · ${BRAND.name}`;
  root.className = 's-page';
  root.innerHTML = `${header}<main class="s-legal"><h1>${esc(p.title)}</h1>
    <p class="s-muted">Version ${LEGAL[key].version} · last updated ${esc(LEGAL[key].updated)}</p>
    <p class="s-draft">This text is a working draft and is being reviewed by a lawyer before launch. It does not claim compliance with the laws of every country.</p>
    ${p.html}</main>${footer}`;
}

function notFound() {
  root.className = 's-page';
  root.innerHTML = `${header}<main class="s-legal"><h1>Page not found</h1><p><a href="/">Go to the home page</a></p></main>${footer}`;
}

if (path === '/') landing();
else if (path === '/demo') demo();
else if (path === '/privacy') legal('privacy');
else if (path === '/terms') legal('terms');
else notFound();
