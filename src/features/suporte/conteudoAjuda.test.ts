import { describe, expect, it } from 'vitest';
import { guiasDoModo, perguntasDoModo } from './conteudoAjuda';

const MODOS = ['personal', 'business'] as const;

const textos = (modo: (typeof MODOS)[number]) => [
  ...perguntasDoModo(modo).flatMap((p) => [p.pergunta, p.resposta]),
  ...guiasDoModo(modo).flatMap((g) => [g.titulo, ...g.passos]),
];

const FORA_DO_MENU = {
  personal: [/fluxo de caixa/i, /\bDRE\b/i, /cadastros/i, /impostos/i, /\bfolha\b/i, /retirada/i],
  business: [/orçamento/i, /objetivos/i, /relatórios/i],
};
// Nomes de telas que saíram, com maiúscula: "dia de fechamento" e "receitas e despesas" continuam sendo texto comum.
const SAIRAM = [/Fechamento/, /Equipe/, /Receitas e Despesas/, /Impostos e Taxas/, /\bMetas\b/, /ilimitad/i];

describe('conteúdo da Central de Ajuda', () => {
  it('nenhum texto cita tela fora do menu do modo', () => {
    for (const modo of MODOS) {
      for (const texto of textos(modo)) {
        for (const tela of [...FORA_DO_MENU[modo], ...SAIRAM]) expect(texto).not.toMatch(tela);
      }
    }
  });

  it('cada guia tem de 3 a 6 passos e título único', () => {
    for (const modo of MODOS) {
      const guias = guiasDoModo(modo);
      for (const guia of guias) {
        expect(guia.passos.length).toBeGreaterThanOrEqual(3);
        expect(guia.passos.length).toBeLessThanOrEqual(6);
      }
      expect(new Set(guias.map((g) => g.titulo)).size).toBe(guias.length);
      expect(new Set(guias.map((g) => g.id)).size).toBe(guias.length);
    }
  });

  it('traz os guias de cada modo', () => {
    expect(guiasDoModo('personal').map((g) => g.titulo)).toEqual(['Primeiros passos', 'Orçamento do mês', 'Contas e cartões']);
    expect(guiasDoModo('business').map((g) => g.titulo)).toEqual(['Primeiros passos', 'Fluxo de caixa e DRE', 'Impostos da empresa']);
  });

  it('responde os assuntos comuns e os de cada modo', () => {
    const comuns = [/faço um lançamento/i, /conta a pagar/i, /fatura/i, /OFX/, /categorias/i, /trocar de/i, /assinatura/i, /celular/i];
    const doModo = {
      personal: [/orçamento/i, /objetivos/i, /sobrou no mês/i],
      business: [/fluxo de caixa.*DRE/i, /fornecedores/i, /retirada do sócio/i, /impostos/i],
    };
    for (const modo of MODOS) {
      const perguntas = perguntasDoModo(modo).map((p) => p.pergunta);
      for (const assunto of [...comuns, ...doModo[modo]]) expect(perguntas.join('\n')).toMatch(assunto);
      expect(new Set(perguntas).size).toBe(perguntas.length);
    }
  });

  it('explica o cancelamento e a carência nos dois modos (D-11, D-12)', () => {
    for (const modo of MODOS) {
      const pergunta = perguntasDoModo(modo).find((p) => /cancelar/i.test(p.pergunta));
      expect(pergunta?.resposta).toContain('o acesso continua até o fim do período já pago');
      expect(pergunta?.resposta).toContain('mais 3 dias de carência');
    }
  });

  it('os guias usam só caracteres que a fonte do PDF desenha (Latin-1)', () => {
    for (const modo of MODOS) {
      for (const guia of guiasDoModo(modo)) {
        for (const texto of [guia.titulo, ...guia.passos]) expect(texto).toMatch(/^[\x20-\xFF]+$/);
      }
    }
  });
});
