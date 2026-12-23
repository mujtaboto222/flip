// Cover illustrations in the website's style: flat shapes, light from the left, tints of the brand blue, coral for
// one thing per picture. Run `node tools/covers/build.mjs` after a change; the app uses the pictures in public/covers.
import { caseArt, CASE_ART, CROWN, lit, ROOTS, SPARK, type CaseKind } from '../../src/site/case-art';
import { line, mix, PALETTE as P, path, PORTRAIT, portrait, type Who } from '../../src/site/portraits';
type Ctx = CanvasRenderingContext2D;
export const SIZE = { w: 900, h: 852 };
const { w: W, h: H } = SIZE;
const tint = (k: number) => mix(P.main, '#ffffff', k);
const BG = tint(.72), BG2 = tint(.58), SKIN = tint(.9), SHADE = tint(.66), SOFT = tint(.45), DIM = tint(.86), MID = mix(P.main, P.deep, .35), WHITE = '#ffffff';
const POP2 = mix(P.pop, P.deep, .2), POP3 = mix(P.pop, WHITE, .4);
const flat = (x: Ctx, f: string) => { x.fillStyle = f; x.fillRect(0, 0, W, H); };
const back = (x: Ctx, a = BG, b = BG2) => { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, a); g.addColorStop(1, b); flat(x, g as unknown as string); };
const disc = (x: Ctx, X: number, Y: number, r: number, f: string) => { x.fillStyle = f; x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill(); };
const at = (x: Ctx, X: number, Y: number, k: number, rot: number, draw: () => void) => { x.save(); x.translate(X, Y); x.rotate(rot); x.scale(k, k); draw(); x.restore(); };
const round = (X: number, Y: number, w: number, h: number, r: number | number[]) => { const p = new Path2D(); p.roundRect(X, Y, w, h, r); return p; };
const sparks = (x: Ctx, X: number, Y: number, k = 1, f = P.pop) => { path(x, SPARK(X, Y, 58 * k), f); path(x, SPARK(X + 84 * k, Y - 76 * k, 29 * k), f); };
const person = (who: Who) => (x: Ctx) => { const k = W / PORTRAIT.w; x.save(); x.scale(k, k); x.translate(0, -96); portrait(x, who, true); x.restore(); };
const clinical = (kind: CaseKind) => (x: Ctx) => { x.save(); x.translate(0, -(CASE_ART.h - H) / 2); caseArt(x, kind, true); x.restore(); };

const TOOTH = 'M0 -190C-60 -250 -205 -262 -232 -132C-252 -30 -196 40 -176 128C-154 226 -150 312 -100 312C-46 312 -52 146 0 146S46 312 100 312C150 312 154 226 176 128C196 40 252 -30 232 -132C205 -262 60 -250 0 -190Z';
/** A row of upper front teeth, seen up close: [x, width, height]. */
const FRONT = [[-352, 92, 176], [-254, 104, 206], [-142, 120, 226], [-14, 136, 250], [126, 136, 250], [254, 120, 226], [366, 104, 206], [466, 92, 176]] as const;
const LIP_OUT = 'M-420 -60C-300 -150 -130 -214 0 -160C130 -214 300 -150 420 -60C350 170 190 272 0 272S-350 170 -420 -60Z';
const LIP_IN = 'M-350 -44C-220 -84 -110 -92 0 -78C110 -92 220 -84 350 -44C280 116 150 172 0 172S-280 116 -350 -44Z';
function mouth(x: Ctx, braces: boolean) {
  flat(x, SKIN); path(x, 'M450 0H900V852H500C430 700 520 520 450 330C420 220 470 120 450 0Z', SHADE);
  // the tip of the nose
  path(x, 'M300 -20C296 60 340 104 392 84C420 112 480 112 508 84C560 104 604 60 600 -20Z', mix(SHADE, P.main, .12)); path(x, 'M352 64C368 46 396 52 404 74C388 86 364 82 352 64ZM548 64C532 46 504 52 496 74C512 86 536 82 548 64Z', MID);
  x.save(); x.translate(450, 470); x.scale(1.02, 1.02);
  const lips = new Path2D(LIP_OUT), open = new Path2D(LIP_IN); lit(x, lips, P.pop, POP2, 30, -20);
  x.save(); x.clip(open); path(x, open, P.deep);
  for (const [i, [X, w, h]] of FRONT.entries()) { const cx = X - 57; const t = round(cx - w / 2 + 2, -150 - Math.abs(cx) * .02, w - 4, h, [30, 30, 34, 34]); path(x, t, i < 4 ? WHITE : DIM); }
  path(x, 'M-360 -120H360V-66C300 -84 250 -70 200 -88C140 -106 110 -84 64 -98C40 -106 20 -106 0 -92C-20 -106 -40 -106 -64 -98C-110 -84 -140 -106 -200 -88C-250 -70 -300 -84 -360 -66Z', POP3);
  if (braces) {
    line(x, 'M-360 -30Q0 34 360 -30', P.deep, 9);
    for (const [X, w] of FRONT) { const cx = X - 57, y = 2 - (cx / 360) ** 2 * 32; lit(x, round(cx - w * .24, y - 26, w * .48, 52, 10), P.main, MID, cx + 6); line(x, `M${cx - w * .24 + 8} ${y}H${cx + w * .24 - 8}`, WHITE, 7); }
  }
  x.restore();
  path(x, 'M-190 206Q0 250 190 206Q0 226 -190 206Z', POP3); x.restore();
  if (!braces) sparks(x, 756, 238, .9, WHITE);
}

