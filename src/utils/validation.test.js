import { describe, expect, it } from 'vitest';

import { normaliseIndexName } from 'utils/validation';

describe('normaliseIndexName', () => {
  it.each([
    ['Béton armé', 'Beton_arme'],
    ['Rock Wool (dense)', 'Rock_Wool_dense'],
    ['__-a--b_c-__', 'a--b_c'],
    ['-x-', 'x'],
    ['_-_', ''],
    ['', ''],
    [null, ''],
  ])('converts %j to %j', (input, expected) => {
    expect(normaliseIndexName(input)).toBe(expected);
  });
});
