import { describe, expect, it } from 'vitest';
import { normalizarNome } from './contatos.ts';

// O banco repete esta normalização com translate (paridade testada com os mesmos exemplos).
describe('normalizarNome', () => {
  it.each([
    ['  Maria  da   Silva ', 'maria da silva'],
    ['JOÃO AÇÃO', 'joao acao'],
    ['Ñandú', 'nandu'],
    ['Maria\tSilva\n', 'maria silva'],
    ['', ''],
    ['   ', ''],
  ])('%j vira %j', (entrada, esperado) => {
    expect(normalizarNome(entrada)).toBe(esperado);
  });
});
