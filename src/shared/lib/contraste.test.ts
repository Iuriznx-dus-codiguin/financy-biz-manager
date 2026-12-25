import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { misturar, razaoDeContraste, tokensDoCss } from './contraste';

const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
const claro = tokensDoCss(css, 'claro');
const escuro = tokensDoCss(css, 'escuro');

const reprovados = (tokens: Record<string, string>, pares: [string, string][]) =>
  pares
    .map(([texto, fundo]) => ({ par: `${texto} × ${fundo}`, razao: razaoDeContraste(tokens[texto], tokens[fundo]) }))
    .filter(({ razao }) => razao < 4.5);

describe('contraste do tema', () => {
  it('razão de contraste bate com a referência', () => {
    expect(razaoDeContraste('0 0% 0%', '0 0% 100%')).toBeCloseTo(21, 2);
    expect(razaoDeContraste('142 76% 36%', '0 0% 100%')).toBeCloseTo(3.35, 2);
  });

  it('pares do tema claro passam 4,5', () => {
    expect(reprovados(claro, [
      ['primary', 'primary-foreground'],
      ['primary', 'background'],
      ['destructive', 'destructive-foreground'],
      ['destructive', 'background'],
      ['muted-foreground', 'background'],
    ])).toEqual([]);
  });

  it('texto sobre fundo tingido (10%) passa 4,5 no tema claro', () => {
    for (const nome of ['primary', 'destructive']) {
      const tingido = misturar(claro[nome], claro.background, 0.1);
      expect(razaoDeContraste(claro[nome], tingido), nome).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('pares do tema escuro passam 4,5', () => {
    expect(reprovados(escuro, [
      ['primary', 'primary-foreground'],
      ['primary-texto', 'background'],
      ['destructive', 'destructive-foreground'],
      ['destructive-texto', 'background'],
      ['muted-foreground', 'background'],
    ])).toEqual([]);
  });

  it('no escuro, o texto verde e vermelho usa os tokens de texto, depois dos utilitários', () => {
    const depois = css.slice(css.indexOf('@tailwind utilities'));
    expect(depois).toMatch(/^\.dark \.text-primary\s*\{\s*color:\s*hsl\(var\(--primary-texto\)\);\s*\}/m);
    expect(depois).toMatch(/^\.dark \.text-destructive\s*\{\s*color:\s*hsl\(var\(--destructive-texto\)\);\s*\}/m);
  });

  it('matiz da marca não muda', () => {
    for (const tokens of [claro, escuro]) expect(tokens.primary).toMatch(/^142 /);
  });
});
