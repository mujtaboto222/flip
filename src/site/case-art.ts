// The landing page's case pictures, in the portraits' style: flat shapes, light from the left, tints of the brand blue.
// Coral appears only after treatment, on the work that was done.
import { line, mix, PALETTE, path as fill, type Palette } from './portraits';
type Ctx = CanvasRenderingContext2D;
export type CaseKind = 'implant' | 'restoration' | 'prostho';
export const CASE_ART = { w: 900, h: 1014 };
const tones = (p: Palette) => ({ bg: mix(p.main, '#ffffff', .72), bg2: mix(p.main, '#ffffff', .58), skin: mix(p.main, '#ffffff', .9), shade: mix(p.main, '#ffffff', .66), soft: mix(p.main, '#ffffff', .45), mid: mix(p.main, p.deep, .35), white: '#ffffff', dim: mix(p.main, '#ffffff', .84), old: mix(p.main, '#ffffff', .8), oldDim: mix(p.main, '#ffffff', .62) });
type T = ReturnType<typeof tones>;
function back(x: Ctx, t: T) { const g = x.createLinearGradient(0, 0, 900, 1014); g.addColorStop(0, t.bg); g.addColorStop(1, t.bg2); x.fillStyle = g; x.fillRect(0, 0, 900, 1014); }
/** A shape lit from the left: its right part in the shade colour. */
export function lit(x: Ctx, d: Path2D, a: string, b: string, at: number, lean = 0) { fill(x, d, a); x.save(); x.clip(d); fill(x, `M${at + lean} -900L2000 -900L2000 2000L${at - lean} 2000Z`, b); x.restore(); }

// A back tooth seen from the side: crown above y = 0, two roots below.
export const CROWN = 'M-112 0C-138 -70 -134 -168 -96 -196C-66 -214 -44 -178 0 -178S66 -214 96 -196C134 -168 138 -70 112 0C70 22 -70 22 -112 0Z';
export const ROOTS = 'M-112 -8C-116 90 -104 210 -66 292C-52 316 -34 306 -32 280C-26 200 -24 120 0 104C24 120 26 200 32 280C34 306 52 316 66 292C104 210 116 90 112 -8Z';
export const SPARK = (X: number, Y: number, r: number) => `M${X} ${Y - r}Q${X + r * .16} ${Y - r * .16} ${X + r} ${Y}Q${X + r * .16} ${Y + r * .16} ${X} ${Y + r}Q${X - r * .16} ${Y + r * .16} ${X - r} ${Y}Q${X - r * .16} ${Y - r * .16} ${X} ${Y - r}Z`;

function implant(x: Ctx, p: Palette, t: T, after: boolean) {
  back(x, t);
  const top = after ? 'M0 470C60 440 110 470 150 476C240 480 250 440 330 452C400 470 500 470 570 452C650 440 660 480 750 476C790 470 840 440 900 470' : 'M0 470C60 440 110 470 150 476C240 480 270 446 330 474C390 520 510 520 570 474C630 446 660 480 750 476C790 470 840 440 900 470';
  fill(x, `${top}L900 1014L0 1014Z`, p.main);
  const bone = new Path2D(after ? 'M0 566C200 540 700 540 900 566L900 1014L0 1014Z' : 'M0 566C180 546 300 560 360 586C420 604 480 604 540 586C600 560 720 546 900 566L900 1014L0 1014Z');
  lit(x, bone, t.skin, t.shade, 450, -60);
  x.save(); x.clip(bone); let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) { const X = r() * 900, Y = 610 + r() * 400; x.fillStyle = X > 450 ? t.bg2 : t.bg; x.beginPath(); x.ellipse(X, Y, 7 + r() * 13, 5 + r() * 8, r() * 3, 0, 7); x.fill(); } x.restore();
  for (const X of [128, 772]) { x.save(); x.translate(X, 470); lit(x, new Path2D(ROOTS), t.bg, t.soft, 6, 8); lit(x, new Path2D(CROWN), t.white, t.dim, 14, 8); line(x, 'M-46 -172Q-20 -140 0 -150Q20 -140 46 -172', t.bg2, 7); x.restore(); }
  if (!after) { x.setLineDash([16, 20]); x.save(); x.translate(450, 470); line(x, CROWN, p.main, 6); x.restore(); x.setLineDash([]); return; }
  // the implant: a tapered screw, its post and the crown
  x.save(); x.translate(450, 470);
  const body = new Path2D('M-52 88L52 88L44 330Q34 372 0 380Q-34 372 -44 330Z'); lit(x, body, p.pop, mix(p.pop, p.deep, .22), 6);
  for (let i = 0; i < 7; i++) { const y = 116 + i * 36, w = 66 - i * 3.6; const d = new Path2D(`M${-w} ${y}L${w} ${y - 14}Q${w + 9} ${y - 5} ${w} ${y + 4}L${-w} ${y + 18}Q${-w - 9} ${y + 9} ${-w} ${y}Z`); lit(x, d, mix(p.pop, '#ffffff', .22), mix(p.pop, p.deep, .1), 10); }
  lit(x, new Path2D('M-40 0L40 0L50 90L-50 90Z'), t.dim, t.soft, 6);
  lit(x, new Path2D(CROWN), t.white, t.dim, 14, 8); line(x, 'M-46 -172Q-20 -140 0 -150Q20 -140 46 -172', t.bg2, 7); x.restore();
  fill(x, SPARK(600, 214, 46), p.pop); fill(x, SPARK(668, 150, 24), p.pop);
}

