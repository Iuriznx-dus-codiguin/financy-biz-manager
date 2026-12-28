import { describe, expect, it } from 'vitest';
import { normalizarNome } from './contatos.ts';

// O banco repete esta normalização (paridade em scripts/db/testes/69_contatos.privilegiado.sql, com os mesmos exemplos).
describe('normalizarNome', () => {
  it.each([
    ['  Maria  da   Silva ', 'maria da silva'],
    ['JOÃO AÇÃO', 'joao acao'],
    ['Ñandú', 'nandu'],
    ['Maria\tSilva\n', 'maria silva'],
    ['', ''],
    ['   ', ''],
    ['Jose\u0301', 'jose'],
    ['Ana\u00a0Lima', 'ana lima'],
    ['Ö', 'o'],
  ])('%j vira %j', (entrada, esperado) => {
    expect(normalizarNome(entrada)).toBe(esperado);
  });
});
