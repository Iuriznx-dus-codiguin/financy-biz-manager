// Ligação entre o campo de telefone e as mensagens mostradas (aria-describedby), sem DOM: renderiza o HTML.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { validateAndNormalizePhone } from '@/shared/lib/evolutionPhoneValidation';
import { BrazilianPhoneInput } from './BrazilianPhoneInput';

// A validação mora no mesmo módulo que grava correções; o cliente real exige localStorage.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

function renderizar(value: string, error?: string) {
  const html = renderToStaticMarkup(createElement(BrazilianPhoneInput, { id: 'tel', value, error, onChange: () => {} }));
  const input = html.match(/<input[^>]*>/)![0];
  return {
    html,
    invalido: input.includes('aria-invalid="true"'),
    descricao: input.match(/aria-describedby="([^"]*)"/)?.[1],
    regiao: html.match(/<div id="tel-mensagem" aria-live="polite"[^>]*>(.*)/)?.[1] ?? '',
  };
}
const vezes = (html: string, texto: string) => html.split(texto).length - 1;

describe('BrazilianPhoneInput: mensagens ligadas ao campo', () => {
  it('campo só com +55: sem mensagem nem descrição, e a região de aviso já existe', () => {
    const r = renderizar('');
    expect(r.html).toContain('id="tel-mensagem" aria-live="polite"');
    expect(r.descricao).toBeUndefined();
    expect(r.invalido).toBe(false);
  });
  it.each(['+551', '+5511'])('número inválido (%s): o erro descreve o campo', (numero) => {
    const erro = validateAndNormalizePhone(numero).error!;
    const r = renderizar(numero);
    expect(r.invalido).toBe(true);
    expect(r.descricao).toBe('tel-mensagem');
    expect(vezes(r.regiao, erro)).toBe(1);
  });
  it('erro de fora igual ao da validação aparece uma vez só', () => {
    const erro = validateAndNormalizePhone('+5511').error!;
    expect(vezes(renderizar('+5511', erro).html, erro)).toBe(1);
  });
  it('número já usado: mostra o erro de fora, sem "Número válido" junto', () => {
    const r = renderizar('+5511977776666', 'Este número já está cadastrado');
    expect(r.invalido).toBe(true);
    expect(r.descricao).toBe('tel-mensagem');
    expect(r.regiao).toContain('Este número já está cadastrado');
    expect(r.html).not.toContain('Número válido');
  });
  it('aviso (número fixo) também descreve o campo', () => {
    const numero = '+551133334444';
    const aviso = validateAndNormalizePhone(numero).warning!;
    const r = renderizar(numero);
    expect(r.invalido).toBe(false);
    expect(r.descricao).toBe('tel-mensagem');
    expect(r.regiao).toContain(aviso);
  });
});
