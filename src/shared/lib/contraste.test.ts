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

  it('aviso do campo de telefone: âmbar escuro sobre o fundo bg-warning/10 passa 4,5 (M7-5)', () => {
    // --warning (laranja a 50%) como texto sobre o próprio tingido dá ~2:1. O aviso usa as cores do Tailwind:
    // texto amber-800 (claro) / amber-300 (escuro); ícone amber-700 / amber-400 (3:1 basta para ícone).
    const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const fundoClaro = misturar(claro.warning, claro.background, 0.1);
    const fundoEscuro = misturar(escuro.warning, escuro.background, 0.1);
    expect(razaoDeContraste(claro.warning, fundoClaro)).toBeLessThan(4.5);
    expect(razaoDeContraste(hex('#92400e'), fundoClaro)).toBeGreaterThanOrEqual(4.5);
    expect(razaoDeContraste(hex('#fcd34d'), fundoEscuro)).toBeGreaterThanOrEqual(4.5);
    expect(razaoDeContraste(hex('#b45309'), claro.background)).toBeGreaterThanOrEqual(3);
    expect(razaoDeContraste(hex('#fbbf24'), escuro.background)).toBeGreaterThanOrEqual(3);
    const campo = readFileSync(new URL('../../components/ui/BrazilianPhoneInput.tsx', import.meta.url), 'utf8');
    expect(campo).not.toMatch(/\btext-warning\b/);
    expect(campo).toContain('text-amber-800 dark:text-amber-300');
  });

  it('matiz da marca não muda', () => {
    for (const tokens of [claro, escuro]) expect(tokens.primary).toMatch(/^142 /);
  });
});
