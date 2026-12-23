// Text pages that run long continue on the next page. The book's type is sized in page widths (cqw), so a
// page holds the same text at any screen size, and a line-count estimate in page units is enough to split it.
// Splits are offsets into the original text (or entry ranges), so the page list stays small and the viewer,
// preview and PDF slice the same text the same way.
import type { ProfileEntry } from './profile';

// In page units (page = 1000 wide, 1333 high; see book.css .text): 2.33cqw type, 1.61 line height.
const CPL = 66;            // characters per line, a little under the measured ~75 so wide letters never overflow
const LH = 37.5;           // line height
const PARA_GAP = 16;       // paragraph margin
const ROOM = 960;          // body height under the eyebrow and title, above the footer, with a little slack
const ENTRY_PAD = 32;      // an entry's top and bottom padding
const DETAIL_GAP = 6;

const linesOf = (s: string) => s.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / CPL)), 0);

/** Character ranges [start, end) of a text, one per page. */
export function splitText(text: string, room = ROOM): [number, number][] {
  const out: [number, number][] = [];
  let pageStart = 0, used = 0;
  const paras: [number, number][] = [];
  const re = /\n{2,}/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) { paras.push([at, m.index]); at = m.index + m[0].length; }
  paras.push([at, text.length]);
  for (let [a, b] of paras) {
    for (;;) {
      const h = linesOf(text.slice(a, b)) * LH + PARA_GAP;
      if (used + h <= room) { used += h; break; }
      const fitLines = Math.floor((room - used - PARA_GAP) / LH);
      if (fitLines >= 2) {
        // Cut this paragraph at a word boundary after about fitLines lines.
        let cut = Math.min(b, a + fitLines * CPL);
        const space = text.lastIndexOf(' ', cut);
        if (space > a + CPL) cut = space + 1;
        out.push([pageStart, cut]);
        pageStart = cut; a = cut; used = 0;
      } else {
        if (pageStart < a) { out.push([pageStart, a]); pageStart = a; }
        else if (used === 0) {   // a paragraph that can't fit even an empty page in one piece: hard cut
          const cut = Math.min(b, a + Math.floor(room / LH) * CPL);
          out.push([a, cut]); pageStart = a = cut; continue;
        }
        used = 0;
      }
    }
  }
  if (pageStart < text.length || out.length === 0) out.push([pageStart, text.length]);
  return out;
}

const entryHeight = (e: ProfileEntry) => ENTRY_PAD
  + linesOf([e.title, e.org, [e.start, e.end].filter(Boolean).join(' – ')].filter(Boolean).join('  ')) * LH
  + (e.detail ? DETAIL_GAP + linesOf(e.detail) * LH : 0);

/** Entry ranges [from, to) of a profile list, one per page. An entry is never split. */
export function splitEntries(entries: ProfileEntry[], room = ROOM): [number, number][] {
  const out: [number, number][] = [];
  let from = 0, used = 0;
  entries.forEach((e, i) => {
    const h = entryHeight(e);
    if (used + h > room && i > from) { out.push([from, i]); from = i; used = 0; }
    used += h;
  });
  out.push([from, entries.length]);
  return out;
}
