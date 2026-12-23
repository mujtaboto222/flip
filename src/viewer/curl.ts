// The page-turning engine: a sheet of paper that folds along a line, the way a real page is pulled by its
// corner. The geometry follows "Book Page Curl" by shadcnspace (21st.dev), written here in plain TypeScript and
// extended to whole books: spreads, single pages on phones, turning back, jumping, links and photos on pages.
//
// Coordinates: u = distance from the spine towards the page being turned, y = down. A page is W × H and its
// lower outer corner rests at (W, H); at (-W, H) the page lies flat on the other side.

export interface Pt { x: number; y: number }
type Poly = Pt[];

/** Paper does not stretch: the corner stays within reach of both ends of the spine, and never goes below the book. */
export function constrain(p: Pt, W: number, H: number): Pt {
  let x = p.x, y = Math.min(p.y, H);
  const d = Math.hypot(x, y - H);
  if (d > W) { x *= W / d; y = H + (y - H) * W / d; }
  const far = Math.hypot(x, y), diagonal = Math.hypot(W, H);
  if (far > diagonal) { x *= diagonal / far; y *= diagonal / far; }
  return { x, y };
}

export interface Fold {
  nx: number; ny: number; k: number;   // fold line: u·nx + y·ny = k; the lifted part is on the positive side
  depth: number;                       // 0 to 1, how far the corner has left its place (shadow strength)
  flat: Poly; lifted: Poly;            // the page split along the fold, both in the page's own (u, y)
  cast: Poly;                          // the lifted part with a margin around it, where its edge casts a shadow
}

/** The fold that puts the page's lower outer corner at p; null while the page lies flat. */
export function computeFold(p: Pt, W: number, H: number): Fold | null {
  const vx = W - p.x, vy = H - p.y, dist = Math.hypot(vx, vy);
  if (dist < 0.5) return null;
  const nx = vx / dist, ny = vy / dist, k = (W + p.x) / 2 * nx + (H + p.y) / 2 * ny;
  const side = (q: Pt) => q.x * nx + q.y * ny - k;
  const sheet = (m: number): Poly => [{ x: 0, y: -m }, { x: W + m, y: -m }, { x: W + m, y: H + m }, { x: 0, y: H + m }];
  const cut = (page: Poly, sign: 1 | -1): Poly => page.flatMap((a, i) => {
    const b = page[(i + 1) % 4]!, sa = side(a) * sign, sb = side(b) * sign, out: Poly = [];
    if (sa >= 0) out.push(a);
    if ((sa > 0 && sb < 0) || (sa < 0 && sb > 0)) { const t = sa / (sa - sb); out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
    return out;
  });
  return { nx, ny, k, depth: Math.min(1, dist / (W * 0.36)), flat: cut(sheet(0), -1), lifted: cut(sheet(0), 1), cast: cut(sheet(24), 1) };
}

/** Where the back of the lifted part lands: a CSS matrix for the back page, whose own box starts at the spine.
 *  `mirror` is for pages turned back from the left side. */
export function flapMatrix(f: Fold, W: number, mirror = false): [number, number, number, number, number, number] {
  const { nx, ny, k } = f, a = 2 * nx * nx - 1, b = 2 * nx * ny, d = 1 - 2 * ny * ny;
  const e = W * (1 - 2 * nx * nx) + 2 * k * nx, g = -2 * nx * ny * W + 2 * k * ny;
  return mirror ? [a, -b, b, d, -a * W - e, b * W + g] : [a, b, -b, d, e, g];
}

/** Pages shown together when page i is open. One page at a time in portrait; covers stand alone. */
export function spreadOf(i: number, n: number, portrait: boolean): { left: number | null; right: number | null } {
  if (portrait || i <= 0) return { left: null, right: Math.max(0, Math.min(i, n - 1)) };
  const left = i % 2 ? i : i - 1;
  return { left, right: left + 1 < n ? left + 1 : null };
}

/** cubic-bezier(.3, .1, .2, 1), the easing of a whole turn. */
export function ease(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const at = (s: number, p1: number, p2: number) => 3 * (1 - s) * (1 - s) * s * p1 + 3 * (1 - s) * s * s * p2 + s ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (at(m, 0.3, 0.2) < t) lo = m; else hi = m; }
  return at((lo + hi) / 2, 0.1, 1);
}