function restoration(x: Ctx, p: Palette, t: T, after: boolean) {
  back(x, t);
  fill(x, 'M0 800C120 730 210 760 270 800C360 850 540 850 630 800C690 760 780 730 900 800L900 1014L0 1014Z', p.main);
  fill(x, 'M560 838C600 824 640 800 660 786C730 750 800 748 900 800L900 1014L520 1014Z', t.mid);
  const tooth = new Path2D('M206 800C150 640 130 470 196 372C250 306 330 330 390 356C430 370 470 370 510 356C570 330 650 306 704 372C770 470 750 640 694 800C640 862 260 862 206 800Z');
  lit(x, tooth, after ? t.white : t.skin, after ? t.dim : t.shade, 480, 30);
  // the biting surface
  const face = new Path2D('M196 372C250 306 330 330 390 356C430 370 470 370 510 356C570 330 650 306 704 372C726 430 640 500 560 490C500 484 480 510 450 510S400 484 340 490C260 500 174 430 196 372Z');
  fill(x, face, after ? t.dim : t.bg);
  if (!after) {
    fill(x, 'M330 392C370 366 420 400 470 388C530 372 590 380 606 420C616 470 560 470 540 520C528 580 560 610 520 640C480 660 470 600 440 570C410 540 350 560 324 510C300 470 296 420 330 392Z', p.main);
    fill(x, 'M366 420C400 402 430 430 476 418C520 406 562 410 570 432C566 456 524 462 510 510C502 556 520 580 504 600C484 590 480 556 448 534C416 516 372 520 354 484C344 456 344 436 366 420Z', p.deep);
    line(x, 'M520 640L506 690L530 720L516 760', t.mid, 8); line(x, 'M324 470L286 462L262 480', t.mid, 7);
  } else {
    const inlay = 'M330 392C370 366 420 400 470 388C530 372 590 380 606 420C616 470 560 470 540 520C528 580 560 610 520 640C480 660 470 600 440 570C410 540 350 560 324 510C300 470 296 420 330 392Z';
    fill(x, inlay, t.white); line(x, inlay, p.pop, 13);
    line(x, 'M388 440Q430 470 456 446Q490 424 540 440M456 446Q462 490 490 520', t.bg2, 9);
    fill(x, SPARK(700, 236, 62), p.pop); fill(x, SPARK(790, 156, 30), p.pop);
  }
  x.globalAlpha = after ? 1 : .6; fill(x, 'M206 540C200 610 214 680 236 734C246 748 262 742 258 724C242 664 236 604 240 544C240 522 210 520 206 540Z', after ? t.skin : t.white); x.globalAlpha = 1;
}

function prostho(x: Ctx, p: Palette, t: T, after: boolean) {
  back(x, t);
  const gum = 'M96 900C40 560 150 120 450 120S860 560 804 900C790 960 640 960 626 900C640 700 600 470 450 470S260 700 274 900C260 960 110 960 96 900Z';
  lit(x, new Path2D('M190 900C180 520 260 330 450 330S720 520 710 900C640 960 260 960 190 900Z'), t.skin, t.shade, 450, 0);
  for (const y of [560, 640, 720]) line(x, `M${350 + (y - 560) * -.1} ${y}Q400 ${y - 26} 432 ${y}M468 ${y}Q500 ${y - 26} ${550 + (y - 560) * .1} ${y}`, t.bg2, 9);
  lit(x, new Path2D(gum), after ? p.pop : mix(p.main, '#ffffff', .3), after ? mix(p.pop, p.deep, .14) : p.main, 450, 0);
  const N = 14, keep = new Set([0, 1, 4, 9, 13]);
  for (let i = 0; i < N; i++) {
    const a = Math.PI * (1.0 - i / (N - 1)), e = Math.abs(i - 6.5), molar = e > 4, pre = e > 2.6;
    const X = 450 + Math.cos(a) * 276, Y = 862 - Math.pow(Math.sin(a), .72) * 654 - (e > 6 ? 44 : 0);
    const w = molar ? 136 : pre ? 114 : 98, h = molar ? 146 : pre ? 122 : 84;
    const dx = -Math.sin(a) * 272, dy = -Math.cos(a) * .8 * Math.pow(Math.max(Math.sin(a), .12), -.2) * 640, rot = Math.atan2(-dy, -dx);
    x.save(); x.translate(X, Y); x.rotate(rot);
    if (!after && !keep.has(i)) { x.fillStyle = i > 6 ? t.mid : p.main; x.globalAlpha = .55; x.beginPath(); x.ellipse(0, 0, w * .26, h * .2, 0, 0, 7); x.fill(); x.globalAlpha = 1; x.restore(); continue; }
    const right = i > 6, d = new Path2D(); d.roundRect(-w / 2, -h / 2, w, h, molar ? 34 : pre ? 40 : 26);
    fill(x, d, after ? (right ? t.dim : t.white) : right ? t.oldDim : t.old);
    const g = after ? t.bg2 : t.soft; if (molar) line(x, `M${-w * .24} 0H${w * .24}M0 ${-h * .24}V${h * .24}`, g, 8); else if (pre) line(x, `M${-w * .2} 0H${w * .2}`, g, 8); else line(x, `M${-w * .28} ${h * .12}H${w * .28}`, g, 6);
    x.restore();
  }
}
const DRAW = { implant, restoration, prostho };
export function caseArt(x: Ctx, kind: CaseKind, after: boolean, p: Palette = PALETTE) { DRAW[kind](x, p, tones(p), after); }
