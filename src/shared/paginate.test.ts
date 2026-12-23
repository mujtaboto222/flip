import { describe, expect, it } from 'vitest';
import { splitEntries, splitText } from './paginate';
import { composeBook } from './book';
import { emptyProfile, type ProfileEntry } from './profile';

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i % 10}`).join(' ');

describe('text pagination', () => {
  it('keeps short text on one page', () => {
    expect(splitText('A short biography.')).toEqual([[0, 18]]);
  });
  it('splits long text into contiguous ranges covering every character, cut between words', () => {
    const text = [words(300), words(200), words(250)].join('\n\n');
    const parts = splitText(text);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts[0]![0]).toBe(0);
    expect(parts.at(-1)![1]).toBe(text.length);
    for (let i = 1; i < parts.length; i++) {
      expect(parts[i]![0]).toBe(parts[i - 1]![1]);
      const cut = parts[i]![0];
      expect(text[cut - 1] === ' ' || text[cut - 1] === '\n').toBe(true);
    }
  });
  it('splits a list between entries, never inside one', () => {
    const e = (i: number): ProfileEntry => ({ id: `e${i}`, title: `Entry ${i}`, org: 'Org', start: '2020', end: '2021', detail: words(60) });
    const list = Array.from({ length: 30 }, (_, i) => e(i));
    const parts = splitEntries(list);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.flatMap(([a, b]) => Array.from({ length: b - a }, (_, k) => a + k))).toEqual(list.map((_, i) => i));
  });
  it('composeBook adds continuation pages for a long biography', () => {
    const profile = { ...emptyProfile(), bio: words(600) };
    const draft = { title: 't', type: 'professional', sections: [{ id: 'a', kind: 'about', enabled: true }], design: { cover: 'plain', accent: '#257de0', captions: true, layout: 'even', font: 'modern' } } as never;
    const pages = composeBook(draft, [], profile).filter(p => p.kind === 'section');
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.map(p => p.kind === 'section' && p.part)).toEqual(pages.map((_, i) => i));
  });
});
