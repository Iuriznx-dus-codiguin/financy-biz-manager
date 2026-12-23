import { describe, expect, it } from 'vitest';
import { apenasAUltima } from './apenasAUltima';

describe('apenasAUltima', () => {
  it('a resposta de uma chamada antiga deixa de valer quando outra começa', () => {
    const seq = { current: 0 };
    const primeira = apenasAUltima(seq);
    expect(primeira()).toBe(true);
    const segunda = apenasAUltima(seq);
    expect(primeira()).toBe(false);
    expect(segunda()).toBe(true);
  });
});
