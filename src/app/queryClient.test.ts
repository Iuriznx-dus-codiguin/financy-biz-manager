import { describe, expect, it } from 'vitest';
import { queryClient } from './queryClient';

describe('padrões do React Query', () => {
  it('não repete mutações: uma gravação confirmada com a resposta perdida não pode ser feita em dobro', () => {
    expect(queryClient.getDefaultOptions().mutations?.retry).toBe(0);
  });

  it('repete consultas até duas vezes, menos em erro 4xx que não seja 429', () => {
    const repetir = queryClient.getDefaultOptions().queries?.retry as (falhas: number, erro: unknown) => boolean;
    expect(repetir(0, { status: 500 })).toBe(true);
    expect(repetir(2, { status: 500 })).toBe(false);
    expect(repetir(0, { status: 403 })).toBe(false);
    expect(repetir(0, { status: 429 })).toBe(true);
  });
});