interface Turn {
  mirror: boolean;                 // turned from the left side (going back in a spread)
  front: HTMLElement; back: HTMLElement; under: HTMLElement | null;
  target: number;                  // the page open once the turn is done
  unrolls: boolean;                // going back one page in portrait: the page starts turned and comes to rest
}

export interface CurlOptions {
  ratio: number;                   // page height / width
  minPage: () => number;           // one page at a time when the book is narrower than two of these
  reduced: boolean;
  onStart?: (target: number) => void;   // a turn that will complete has begun
  onOpen?: (index: number) => void;     // a page is open and at rest
  onLayout?: () => void;                // sizes or orientation changed
}

export class Curl {
  private W = 0; private H = 0; private portrait = false; private c = 0;
  private turn: Turn | null = null; private pt: Pt = { x: 0, y: 0 };
  private raf = 0; private endAnim: (() => void) | null = null;
  private lifted = false; private touched = false; private hintTimer = 0;
  private paper = document.createElement('div');       // the blank back of a page in portrait
  private underShade = document.createElement('div'); private flapShade = document.createElement('div');
  private cast = document.createElement('div');        // the shadow the lifted paper's edge throws on the page below
  private off = new AbortController();

  constructor(private holder: HTMLElement, private pages: HTMLElement[], private o: CurlOptions) {
    this.paper.className = 'page paper-back'; this.paper.innerHTML = '<div class="pg"></div>';
    this.underShade.className = 'curl-shade'; this.flapShade.className = 'curl-shade';
    this.cast.className = 'curl-cast';
    this.underShade.hidden = this.paper.hidden = this.cast.hidden = true;
    holder.append(...pages, this.paper, this.underShade, this.cast);
    holder.classList.add('curl');
    this.update();
    this.listen();
    if (!o.reduced) this.hintTimer = window.setTimeout(() => this.hint(), 700);
  }

  // ----- state -----
  getCurrentPageIndex() { return this.c; }
  getPageCount() { return this.pages.length; }
  getOrientation(): 'portrait' | 'landscape' { return this.portrait ? 'portrait' : 'landscape'; }
  isTurning() { return !!this.turn; }

  /** Read the size again (the holder's width decides everything). */
  update() {
    const width = this.holder.clientWidth;
    if (!width) return;
    this.settle();
    this.portrait = width < 2 * this.o.minPage();
    this.W = this.portrait ? width : width / 2;
    this.H = Math.round(this.W * this.o.ratio);
    this.holder.style.height = `${this.H}px`;
    this.c = this.normal(this.c);
    this.rest();
    this.o.onLayout?.();
  }

  private normal(i: number) {
    const k = Math.max(0, Math.min(this.pages.length - 1, i));
    return this.portrait || k === 0 ? k : k % 2 ? k : k - 1;
  }
  private spread(i = this.c) { return spreadOf(i, this.pages.length, this.portrait); }

  /** Put every page in its resting place. */
  private rest() {
    const { left, right } = this.spread();
    this.holder.classList.remove('curling');
    this.underShade.hidden = this.paper.hidden = this.cast.hidden = true;
    this.flapShade.parentElement?.classList.remove('flap');
    this.flapShade.remove();
    this.pages.forEach((el, i) => {
      this.place(el, i === left ? 'left' : 'right');
      // Neighbours stay laid out (only invisible), so a turn starts with its pages ready.
      el.style.display = Math.abs(i - this.c) <= 4 ? '' : 'none';
      el.style.visibility = i === left || i === right ? '' : 'hidden';
      el.style.zIndex = '1';
    });
  }
  private place(el: HTMLElement, side: 'left' | 'right') {
    el.classList.toggle('--left', side === 'left');
    el.classList.toggle('--right', side === 'right');
    const s = el.style;
    s.width = `${this.W}px`; s.height = `${this.H}px`;
    s.left = side === 'right' && !this.portrait ? `${this.W}px` : '0';
    s.transform = s.clipPath = '';
  }

