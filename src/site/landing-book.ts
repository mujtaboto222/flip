// The landing page's open book: drawn pages that bend as they turn. Drag a page, click a side, use the arrows,
// or let it turn by itself. Everything on the pages is invented; the portraits are drawings (portraits.ts).
import { CASE_ART, caseArt, type CaseKind } from './case-art';
import { PALETTE, PORTRAIT, portrait, type Teeth, type Who } from './portraits';

const W = 1000, H = 1540;            // drawing units of one page
const STRIPS = 10;                   // a turning page is this many narrow strips, so it can bend
const EVERY = 4200, TURN = 1150;     // ms between turns by itself, and for one turn
const DISPLAY = '"Folio Display","Segoe UI",sans-serif', TEXT = '"Folio Text","Segoe UI",sans-serif';
const INK = '#14181d', INK2 = '#4c535b', RULE = '#d9dee4';

interface Side { label: string; who?: Who; happy?: boolean; teeth?: Teeth; art?: CaseKind; title: string; body: string; rows?: [string, string][] }
const SPREADS: { name: string; left: Side; right: Side }[] = [
  { name: 'Porcelain veneers', left: { label: 'Before', who: 'a', teeth: 'chipped', title: 'Porcelain veneers', body: 'One dark, chipped front tooth was all she saw in photographs.' }, right: { label: 'After', who: 'a', happy: true, title: 'Five weeks later', body: 'Six veneers, in a shade she chose herself.' } },
  { name: 'Implant', left: { label: 'Before', art: 'implant', title: 'Implant', body: 'A lower molar lost two years ago.' }, right: { label: 'After', art: 'implant', happy: true, title: 'Four months later', body: 'One implant and one crown, with both sides in use.' } },
  { name: 'Orthodontics', left: { label: 'Before', who: 'f', teeth: 'crooked', title: 'Orthodontics', body: 'Crowded, twisted front teeth.' }, right: { label: 'After', who: 'f', happy: true, teeth: 'even', title: 'Fourteen months later', body: 'Braces off, teeth even, and a smile to match.' } },
  { name: 'Restoration', left: { label: 'Before', art: 'restoration', title: 'Restoration', body: 'Deep decay and a crack in a back tooth.' }, right: { label: 'After', art: 'restoration', happy: true, title: 'One visit later', body: 'The decay is gone and the tooth is rebuilt in porcelain.' } },
  { name: 'Prosthodontics', left: { label: 'Before', art: 'prostho', title: 'Prosthodontics', body: 'Five upper teeth left, and meals had become hard work.' }, right: { label: 'After', art: 'prostho', happy: true, title: 'Three months later', body: 'A new denture completes the arch, back teeth included.' } },
  { name: 'About the dentist', left: { label: 'About', who: 'e', happy: true, title: 'Dr Sam Example', body: 'General dentist with a focus on restoring front teeth.' }, right: { label: 'Profile', title: '', body: '', rows: [['Education', 'Bachelor of Dental Surgery'], ['Internship', 'Example University Hospital'], ['Courses', 'Implant planning, 2026'], ['Languages', 'Arabic and English'], ['Contact', 'sam@example.com']] } },
];

function wrap(x: CanvasRenderingContext2D, text: string, X: number, y: number, w: number, lh: number) {
  let l = '';
  for (const word of text.split(' ')) {
    const n = l ? `${l} ${word}` : word;
    if (l && x.measureText(n).width > w) { x.fillText(l, X, y); y += lh; l = word; } else l = n;
  }
  x.fillText(l, X, y);
}

