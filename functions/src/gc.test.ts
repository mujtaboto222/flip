import { describe, expect, it } from 'vitest';
import { removedIds } from './gc.js';

describe('gc candidates', () => {
  it('lists ids dropped between two versions of a case', () => {
    expect(removedIds(['a', 'b', 'c'], ['b'])).toEqual(['a', 'c']);
    expect(removedIds(['a'], undefined)).toEqual(['a']);
    expect(removedIds(undefined, ['a'])).toEqual([]);
    expect(removedIds(['a', 5], [])).toEqual(['a']);
  });
});
