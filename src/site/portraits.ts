// The landing page's portraits, drawn in tints of the brand blue; the accent colour is kept for the smile.
// Invented people, no photographs.
export interface Palette { main: string; deep: string; pop: string }
export const PALETTE: Palette = { main: '#1d6cc8', deep: '#0c2a52', pop: '#ff5d73' };
type Ctx = CanvasRenderingContext2D;
interface Person { hair: 'bob' | 'short' | 'scarf'; skin: number; top: 'crew' | 'collar' | 'scarf'; beard?: boolean; wide?: number; grey?: boolean; glasses?: boolean }

const hx = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export const mix = (a: string, b: string, t: number) => { const B = hx(b); return '#' + hx(a).map((v, i) => Math.round(v + (B[i]! - v) * t).toString(16).padStart(2, '0')).join(''); };
export const PORTRAIT = { w: 900, h: 1200 };

const people = {
  a: { hair: 'bob', skin: .80, top: 'crew' },
  b: { hair: 'short', skin: .66, top: 'collar', beard: true, wide: 1.05 },
  c: { hair: 'scarf', skin: .84, top: 'scarf' },
  d: { hair: 'short', skin: .8, top: 'collar', beard: true, grey: true, glasses: true },
  e: { hair: 'short', skin: .72, top: 'collar', glasses: true },
} satisfies Record<string, Person>;
export type Who = keyof typeof people;
const path = (x: Ctx, d: string, f: string) => { x.fillStyle = f; x.fill(new Path2D(d)); };
const line = (x: Ctx, d: string, s: string, w: number) => { x.strokeStyle = s; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.stroke(new Path2D(d)); };

function tones(p: Palette, q: Person) { const m = p.main; return { bg: mix(m, '#ffffff', .72), bg2: mix(m, '#ffffff', .58), skin: mix(m, '#ffffff', q.skin + .1), shade: mix(m, '#ffffff', q.skin - .14), deep: p.deep, mid: mix(m, p.deep, .35), main: m, white: '#ffffff' }; }

type Tones = ReturnType<typeof tones>;
function backdrop(x: Ctx, t: Tones, W: number, H: number) { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, t.bg); g.addColorStop(1, t.bg2); x.fillStyle = g; x.fillRect(0, 0, W, H); }

const FACE = 'M262 470C258 300 340 214 450 214S642 300 638 470C636 560 622 640 586 706C552 768 500 806 450 806S348 768 314 706C278 640 264 560 262 470Z';
const HALF = 'M450 180L700 180L700 860L450 860C470 800 452 742 462 690C470 650 446 622 470 584C494 560 486 530 464 500C452 440 470 360 450 180Z';