  // ----- a turn -----
  private begin(target: number): boolean {
    this.settle();
    const to = this.normal(target);
    if (to === this.c) return false;
    const forward = to > this.c, now = this.spread(), next = this.spread(to), at = (i: number | null) => i === null ? null : this.pages[i]!;
    let t: Turn;
    if (this.portrait) t = { mirror: false, front: at(forward ? this.c : to)!, back: this.paper, under: at(forward ? to : this.c), target: to, unrolls: !forward };
    else if (forward) t = { mirror: false, front: at(now.right)!, back: at(next.left)!, under: at(next.right), target: to, unrolls: false };
    else t = { mirror: true, front: at(now.left)!, back: at(next.right)!, under: at(next.left), target: to, unrolls: false };
    this.turn = t;
    this.holder.classList.add('curling');
    this.paper.hidden = t.back !== this.paper;
    const show = (el: HTMLElement, side: 'left' | 'right', z: number) => { this.place(el, side); el.style.display = el.style.visibility = ''; el.style.zIndex = String(z); };
    show(t.front, t.mirror ? 'left' : 'right', 3);
    show(t.back, t.mirror ? 'right' : 'left', 4);
    if (t.under) show(t.under, t.mirror ? 'left' : 'right', 1);
    t.back.append(this.flapShade);
    t.back.classList.add('flap');
    this.underShade.style.cssText = `width:${this.W}px;height:${this.H}px;left:${t.mirror || this.portrait ? 0 : this.W}px;z-index:2;border-radius:${t.mirror ? 'var(--page-r) 0 0 var(--page-r)' : '0 var(--page-r) var(--page-r) 0'}`;
    this.pt = { x: t.unrolls ? -this.W : this.W, y: this.H };
    this.draw();
    return true;
  }

  private draw() {
    const t = this.turn;
    if (!t) return;
    const { W, H } = this, p = constrain(this.pt, W, H), f = computeFold(p, W, H);
    t.back.style.visibility = f ? '' : 'hidden';
    this.underShade.hidden = !f || !t.under; this.cast.hidden = !f;
    if (!f) { t.front.style.clipPath = ''; return; }
    const poly = (pts: Poly, flipX: boolean) => pts.length < 3 ? 'polygon(0 0, 0 0, 0 0)' : `polygon(${pts.map(q => `${(flipX ? W - q.x : q.x).toFixed(2)}px ${q.y.toFixed(2)}px`).join(',')})`;
    t.front.style.clipPath = poly(f.flat, t.mirror);
    const s = t.back.style, c = this.cast.style;
    s.left = c.left = `${this.portrait ? 0 : W}px`;
    c.width = `${W}px`; c.height = `${H}px`;
    s.clipPath = poly(f.lifted, !t.mirror); c.clipPath = poly(f.cast, !t.mirror);
    s.transform = c.transform = `matrix(${flapMatrix(f, W, t.mirror).map(n => +n.toFixed(5)).join(',')})`;
    c.borderRadius = t.mirror ? '0 var(--page-r) var(--page-r) 0' : 'var(--page-r) 0 0 var(--page-r)';
    // Shadows run away from the fold: one on the page being uncovered, one on the back of the lifted paper.
    const shade = (dx: number, dy: number, dark: number, width: number) => {
      const stop = (W * Math.abs(dx) + H * Math.abs(dy)) / 2 - (W / 2 * f.nx + H / 2 * f.ny - f.k);
      const at = (d: number, w: number) => `rgba(0,0,0,${(dark * f.depth * d).toFixed(3)}) ${(stop + width * w).toFixed(1)}px`;
      return `linear-gradient(${Math.atan2(dx, -dy).toFixed(4)}rad, ${at(1, 0)}, ${at(0.45, 0.3)}, ${at(0.12, 0.65)}, ${at(0, 1)})`;
    };
    const m = t.mirror ? -1 : 1;
    this.underShade.style.background = shade(f.nx * m, f.ny, 0.3, W * 0.18);
    this.flapShade.style.background = shade(-f.nx * m, f.ny, 0.28, W * 0.32);
  }

  /** Finish the running movement at once. */
  private settle() {
    cancelAnimationFrame(this.raf);
    const end = this.endAnim; this.endAnim = null; end?.();
    if (this.turn) this.cancel();
  }
  private cancel() { this.turn = null; this.lifted = false; this.rest(); }
  private commit() {
    const to = this.turn!.target;
    this.turn = null; this.lifted = false;
    this.c = to;
    this.rest();
    this.o.onOpen?.(to);
  }

