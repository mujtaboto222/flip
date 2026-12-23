// One picture for each feature on the landing page, in the style of the book's portraits: flat shapes, light from
// the left, tints of the brand blue, and coral for the one thing the picture is about.
import { caseArt, CASE_ART } from './case-art';
import { line, mix, PALETTE as P, path, PORTRAIT, portrait, type Teeth, type Who } from './portraits';
type Ctx = CanvasRenderingContext2D;
export type Feature = 'compare' | 'sort' | 'magazine' | 'lock' | 'privacy' | 'share';
const W = 900, H = 600;
const tint = (k: number) => mix(P.main, '#ffffff', k);
const BG = tint(.72), BG2 = tint(.58), SKIN = tint(.9), SOFT = tint(.45), MID = mix(P.main, P.deep, .35), RULE = tint(.76);

const box = (x: Ctx, X: number, Y: number, w: number, h: number, r: number, f: string) => { x.fillStyle = f; x.beginPath(); x.roundRect(X, Y, w, h, r); x.fill(); };
function back(x: Ctx) { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, BG); g.addColorStop(1, BG2); x.fillStyle = g; x.fillRect(0, 0, W, H); }
/** A white sheet with a flat shadow. */
function sheet(x: Ctx, X: number, Y: number, w: number, h: number, r = 16) { x.globalAlpha = .2; box(x, X + 12, Y + 16, w, h, r, P.deep); x.globalAlpha = 1; box(x, X, Y, w, h, r, '#ffffff'); }
/** A portrait filling a rounded box, cut like a photo (top: how far down the picture starts, 0 to 1). */
function face(x: Ctx, X: number, Y: number, w: number, h: number, who: Who, happy: boolean, teeth?: Teeth, r = 10, top = .06) {
  x.save(); x.beginPath(); x.roundRect(X, Y, w, h, r); x.clip();
  const k = Math.max(w / PORTRAIT.w, h / (PORTRAIT.h * (1 - top)));
  x.translate(X + (w - PORTRAIT.w * k) / 2, Y - PORTRAIT.h * k * top); x.scale(k, k); portrait(x, who, happy, teeth); x.restore();
}
function tooth(x: Ctx, X: number, Y: number, w: number, h: number, kind: 'implant' | 'restoration' | 'prostho', after: boolean) {
  x.save(); x.beginPath(); x.roundRect(X, Y, w, h, 8); x.clip(); const k = Math.max(w / CASE_ART.w, h / CASE_ART.h);
  x.translate(X + (w - CASE_ART.w * k) / 2, Y + (h - CASE_ART.h * k) / 2); x.scale(k, k); caseArt(x, kind, after); x.restore();
}
const tilt = (x: Ctx, X: number, Y: number, a: number, draw: () => void) => { x.save(); x.translate(X, Y); x.rotate(a); draw(); x.restore(); };
const disc = (x: Ctx, X: number, Y: number, r: number, f: string) => { x.fillStyle = f; x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill(); };