const DRAW: Record<string, (x: Ctx) => void> = {
  'smile-woman': person('a'), 'smile-man': person('b'), 'smile-scarf': person('c'), 'smile-senior': person('d'), 'smile-young': person('f'),
  implant: clinical('implant'), restoration: clinical('restoration'), arch: clinical('prostho'),
  smile: x => mouth(x, false), braces: x => mouth(x, true),
  tooth(x) {
    back(x, P.main, MID); disc(x, 450, 430, 330, tint(.12)); disc(x, 450, 430, 250, tint(.26));
    at(x, 450, 414, 1.02, 0, () => { lit(x, new Path2D(TOOTH), WHITE, BG, 34, 22); line(x, 'M-168 -110C-174 -172 -128 -196 -92 -188', DIM, 20); });
    sparks(x, 706, 214, 1.1);
  },
  aligner(x) {
    back(x, P.deep, mix(P.deep, P.main, .2)); disc(x, 450, 470, 372, mix(P.deep, P.main, .4));
    // a clear tray seen from above: one rounded shell per tooth along the arch
    const spot = (t: number) => { const a = Math.PI * (1.06 - t * 1.12 - .0); return [450 + 262 * Math.cos(a), 520 - 330 * Math.sin(a) + (a < 0 || a > Math.PI ? 20 : 0), a] as const; };
    const shell = (grow: number, f: (i: number) => string) => { for (let i = 0; i < 12; i++) { const [X, Y, a] = spot(i / 11), big = Math.abs(i - 5.5) / 5.5; at(x, X, Y, 1, Math.PI / 2 - a, () => path(x, round(-(46 + big * 12) - grow, -(38 + big * 28) - grow, 92 + big * 24 + grow * 2, 76 + big * 56 + grow * 2, 34 + grow), f(i))); } };
    x.save(); x.translate(12, 22); x.globalAlpha = .35; shell(14, () => P.deep); x.restore(); x.globalAlpha = 1;
    shell(14, () => SOFT); shell(3, i => i < 6 ? WHITE : DIM);
    for (let i = 0; i < 12; i++) { const [X, Y, a] = spot(i / 11), big = Math.abs(i - 5.5) / 5.5; at(x, X, Y, 1, Math.PI / 2 - a, () => line(x, `M${-20 - big * 10} ${-14 - big * 16}Q0 ${-26 - big * 18} ${20 + big * 10} ${-14 - big * 16}`, BG2, 9)); }
    sparks(x, 450, 560, 1);
  },
  xray(x) {
    back(x, P.deep, mix(P.deep, '#000000', .25)); const jaw = mix(P.deep, P.main, .42), jaw2 = mix(P.deep, P.main, .28);
    path(x, 'M-20 60C200 130 700 130 920 60V330C700 420 200 420 -20 330Z', jaw2); path(x, 'M-20 250C80 420 200 470 450 480S820 420 920 250V700C800 860 650 830 450 850S100 860 -20 700Z', jaw);
    const teeth = [-3, -2, -1, 0, 1, 2, 3];
    for (const n of teeth) { const X = 450 + n * 148, d = -n * n * 11; for (const up of [true, false]) at(x, X, (up ? 332 : 552) + d, .52, n * .035 * (up ? 1 : -1), () => { if (up) x.scale(1, -1);
      const pop = !up && n === 1; x.translate(0, up ? -178 : 178);
      if (pop) { lit(x, new Path2D('M-46 60L46 60L38 270Q28 306 0 312Q-28 306 -38 270Z'), P.pop, POP2, 6); for (let i = 0; i < 5; i++) path(x, round(-58 + i * 4, 92 + i * 38, 116 - i * 8, 17, 9), mix(P.pop, WHITE, .3)); path(x, 'M-38 -4H38L46 64H-46Z', SOFT); }
      else { lit(x, new Path2D(ROOTS), SOFT, tint(.32), 8, 6); line(x, 'M-60 230C-66 150 -40 60 0 20C40 60 66 150 60 230', tint(.2), 13); }
      lit(x, new Path2D(CROWN), WHITE, BG, 12, 6); }); }
  },
  instruments(x) {
    back(x); disc(x, 450, 426, 316, SKIN);
    x.save(); x.translate(14, 20); x.globalAlpha = .16; tools(x, true); x.restore(); x.globalAlpha = 1; tools(x, false);
    function tools(x: Ctx, shadow: boolean) { const c = (f: string) => shadow ? P.deep : f;
      at(x, 450, 440, 1, .62, () => { path(x, round(-19, -60, 38, 470, 19), c(P.main)); path(x, round(0, -60, 19, 470, [0, 19, 19, 0]), c(MID)); for (let i = 0; i < 6; i++) path(x, round(-19, 40 + i * 26, 38, 10, 3), c(SOFT)); path(x, 'M-9 -40L-7 -210H7L9 -40Z', c(SOFT)); line(x, 'M0 -200C2 -262 60 -286 54 -336C50 -366 20 -372 4 -356', c(SOFT), 12); });
      at(x, 450, 440, 1, -.62, () => { path(x, round(-19, -40, 38, 450, 19), c(P.deep)); path(x, round(0, -40, 19, 450, [0, 19, 19, 0]), c(mix(P.deep, '#000000', .25))); for (let i = 0; i < 6; i++) path(x, round(-19, 60 + i * 26, 38, 10, 3), c(MID)); path(x, 'M-9 -20L-7 -160H7L9 -20Z', c(SOFT)); disc(x, 0, -256, 118, c(P.main));
        if (!shadow) { disc(x, 0, -256, 98, WHITE); x.save(); x.beginPath(); x.arc(0, -256, 98, 0, 7); x.clip(); at(x, 0, -250, .28, .62, () => lit(x, new Path2D(TOOTH), P.pop, POP2, 24, 16)); x.restore(); line(x, 'M-74 -286C-66 -312 -46 -328 -24 -334', BG, 11); } });
    }
  },
  brush(x) {
    back(x, P.pop, mix(P.pop, P.deep, .08)); disc(x, 450, 430, 330, mix(P.pop, WHITE, .2));
    at(x, 452, 470, 1.12, -.5, () => {
      const brush = (f: (c: string) => string) => {
        path(x, 'M-420 8C-300 -10 -200 -22 -60 -14C20 -10 60 -18 110 -18H330Q352 -18 352 6V22Q352 44 330 44H110C60 44 20 38 -60 40C-200 46 -300 40 -420 52Q-446 30 -420 8Z', f(WHITE));
        path(x, 'M-436 30H352V22Q352 44 330 44H110C60 44 20 38 -60 40C-200 46 -300 40 -420 52Q-436 42 -436 30Z', f(BG)); path(x, round(-330, 4, 190, 22, 11), f(P.main));
        for (let i = 0; i < 8; i++) path(x, round(124 + i * 27, -108, 23, 92, [8, 8, 0, 0]), f(i % 2 ? P.main : P.deep));
      };
      x.save(); x.translate(12, 26); x.globalAlpha = .22; brush(() => P.deep); x.restore(); x.globalAlpha = 1; brush(c => c);
      path(x, 'M122 -104C108 -140 146 -160 172 -144C184 -178 236 -180 248 -150C268 -176 316 -170 320 -138C352 -140 356 -104 336 -100C270 -92 180 -92 122 -104Z', WHITE); line(x, 'M160 -122Q196 -146 222 -122T286 -122', BG2, 9);
    });
    for (const [X, Y, r] of [[206, 238, 46], [292, 160, 26], [176, 146, 17], [716, 640, 36], [650, 724, 20]] as const) { disc(x, X, Y, r, mix(P.pop, WHITE, .72)); disc(x, X - r * .28, Y - r * .28, r * .3, WHITE); }
  },
  chair(x) {
    back(x); path(x, 'M0 700H900V852H0Z', P.main); path(x, 'M450 700H900V852H450Z', MID);
    path(x, round(92, 128, 196, 246, 12), SKIN); path(x, 'M190 128H276Q288 128 288 140V362Q288 374 276 374H190Z', WHITE); path(x, round(184, 128, 12, 246, 0), SOFT); path(x, round(92, 246, 196, 12, 0), SOFT);
    // the lamp and its light
    path(x, 'M476 262L640 244L560 520H270Z', mix(BG, WHITE, .5)); line(x, 'M790 0V130L640 176', P.deep, 20); disc(x, 790, 130, 21, MID); at(x, 566, 214, 1, -.16, () => { path(x, round(-104, -44, 208, 74, 37), P.deep); path(x, round(-84, 12, 168, 26, 13), P.pop); });
    // base and column
    path(x, round(330, 738, 330, 34, 17), P.deep); path(x, 'M446 580H560L580 744H426Z', SOFT); path(x, 'M506 580H560L580 744H506Z', tint(.3));
    // seat, back and headrest in one line
    const seat = new Path2D('M196 330C222 300 268 306 288 338L396 508C410 530 430 538 456 538H716C760 538 790 556 800 590L812 630C818 652 796 664 780 650L748 620H410C362 620 336 604 312 566L186 380C174 362 180 346 196 330Z');
    lit(x, seat, WHITE, DIM, 520); path(x, 'M300 540L312 566C336 604 362 620 410 620H748L780 650C796 664 818 652 812 630L806 610C790 600 770 586 744 586H410C370 586 330 576 300 540Z', P.main);
    at(x, 214, 316, 1, -.98, () => lit(x, round(-54, -46, 118, 60, 26), P.main, MID, 10)); line(x, 'M430 500H560', P.deep, 24);
  },
  pattern(x) {
    const s = 300, h = H / 3, cell = (c: number, r: number, bg: string, draw: () => void) => { x.save(); x.beginPath(); x.rect(c * s, r * h, s + .5, h + .5); x.clip(); x.translate(c * s, r * h); x.scale(1, h / s); x.fillStyle = bg; x.fillRect(0, 0, s + 1, s + 1); draw(); x.restore(); };
    const q = (X: number, Y: number, r: number, f: string) => disc(x, X, Y, r, f), mini = (a: string, b: string) => at(x, 150, 146, .4, 0, () => lit(x, new Path2D(TOOTH), a, b, 20, 14));
    cell(0, 0, P.main, () => { q(0, 300, 300, BG); q(0, 300, 180, WHITE); }); cell(1, 0, SKIN, () => mini(P.main, MID)); cell(2, 0, P.deep, () => { q(150, 0, 150, SOFT); q(150, 300, 150, P.main); });
    cell(0, 1, BG, () => { q(150, 150, 112, WHITE); path(x, 'M38 150A112 112 0 0 0 262 150Z', P.pop); }); cell(1, 1, P.pop, () => { q(300, 0, 300, mix(P.pop, WHITE, .78)); q(300, 0, 170, P.pop); }); cell(2, 1, BG2, () => mini(WHITE, SKIN));
    cell(0, 2, P.deep, () => mini(WHITE, BG)); cell(1, 2, P.main, () => { for (let i = 0; i < 4; i++) path(x, round(36 + i * 60, 60 + i * 30, 44, 300, 22), i === 3 ? WHITE : tint(.25 + i * .2)); }); cell(2, 2, SKIN, () => { q(0, 0, 300, SOFT); q(0, 0, 200, P.main); q(0, 0, 100, WHITE); });
  },
};
(globalThis as unknown as { covers: object }).covers = { ids: Object.keys(DRAW), size: SIZE, draw: (id: string, x: Ctx) => DRAW[id]!(x) };