  private animate(step: (ms: number, dt: number) => boolean, end: () => void) {
    cancelAnimationFrame(this.raf);
    this.endAnim = end;
    const t0 = performance.now(); let last = t0;
    const tick = (now: number) => {
      const more = step(now - t0, Math.min(0.032, (now - last) / 1000)); last = now;
      this.draw();
      if (more) { this.raf = requestAnimationFrame(tick); return; }
      this.endAnim = null; end();
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Carry the page over to the other side (or back to rest, for a page that unrolls). */
  private complete() {
    const t = this.turn!, from = { ...this.pt }, end = t.unrolls ? this.W : -this.W;
    const left = Math.min(1, Math.abs(end - from.x) / (2 * this.W));
    const ms = this.o.reduced ? 200 : 700 * Math.max(0.45, left), lift = this.o.reduced ? 0 : this.H * 0.28 * left;
    this.lifted = false;
    this.o.onStart?.(t.target);
    this.animate(now => {
      const e = ease(now / ms);
      this.pt = { x: from.x + (end - from.x) * e, y: from.y + (this.H - from.y) * e - Math.sin(Math.PI * e) * lift };
      return now < ms;
    }, () => this.commit());
  }

  /** A spring towards a point (stiffness 260, damping 22). */
  private spring(to: Pt, end: () => void) {
    if (this.o.reduced) { this.pt = to; this.draw(); end(); return; }
    const v = { x: 0, y: 0 };
    this.animate((_, dt) => {
      for (const a of ['x', 'y'] as const) { v[a] += ((to[a] - this.pt[a]) * 260 - v[a] * 22) * dt; this.pt[a] += v[a] * dt; }
      return Math.hypot(to.x - this.pt.x, to.y - this.pt.y) > 0.6 || Math.hypot(v.x, v.y) > 8;
    }, end);
  }
  private fallBack() { this.lifted = false; const t = this.turn; if (t) this.spring({ x: t.unrolls ? -this.W : this.W, y: this.H }, () => this.cancel()); }

  // ----- turning by button, key, link -----
  private step(d: 1 | -1) {
    if (this.portrait) return this.c + d;
    return d > 0 ? (this.c === 0 ? 1 : this.c + 2) : (this.c <= 1 ? 0 : this.c - 2);
  }
  private can(d: 1 | -1) { const to = this.step(d); return to >= 0 && to < this.pages.length; }
  flip(i: number) { this.touch(); this.settle(); if (this.begin(i)) this.complete(); }
  flipNext() { this.touch(); this.settle(); if (this.can(1)) this.flip(this.step(1)); }
  flipPrev() { this.touch(); this.settle(); if (this.can(-1)) this.flip(this.step(-1)); }

  // ----- the lifted corner -----
  private corner(): Pt { return { x: this.W - Math.min(this.W * 0.2, 72), y: this.H - Math.min(this.H * 0.094, 48) }; }
  private lift(d: 1 | -1) {
    if (this.turn || !this.can(d) || !this.begin(this.step(d))) return;
    this.lifted = true;
    this.spring(this.corner(), () => {});
  }
  /** Once, soon after opening: the cover's corner lifts by itself to show that pages turn. */
  private hint() {
    if (this.touched || this.turn || this.c !== 0 || !this.can(1) || !this.begin(this.step(1))) return;
    this.lifted = true;
    const to = this.corner(), rise = (t: number) => t < 0.3 ? ease(t / 0.3) : t < 0.6 ? 1 : 1 - ease((t - 0.6) / 0.4);
    this.animate(ms => {
      const k = rise(ms / 1600);
      this.pt = { x: this.W + (to.x - this.W) * k, y: this.H + (to.y - this.H) * k };
      return ms < 1600;
    }, () => this.cancel());
  }
  private touch() { this.touched = true; clearTimeout(this.hintTimer); }

  // ----- pointer: drag a page from anywhere on it, or press its outer edge -----
  private listen() {
    const { holder } = this, opt = { signal: this.off.signal };
    let down: { id: number; x: number; y: number; u: number; side: 1 | -1; edge: boolean; base: Pt; f: number } | null = null;
    let dragging = false, moved = false, speed = 0, lastX = 0, lastT = 0;
    const zoomed = () => !!holder.closest('.zoomed');   // a drag moves the zoomed book around instead (book-zoom.ts)
    const where = (e: PointerEvent) => {
      const r = holder.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const u = this.portrait ? x : x - this.W, side: 1 | -1 = u >= 0 ? 1 : -1;
      return { u: Math.abs(u), y, side };
    };
    holder.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary) return;
      this.touch();
      moved = false;
      const { u, y, side } = where(e), t = e.target as HTMLElement, edge = Math.min(48, this.W * 0.1);
      const free = !t.closest('a, button, input, img, .cap, [data-goto]');
      const onEdge = free && (u > this.W - edge || (this.portrait && u < edge));
      const onCorner = this.lifted && !t.closest('a, button') && u > this.W * 0.75 && y > this.H * 0.85;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, u, side: this.portrait && u < edge ? -1 : side, edge: onEdge || onCorner, base: this.pt, f: 1 };
    }, opt);
    holder.addEventListener('pointermove', e => {
      if (!down) { if (e.pointerType === 'mouse') hover(e); return; }
      if (e.pointerId !== down.id) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!dragging) {
        if (Math.hypot(dx, dy) > 6) moved = true;
        if (zoomed() || Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 0.8) return;
        const d: 1 | -1 = dx < 0 ? 1 : -1;
        const { left, right } = this.spread();
        if (!this.can(d) || (!this.portrait && (d > 0 ? down.side < 0 || right === null : down.side > 0 || left === null))) return;
        const target = this.step(d), held = this.turn && this.lifted && this.turn.target === this.normal(target);
        if (held) { cancelAnimationFrame(this.raf); this.endAnim = null; this.lifted = false; } else if (!this.begin(target)) return;
        dragging = true;
        down.base = { ...this.pt };
        // The paper keeps up with the pointer: held at the outer edge it moves with it, nearer the spine a little faster.
        down.f = this.turn!.unrolls ? 2 : 2 * this.W / (this.W + Math.max(down.u, this.W * 0.2));
        holder.setPointerCapture(e.pointerId);
      }
      const t = this.turn;
      if (!t) return;
      speed = (e.clientX - lastX) / Math.max(1, e.timeStamp - lastT); lastX = e.clientX; lastT = e.timeStamp;
      const x = down.base.x + dx * (t.mirror ? -1 : 1) * down.f, turned = Math.min(1, Math.max(0, (this.W - x) / (2 * this.W)));
      this.pt = { x: Math.max(-this.W, Math.min(this.W, x)), y: down.base.y + Math.min(0, dy) - Math.sin(Math.PI * turned) * this.H * 0.12 };
      this.draw();
    }, opt);
    const up = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const was = down; down = null;
      if (dragging) {
        dragging = false;
        const t = this.turn;
        if (!t) return;
        const along = speed * (t.mirror || t.unrolls ? 1 : -1), past = t.unrolls ? this.pt.x > 0 : this.pt.x < 0;
        const flick = e.timeStamp - lastT < 80 && Math.abs(along) > 0.45;
        if (e.type === 'pointerup' && (flick ? along > 0 : past)) this.complete(); else this.fallBack();
      } else if (e.type === 'pointerup' && !moved && was.edge) {
        if (this.lifted && this.turn) { cancelAnimationFrame(this.raf); this.endAnim = null; this.complete(); }
        else if (was.side > 0) this.flipNext(); else this.flipPrev();
      }
    };
    holder.addEventListener('pointerup', up, opt);
    holder.addEventListener('pointercancel', up, opt);
    // The click that ends a drag must not open a link or a photo.
    holder.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, { ...opt, capture: true });
    holder.addEventListener('dragstart', e => e.preventDefault(), opt);
    // A mouse near a lower outer corner lifts it.
    const hover = (e: PointerEvent) => {
      if (this.o.reduced || zoomed()) return;
      const { u, y, side } = where(e), near = u > this.W * 0.72 && u <= this.W && y > this.H * 0.78 && y <= this.H && !(this.portrait && side < 0);
      if (near) { if (!this.turn) { this.touch(); this.lift(side); } }
      else if (this.lifted && this.touched) this.fallBack();
    };
    holder.addEventListener('pointerleave', () => { if (!down && this.lifted && this.touched) this.fallBack(); }, opt);
  }

  destroy() { this.off.abort(); clearTimeout(this.hintTimer); cancelAnimationFrame(this.raf); this.endAnim = null; }
}