function drawPage(s: Side, left: boolean): Promise<string> {
  const c = document.createElement('canvas'); c.width = W * 0.9; c.height = H * 0.9;
  const x = c.getContext('2d')!; x.scale(0.9, 0.9);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const M = 78, w = W - 2 * M;
  x.fillStyle = PALETTE.main; x.font = `600 48px ${TEXT}`; x.fillText(s.label, M, 122);
  if (s.who || s.art) {
    x.save(); x.beginPath(); x.roundRect(M, 176, w, 950, 24); x.clip();
    const k = w / (s.art ? CASE_ART.w : PORTRAIT.w);
    x.translate(M, 176 - (s.art ? 0 : 60 * k)); x.scale(k, k);
    if (s.art) caseArt(x, s.art, !!s.happy); else if (s.who) portrait(x, s.who, !!s.happy, s.teeth);
    x.restore();
    x.fillStyle = PALETTE.pop; x.beginPath(); x.roundRect(M, 1186, 186, 18, 9); x.fill();
    x.fillStyle = INK; x.font = `300 62px ${DISPLAY}`; x.letterSpacing = '-0.02em'; x.fillText(s.title, M, 1290); x.letterSpacing = '0em';
    x.fillStyle = INK2; x.font = `400 41px ${TEXT}`; wrap(x, s.body, M, 1360, w, 58);
  } else s.rows?.forEach(([a, b], i) => {
    const y = 270 + i * 200;
    x.fillStyle = RULE; x.fillRect(M, y - 76, w, 3);
    x.fillStyle = PALETTE.main; x.font = `600 38px ${TEXT}`; x.fillText(a, M, y);
    x.fillStyle = INK; x.font = `300 56px ${DISPLAY}`; x.fillText(b, M, y + 70);
  });
  // the fold
  const g = x.createLinearGradient(left ? W : 0, 0, left ? W - 110 : 110, 0);
  g.addColorStop(0, 'rgba(10,20,40,.34)'); g.addColorStop(.35, 'rgba(10,20,40,.1)'); g.addColorStop(1, 'rgba(10,20,40,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(URL.createObjectURL(b)) : no(new Error('page')), 'image/webp', 0.94));
}

const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PLAY = icon('M8 5.5v13l10-6.5z'), PAUSE = icon('M9 6v12M15 6v12');

export async function landingBook(host: HTMLElement) {
  host.innerHTML = `
    <div class="lb-stage"><div class="lb" role="img" aria-label="An open sample portfolio. Each spread shows a drawing before and after treatment.">
      <div class="lb-cover"></div><div class="lb-ribbon"></div><div class="lb-edge l"></div><div class="lb-edge r"></div>
      <div class="lb-page l"></div><div class="lb-page r"></div><div class="lb-leaf" hidden></div></div></div>
    <div class="lb-bar"><button type="button" class="lb-prev" aria-label="Previous case">${icon('M15 5l-7 7 7 7')}</button><span class="lb-name" aria-live="off"></span><button type="button" class="lb-next" aria-label="Next case">${icon('M9 5l7 7-7 7')}</button><button type="button" class="lb-play"></button></div>`;
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => host.querySelector<T>(q)!;
  const book = $('.lb'), stage = $('.lb-stage'), leaf = $('.lb-leaf'), L = $('.lb-page.l'), R = $('.lb-page.r'), name = $('.lb-name'), play = $('.lb-play');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  await Promise.all([`300 20px ${DISPLAY}`, `400 20px ${TEXT}`, `600 20px ${TEXT}`].map(f => document.fonts.load(f).catch(() => [])));
  const art = await Promise.all(SPREADS.map(async s => [await drawPage(s.left, true), await drawPage(s.right, false)] as const));
  const url = (i: number, side: 0 | 1) => { const a = art[i]; return a ? `url("${a[side]}")` : 'none'; };

  // Each strip hangs on the one before it; a small turn at every joint bends the page.
  const strips: { el: HTMLElement; shade: HTMLElement[] }[] = [];
  let parent: HTMLElement = leaf;
  for (let i = 0; i < STRIPS; i++) {
    const el = document.createElement('div'); el.className = i ? 'lb-strip' : 'lb-strip first';
    const f = document.createElement('div'), b = document.createElement('div');
    f.className = 'f'; b.className = 'b';
    f.style.backgroundPosition = `${i / (STRIPS - 1) * 100}% 0`; b.style.backgroundPosition = `${(1 - i / (STRIPS - 1)) * 100}% 0`;
    if (i === STRIPS - 1) el.classList.add('last');
    const shade = [f, b].map(e => { const s = document.createElement('i'); e.append(s); return s; });
    el.append(f, b); parent.append(el); parent = el; strips.push({ el, shade });
  }

  let cur = 0;                                  // open spread
  let turn: { from: number; p: number } | null = null;   // leaf between spread `from` and from + 1; p 0 = lying right, 1 = lying left
  let raf = 0, timer = 0, playing = !still, seen = true, hover = false;

  const rest = () => {
    L.style.backgroundImage = url(cur, 0); R.style.backgroundImage = url(cur, 1);
    leaf.hidden = true; name.textContent = SPREADS[cur]!.name;
    $<HTMLButtonElement>('.lb-prev').disabled = cur === 0; $<HTMLButtonElement>('.lb-next').disabled = cur === SPREADS.length - 1;
    host.dataset.spread = String(cur);
  };
  const start = (from: number, p: number) => {
    turn = { from, p };
    L.style.backgroundImage = url(from, 0); R.style.backgroundImage = url(from + 1, 1);
    for (const { el } of strips) { (el.children[0] as HTMLElement).style.backgroundImage = url(from, 1); (el.children[1] as HTMLElement).style.backgroundImage = url(from + 1, 0); }
    pose(p); leaf.hidden = false;
  };
  const pose = (p: number) => {
    if (turn) turn.p = p;
    const lift = Math.sin(Math.PI * p), bend = 46 * lift / (STRIPS - 1);
    strips.forEach(({ el, shade }, i) => {
      el.style.transform = `rotateY(${i ? bend : -180 * p}deg)`;
      const a = (-180 * p + bend * i) * Math.PI / 180;      // this strip's own angle to the desk
      shade[0]!.style.opacity = String(Math.max(0, 1 - Math.cos(a)) * .3);
      shade[1]!.style.opacity = String(Math.max(0, 1 + Math.cos(a)) * .3);
    });
    book.style.setProperty('--cast', String(lift * .13)); book.style.setProperty('--castx', `${50 + 25 * (1 - 2 * p)}%`);
  };
  const settle = (to: 0 | 1) => {
    if (!turn) return;
    cancelAnimationFrame(raf);
    const p0 = turn.p, t0 = performance.now(), ms = Math.max(220, TURN * Math.abs(to - p0));
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms)), e = p0 === 0 || p0 === 1 ? t * t * (3 - 2 * t) : 1 - (1 - t) ** 2;
      pose(p0 + (to - p0) * e);
      if (t < 1) { raf = requestAnimationFrame(step); return; }
      cur = turn!.from + to; turn = null; book.style.setProperty('--cast', '0'); rest(); plan();
    };
    raf = requestAnimationFrame(step);
  };
  const go = (d: 1 | -1) => {
    if (turn) return;
    if (cur + d < 0 || cur + d >= SPREADS.length) return;
    if (still) { cur += d; rest(); return; }
    if (d > 0) { start(cur, 0); settle(1); } else { start(cur - 1, 1); settle(0); }
  };
  const plan = () => {
    clearTimeout(timer);
    if (!playing || !seen || hover || document.hidden) return;
    timer = window.setTimeout(() => { if (turn) return; if (cur === SPREADS.length - 1) { setPlaying(false); return; } go(1); }, EVERY);
  };
  const setPlaying = (on: boolean) => { playing = on; play.innerHTML = on ? PAUSE : PLAY; play.setAttribute('aria-label', on ? 'Pause' : 'Play'); name.setAttribute('aria-live', on ? 'off' : 'polite'); plan(); };

  $('.lb-prev').onclick = () => { setPlaying(false); go(-1); };
  $('.lb-next').onclick = () => { setPlaying(false); go(1); };
  play.onclick = () => { const on = !playing; if (on && !turn && cur === SPREADS.length - 1) { cur = 0; rest(); } setPlaying(on); if (on) go(1); };
  if (still) play.hidden = true;

  // Drag a page over, or click a side.
  let grab: { x: number; right: boolean; moved: boolean; last: number; v: number } | null = null;
  book.addEventListener('pointerdown', e => {
    if (turn || e.button) return;
    const r = book.getBoundingClientRect();
    grab = { x: e.clientX, right: e.clientX > r.left + r.width / 2, moved: false, last: e.clientX, v: 0 };
    book.setPointerCapture(e.pointerId); setPlaying(false);
  });
  book.addEventListener('pointermove', e => {
    if (!grab || still) return;
    const dx = e.clientX - grab.x;
    if (!grab.moved) {
      if (Math.abs(dx) < 6 || (grab.right ? dx > 0 : dx < 0)) return;
      const from = grab.right ? cur : cur - 1;
      if (from < 0 || from >= SPREADS.length - 1) return;
      grab.moved = true; start(from, grab.right ? 0 : 1);
    }
    const w = book.clientWidth * .85;
    pose(Math.min(1, Math.max(0, grab.right ? -dx / w : 1 - dx / w)));
    grab.v = e.clientX - grab.last; grab.last = e.clientX;
  });
  const drop = (e: PointerEvent) => {
    const g = grab; grab = null;
    if (!g) return;
    if (!g.moved) { if (e.type === 'pointerup' && Math.abs(e.clientX - g.x) < 6) go(g.right ? 1 : -1); return; }
    const p = turn?.p ?? 0;
    settle(Math.abs(g.v) > 5 ? (g.v < 0 ? 1 : 0) : p > .5 ? 1 : 0);
  };
  book.addEventListener('pointerup', drop); book.addEventListener('pointercancel', drop);

  // The book leans a little towards the pointer.
  if (!still && matchMedia('(hover: hover)').matches) {
    stage.addEventListener('pointermove', e => { const r = stage.getBoundingClientRect(); book.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - .5) * 7}deg`); book.style.setProperty('--rx', `${(.5 - (e.clientY - r.top) / r.height) * 6}deg`); });
    stage.addEventListener('pointerleave', () => { book.style.setProperty('--ry', '0deg'); book.style.setProperty('--rx', '0deg'); });
  }
  host.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hover = true; plan(); } });
  host.addEventListener('pointerleave', () => { hover = false; plan(); });
  new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; plan(); }).observe(host);
  document.addEventListener('visibilitychange', plan);
  rest(); setPlaying(playing); host.classList.add('ready');
}
