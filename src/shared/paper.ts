// The colour of a book's pages (Design.page) and what follows from it: text, lines and accents that stay readable
// on it, white on dark pages. White pages, the default, need none of this and keep the colours in book.css.
type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hex = (c: Rgb) => `#${c.map(n => Math.round(n).toString(16).padStart(2, '0')).join('')}`;
const light = (c: Rgb) => {
  const [r, g, b] = c.map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (a: Rgb, b: Rgb, t: number) => a.map((n, i) => n + (b[i]! - n) * t) as Rgb;

export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
/** Dark enough that white reads better on it than black. */
export const isDark = (color: string) => light(rgb(color)) < 0.18;

/** The page colours offered in Design; any other can be picked too. */
export const PAGE_COLORS = ['#ffffff', '#f2f4f7', '#e8f0fb', '#fdeef0', '#1d6cc8', '#0c2a52', '#1f3b2d', '#2b2b2e', '#0e0e10'] as const;

/** CSS variables for a book with pages of this colour; none for white. Set on the element that carries .book. */
export function paperVars(page: string | undefined, accent: string): Record<string, string> {
  if (!isHex(page) || page.toLowerCase() === '#ffffff') return {};
  const paper = rgb(page), ink: Rgb = isDark(page) ? [255, 255, 255] : [10, 10, 10];
  /** Between from and the text colour: the first step that can be read on the page. */
  const readable = (from: Rgb, start = 0) => { for (let t = start; t < 1; t += 0.05) { const c = mix(from, ink, t); if (contrast(c, paper) >= 4.5) return hex(c); } return hex(ink); };
  return {
    '--paper': hex(paper), '--ink': hex(ink), '--ink-2': readable(paper, 0.68), '--ink-3': readable(paper, 0.6),
    '--line': hex(mix(paper, ink, 0.18)), '--cell': hex(mix(paper, ink, 0.07)), '--accent-text': readable(rgb(accent)),
    '--edge': hex(mix(paper, isDark(page) ? [255, 255, 255] : [0, 0, 0], 0.14)),
  };
}