const DRAW: Record<Feature, (x: Ctx) => void> = {
  compare(x) {
    back(x);
    sheet(x, 116, 76, 328, 448); face(x, 134, 94, 292, 360, 'b', false); box(x, 134, 480, 110, 16, 8, RULE);
    sheet(x, 456, 76, 328, 448); face(x, 474, 94, 292, 360, 'b', true); box(x, 474, 480, 110, 16, 8, P.pop);
    disc(x, 450, 274, 44, P.pop); line(x, 'M432 254L412 274L432 294M468 254L488 274L468 294', '#ffffff', 10);
  },
  sort(x) {
    back(x);
    x.globalAlpha = .2; path(x, 'M70 520H854L824 562H100Z', P.deep); x.globalAlpha = 1;
    box(x, 150, 70, 600, 420, 26, P.deep); box(x, 170, 90, 560, 372, 12, '#ffffff');
    path(x, 'M80 490H820V508A34 34 0 0 1 786 542H114A34 34 0 0 1 80 508Z', P.main); path(x, 'M450 490H820V508A34 34 0 0 1 786 542H450Z', MID); box(x, 386, 490, 128, 16, 8, SOFT);
    // three kinds of photo, each in its own column
    [194, 372, 550].forEach((X, c) => {
      box(x, X, 112, 156, 330, 12, SKIN); box(x, X + 14, 126, 74, 12, 6, c === 1 ? P.pop : SOFT);
      for (let r = 0; r < 2; r++) { const Y = 152 + r * 142;
        if (c === 1 && r === 1) { x.setLineDash([10, 10]); x.strokeStyle = P.pop; x.lineWidth = 4; x.beginPath(); x.roundRect(X + 14, Y, 128, 130, 8); x.stroke(); x.setLineDash([]); continue; }
        if (c === 0) face(x, X + 14, Y, 128, 130, r ? 'c' : 'a', !r, undefined, 8, .1); else if (c === 1) tooth(x, X + 14, Y, 128, 130, 'restoration', true); else xray(x, X + 14, Y, 128, 130, r === 1); }
    });
    tilt(x, 520, 420, .16, () => { sheet(x, -78, -80, 156, 158, 12); tooth(x, -66, -68, 132, 134, 'prostho', false); });
  },
  magazine(x) {
    back(x);
    tilt(x, 416, 306, -.07, () => {
      x.globalAlpha = .2; box(x, -352, -206, 736, 444, 14, P.deep); x.globalAlpha = 1; box(x, -372, -226, 744, 452, 18, P.main);
      box(x, -356, -212, 356, 424, 8, '#ffffff'); box(x, 0, -212, 356, 424, 8, '#ffffff');
      x.save(); x.beginPath(); x.roundRect(-356, -212, 356, 424, [8, 0, 0, 8]); x.clip(); face(x, -356, -212, 356, 424, 'c', true, undefined, 0, .1); x.restore();
      x.fillStyle = P.main; x.font = '300 56px "Folio Display","Segoe UI",sans-serif'; x.letterSpacing = '-0.03em'; x.fillText('A new smile', 32, -128); x.letterSpacing = '0em';
      box(x, 32, -96, 66, 10, 5, P.pop);
      // text running around a small photo
      for (let i = 0; i < 4; i++) box(x, 32, -58 + i * 28, 128, 11, 5, RULE); tooth(x, 180, -62, 146, 118, 'implant', true);
      for (let i = 0; i < 5; i++) box(x, 32, 78 + i * 26, i === 4 ? 180 : 294, 11, 5, RULE);
      const g = x.createLinearGradient(-50, 0, 50, 0); g.addColorStop(0, 'rgba(12,42,82,0)'); g.addColorStop(.5, 'rgba(12,42,82,.3)'); g.addColorStop(1, 'rgba(12,42,82,0)'); x.fillStyle = g; x.fillRect(-50, -212, 100, 424);
    });
    [P.pop, P.deep, SOFT].forEach((c, i) => { disc(x, 842, 408 + i * 60, 27, '#ffffff'); disc(x, 842, 408 + i * 60, 20, c); });
  },
  lock(x) {
    back(x); sheet(x, 190, 56, 520, 488);
    face(x, 210, 76, 480, 448, 'a', true, undefined, 10, .06);
    // the picture turns into code from left to right
    x.save(); x.beginPath(); x.roundRect(210, 76, 480, 448, 10); x.clip();
    let s = 9; const r = () => (s = s * 16807 % 2147483647) / 2147483647, n = 32;
    for (let j = 0; j < 14; j++) for (let i = 0; i < 15; i++) { const k = r(), t = r(); if (i / 15 + (k - .5) * .34 < .5) continue; x.fillStyle = t < .3 ? P.deep : t < .6 ? MID : t < .85 ? P.main : SOFT; x.fillRect(210 + i * n, 76 + j * n, n + .5, n + .5); if (t > .22 && t < .72) { x.fillStyle = tint(.6); x.font = '600 19px ui-monospace,Consolas,monospace'; x.textAlign = 'center'; x.fillText('A7x9KqZ3mR0f'[Math.floor(k * 12)]!, 210 + i * n + 16, 76 + j * n + 23); x.textAlign = 'left'; } }
    x.restore();
    x.globalAlpha = .25; box(x, 594, 372, 204, 164, 26, P.deep); x.globalAlpha = 1;
    line(x, 'M632 372V318A52 52 0 0 1 736 318V372', '#ffffff', 26);
    box(x, 582, 356, 204, 164, 26, P.pop); x.save(); x.beginPath(); x.roundRect(582, 356, 204, 164, 26); x.clip(); x.fillStyle = mix(P.pop, P.deep, .16); x.fillRect(684, 356, 102, 164); x.restore();
    disc(x, 684, 424, 19, '#ffffff'); line(x, 'M684 430V462', '#ffffff', 15);
  },
  privacy(x) {
    back(x); sheet(x, 230, 50, 440, 500); face(x, 250, 70, 400, 460, 'b', true, undefined, 10, .08);
    // the eyes, covered with large pixels
    const k = Math.max(400 / PORTRAIT.w, 460 / (PORTRAIT.h * .92)), ox = 250 + (400 - PORTRAIT.w * k) / 2, oy = 70 - PORTRAIT.h * k * .08;
    const cx = ox + 450 * k, cy = oy + (600 + (470 - 548) * 1.1) * k, tones = [tint(.62), tint(.35), P.deep, tint(.5), MID, tint(.72), SOFT, P.main]; let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) { x.fillStyle = tones[Math.floor(r() * tones.length)]!; x.fillRect(cx - 124 + i * 31, cy - 46 + j * 31, 31.5, 31.5); }
    // the handles of the tool
    line(x, `M${cx - 142} ${cy - 34}V${cy - 64}H${cx - 112}M${cx + 142} ${cy - 34}V${cy - 64}H${cx + 112}M${cx - 142} ${cy + 34}V${cy + 64}H${cx - 112}M${cx + 142} ${cy + 34}V${cy + 64}H${cx + 112}`, P.pop, 11);
    path(x, `M${cx + 150} ${cy + 70}L${cx + 150} ${cy + 156}L${cx + 172} ${cy + 136}L${cx + 188} ${cy + 172}L${cx + 206} ${cy + 164}L${cx + 190} ${cy + 129}L${cx + 218} ${cy + 126}Z`, P.deep);
  },
  share(x) {
    back(x);
    // the book, sent to a phone and a printed code
    line(x, 'M196 322C270 180 380 150 462 176M462 176L434 146M462 176L430 200', '#ffffff', 11);
    tilt(x, 218, 408, -.08, () => { sheet(x, -124, -124, 248, 248, 20); qr(x, -94, -94, 188); });
    x.globalAlpha = .2; box(x, 504, 64, 268, 500, 40, P.deep); x.globalAlpha = 1; box(x, 488, 46, 268, 500, 40, P.deep); box(x, 502, 60, 240, 472, 28, '#ffffff'); box(x, 590, 72, 64, 12, 6, P.deep);
    face(x, 522, 106, 200, 246, 'f', true, undefined, 10, .06); box(x, 522, 372, 56, 10, 5, P.pop); box(x, 522, 398, 200, 12, 6, RULE); box(x, 522, 422, 140, 12, 6, RULE);
    box(x, 522, 462, 200, 46, 12, P.main); box(x, 576, 480, 92, 10, 5, '#ffffff');
    disc(x, 762, 150, 58, P.pop); x.save(); x.translate(762, 150); x.rotate(-Math.PI / 4); x.strokeStyle = '#ffffff'; x.lineWidth = 10; x.beginPath(); x.roundRect(-38, -13, 40, 26, 13); x.stroke(); x.beginPath(); x.roundRect(-2, -13, 40, 26, 13); x.stroke(); x.restore();
  },
};
/** A small drawn panoramic radiograph. */
function xray(x: Ctx, X: number, Y: number, w: number, h: number, gap: boolean) {
  x.save(); x.beginPath(); x.roundRect(X, Y, w, h, 8); x.clip(); x.fillStyle = P.deep; x.fillRect(X, Y, w, h);
  for (let i = 0; i < 7; i++) for (const up of [-1, 1]) { if (gap && i === 2 && up === 1) continue; const cx = X + 13 + i * 17, c = Y + h / 2 + (i - 3) ** 2 * -1.6; const t = i > 3 ? SOFT : tint(.7); box(x, cx - 7, up < 0 ? c - 22 : c + 3, 14, 19, 4, t); path(x, `M${cx - 5} ${c + up * 20}L${cx} ${c + up * 46}L${cx + 5} ${c + up * 20}Z`, i > 3 ? MID : P.main); }
  x.restore();
}
/** Looks like a QR code; it is a drawing and opens nothing. */
function qr(x: Ctx, X: number, Y: number, size: number) {
  const n = 17, q = size / n; let s = 21; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  x.fillStyle = P.main; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const corner = (i < 6 && j < 6) || (i > 10 && j < 6) || (i < 6 && j > 10); if (!corner && r() < .5) x.fillRect(X + i * q, Y + j * q, q + .4, q + .4); }
  for (const [i, j] of [[0, 0], [12, 0], [0, 12]] as const) { box(x, X + i * q, Y + j * q, 5 * q, 5 * q, 10, P.deep); box(x, X + (i + 1) * q, Y + (j + 1) * q, 3 * q, 3 * q, 5, '#ffffff'); box(x, X + (i + 1.6) * q, Y + (j + 1.6) * q, 1.8 * q, 1.8 * q, 3, P.deep); }
}

/** Fill every <canvas data-art="…"> under root. */
export function featureArt(root: ParentNode) {
  root.querySelectorAll<HTMLCanvasElement>('canvas[data-art]').forEach(c => { c.width = W; c.height = H; const x = c.getContext('2d'); if (x) DRAW[c.dataset.art as Feature](x); });
}