function mouth(x: Ctx, t: Tones, p: Palette, happy: boolean) {
  const lip = happy ? p.pop : mix(p.main, '#ffffff', .22);
  if (happy) {
    path(x, 'M346 636C380 622 420 616 450 624C480 616 520 622 554 636C536 706 500 738 450 738S364 706 346 636Z', lip);
    path(x, 'M364 644C400 636 500 636 536 644C520 690 490 708 450 708S380 690 364 644Z', t.white);
    line(x, 'M338 628Q344 640 350 640M562 628Q556 640 550 640', t.mid, 6);
  } else {
    path(x, 'M374 668C402 652 430 648 450 656C470 648 498 652 526 668C500 696 478 704 450 704S400 696 374 668Z', lip);
    line(x, 'M374 668C410 674 430 670 450 673C470 670 490 674 526 668', p.deep, 5);
  }
}
function eyes(x: Ctx, t: Tones, p: Palette, happy: boolean) {
  if (happy) line(x, 'M322 482C338 460 374 460 392 484M508 484C526 460 562 460 578 482', p.deep, 10);
  else for (const s of [0, 186]) {
    path(x, `M${318 + s} 482C${336 + s} 456 ${376 + s} 456 ${396 + s} 482C${376 + s} 500 ${336 + s} 500 ${318 + s} 482Z`, t.white);
    x.fillStyle = p.deep; x.beginPath(); x.arc(357 + s, 479, 18, 0, 7); x.fill();
    line(x, `M${314 + s} 482C${334 + s} 452 ${378 + s} 452 ${400 + s} 480`, p.deep, 8);
  }
  const b = happy ? -8 : 0; line(x, `M312 ${428 + b}C336 ${406 + b} 372 ${406 + b} 398 ${420 + b}M502 ${420 + b}C528 ${406 + b} 564 ${406 + b} 588 ${428 + b}`, p.deep, 13);
}
/** A face from the front, 900 x 1200: at rest, or smiling. */
export function portrait(x: Ctx, who: Who, happy: boolean, p: Palette = PALETTE) {
  const q: Person = people[who], t = tones(p, q), { w: W, h: H } = PORTRAIT, hair = q.grey ? mix(p.main, '#ffffff', .82) : p.deep; backdrop(x, t, W, H);
  x.save(); x.translate(450, 600); x.scale((q.wide ?? 1) * 1.1, 1.1); x.translate(-450, -548);
  if (q.hair === 'bob') path(x, 'M450 128C270 122 188 260 196 450C202 590 176 700 206 800C270 838 330 806 360 790L540 790C570 806 640 838 696 800C724 700 698 590 704 450C712 260 630 122 450 128Z', p.deep);
  if (q.hair === 'scarf') path(x, 'M450 112C260 112 184 270 200 470C210 640 190 820 -20 1040L-20 1300L920 1300L920 1040C710 820 690 640 700 470C716 270 640 112 450 112Z', t.main);
  // neck and shoulders
  if (q.hair !== 'scarf') {
    path(x, 'M356 700L544 700L552 900C520 960 380 960 348 900Z', t.shade);
    path(x, 'M-40 1240C-20 1010 130 960 262 924C310 912 340 900 350 876C390 940 510 940 550 876C560 900 590 912 638 924C770 960 920 1010 940 1240Z', q.top === 'collar' ? t.white : t.main);
    if (q.top === 'collar') { path(x, 'M340 872L450 1010L380 1070L286 918Z', t.bg); path(x, 'M560 872L450 1010L520 1070L614 918Z', t.bg2); }
    else path(x, 'M350 876C390 940 510 940 550 876C560 890 575 900 590 908C540 990 360 990 310 908C325 900 340 890 350 876Z', t.mid);
  }
  x.save(); if (q.hair !== 'scarf') { x.fillStyle = t.skin; x.beginPath(); x.ellipse(258, 500, 26, 52, .1, 0, 7); x.fill(); x.fillStyle = t.shade; x.beginPath(); x.ellipse(642, 500, 26, 52, -.1, 0, 7); x.fill(); } x.restore();
  path(x, FACE, t.skin); x.save(); x.clip(new Path2D(FACE)); path(x, HALF, t.shade);
  if (q.beard) { path(x, 'M250 520C300 560 300 600 340 610C400 584 500 584 560 610C600 600 600 560 650 520L650 840L250 840Z', hair); }
  x.restore();
  if (q.beard) path(x, 'M352 640C390 612 510 612 548 640C548 700 510 742 450 742S352 700 352 640Z', hair);
  path(x, 'M450 500C462 540 484 566 480 586C470 602 436 602 424 590C440 586 450 560 450 500Z', q.beard ? mix(t.shade, p.main, .25) : mix(t.shade, p.main, .22));
  eyes(x, t, p, happy); mouth(x, t, p, happy);
  if (q.hair === 'bob') { path(x, 'M450 196C360 200 296 270 250 520C236 420 226 300 300 214C360 150 540 146 600 214C676 300 664 420 650 520C628 400 590 330 500 262C480 246 466 220 450 196Z', p.deep); }
  if (q.hair === 'short') { path(x, 'M246 470C226 330 240 220 330 172C420 122 560 130 620 196C676 256 668 370 654 470C640 430 640 380 612 336C540 330 400 340 330 300C300 340 262 400 246 470Z', hair); }
  if (q.glasses) { x.strokeStyle = p.deep; x.lineWidth = 9; for (const X of [357, 543]) { x.beginPath(); x.roundRect(X - 66, 434, 132, 96, 34); x.stroke(); } line(x, 'M423 470Q450 456 477 470M291 470L252 462M609 470L648 462', p.deep, 9); }
  if (q.hair === 'scarf') {
    x.save(); x.fillStyle = t.main; const s = new Path2D('M450 160C300 160 232 290 240 470C246 640 320 800 450 826C580 800 654 640 660 470C668 290 600 160 450 160ZM450 226C570 226 626 320 624 470C622 640 550 780 450 796C350 780 278 640 276 470C274 320 330 226 450 226Z'); x.fill(s, 'evenodd'); x.restore();
    path(x, 'M270 720C340 850 560 870 640 700C690 780 640 900 520 950C420 990 300 940 250 860Z', t.mid);
    line(x, 'M300 200C250 280 232 380 238 480M640 640C690 800 760 900 830 1000', t.mid, 9);
  }
  x.restore();
}
