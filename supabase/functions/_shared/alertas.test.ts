import { describe, expect, it } from 'vitest';
import { alertasBasicos, alertasDeOrcamento, alertasEmpresariais, type ContextoEmpresarial, formatarTolerancia } from './alertas';
import { formatarBRL } from './dinheiro';
import type { LancamentoRegra } from './financeiro';
import { type ItemOrcamento, resumoDoOrcamento } from './orcamento';

const pendente = (data: string, valor: number, tipo: LancamentoRegra['tipo'] = 'despesa'): LancamentoRegra => ({
  tipo, valor, data, status: 'pendente',
});

const HOJE = '2026-12-17';

describe('alertasBasicos', () => {
  it('conta vencidas, vencendo em 3 dias e fatura fechando, com quantidade e valor', () => {
    const alertas = alertasBasicos({
      hoje: HOJE,
      pendentes: [
        pendente('2026-12-10', 1000), pendente('2026-12-15', 900),
        pendente('2026-12-18', 200), pendente('2026-12-20', 300, 'receita'),
        pendente('2026-12-25', 5000),
      ],
      cartoes: [{ nome: 'Nubank', dia_fechamento: 19, dia_vencimento: 26 }],
    });
    expect(alertas.map((a) => a.tipo)).toEqual(['contas_vencidas', 'vencendo_3_dias', 'fatura_fechando']);

    const [vencidas, vencendo, fatura] = alertas;
    expect(vencidas).toMatchObject({ quantidade: 2, valor: 1900, rota: '/lancamentos?situacao=vencida&periodo=todos' });
    expect(vencidas.titulo).toBe('2 contas vencidas');
    expect(vencidas.detalhe).toBe(formatarBRL(1900));
    expect(vencendo).toMatchObject({ quantidade: 2, valor: 500, rota: '/lancamentos?situacao=proximos_3_dias&periodo=todos' });
    expect(vencendo.titulo).toBe('2 contas vencem em até 3 dias');
    expect(fatura).toMatchObject({ quantidade: 1, valor: 0, rota: '/contas' });
    expect(fatura.titulo).toBe('Fatura do Nubank fecha em 2 dias');
  });

  it('sem pendentes nem cartões não há alertas', () => {
    expect(alertasBasicos({ hoje: HOJE, pendentes: [], cartoes: [] })).toEqual([]);
  });

  it('conta paga vencida não conta', () => {
    const paga: LancamentoRegra = { tipo: 'despesa', valor: 80, data: '2026-12-01', status: 'paga' };
    expect(alertasBasicos({ hoje: HOJE, pendentes: [paga], cartoes: [] })).toEqual([]);
  });

  it('usa o singular e trata o vencimento de hoje como "vencendo", não "vencida"', () => {
    const alertas = alertasBasicos({ hoje: HOJE, pendentes: [pendente('2026-12-16', 10), pendente(HOJE, 20)], cartoes: [] });
    expect(alertas.map((a) => a.titulo)).toEqual(['1 conta vencida', '1 conta vence em até 3 dias']);
  });

  it('o limite de 3 dias é inclusivo e o dia 4 fica de fora', () => {
    const dentro = alertasBasicos({ hoje: HOJE, pendentes: [pendente('2026-12-20', 1)], cartoes: [] });
    const fora = alertasBasicos({ hoje: HOJE, pendentes: [pendente('2026-12-21', 1)], cartoes: [] });
    expect(dentro).toHaveLength(1);
    expect(fora).toEqual([]);
  });

  describe('fatura fechando', () => {
    const cartao = (dia: number) => ({ nome: 'Roxinho', dia_fechamento: dia, dia_vencimento: 28 });

    it('fecha hoje, amanhã e em 3 dias; 4 dias ou já fechada neste mês não alertam', () => {
      const titulo = (dia: number) => alertasBasicos({ hoje: HOJE, pendentes: [], cartoes: [cartao(dia)] })[0]?.titulo;
      expect(titulo(17)).toBe('Fatura do Roxinho fecha hoje');
      expect(titulo(18)).toBe('Fatura do Roxinho fecha amanhã');
      expect(titulo(20)).toBe('Fatura do Roxinho fecha em 3 dias');
      expect(titulo(21)).toBeUndefined();
      expect(titulo(16)).toBeUndefined();
    });

    it('vira o mês: dia 30 de dezembro olhando o fechamento de 2 de janeiro', () => {
      const alertas = alertasBasicos({ hoje: '2026-12-30', pendentes: [], cartoes: [cartao(2)] });
      expect(alertas[0].titulo).toBe('Fatura do Roxinho fecha em 3 dias');
    });

    it('fechamento 31 em mês curto cai no último dia do mês', () => {
      const alertas = alertasBasicos({ hoje: '2027-02-26', pendentes: [], cartoes: [cartao(31)] });
      expect(alertas[0].titulo).toBe('Fatura do Roxinho fecha em 2 dias');
    });

    it('vários cartões viram um alerta só, com os nomes no detalhe', () => {
      const alertas = alertasBasicos({
        hoje: HOJE, pendentes: [],
        cartoes: [cartao(18), { nome: 'Azul', dia_fechamento: 19, dia_vencimento: 1 }],
      });
      expect(alertas).toHaveLength(1);
      expect(alertas[0]).toMatchObject({ quantidade: 2, titulo: '2 faturas fecham em até 3 dias', detalhe: 'Roxinho, Azul' });
    });
  });
});

describe('alertasDeOrcamento', () => {
  const nomes: Record<string, string> = { mercado: 'Mercado', lazer: 'Lazer', transporte: 'Transporte' };
  const nomeDe = (item: ItemOrcamento) => nomes[item.categoria] ?? item.categoria;

  /** Resumo de dezembro a partir de [categoria, orçado, gasto]. */
  const resumo = (linhas: [string, number, number][]) => resumoDoOrcamento(
    linhas.map(([categoria, valor_mensal]) => ({ categoria, categoria_personalizada: '', valor_mensal })),
    linhas.map(([categoria, , valor]) => ({
      tipo: 'despesa' as const, status: 'paga' as const, data: '2026-12-05', categoria, valor,
    })),
    '2026-12-01',
  );

  it('um alerta de estourado e um de atenção, com nomes, percentuais e valores', () => {
    const alertas = alertasDeOrcamento(
      resumo([['mercado', 600, 500], ['lazer', 100, 120], ['transporte', 200, 50]]),
      nomeDe,
    );
    expect(alertas).toEqual([
      {
        tipo: 'orcamento_estourado', titulo: '1 categoria passou do orçamento', detalhe: 'Lazer 120%',
        quantidade: 1, valor: 20, rota: '/orcamento',
      },
      {
        tipo: 'orcamento_atencao', titulo: '1 categoria chegou a 80% do orçamento', detalhe: 'Mercado 83%',
        quantidade: 1, valor: 100, rota: '/orcamento',
      },
    ]);
  });

  it('todos ok não geram alerta', () => {
    expect(alertasDeOrcamento(resumo([['mercado', 600, 100], ['lazer', 100, 0]]), nomeDe)).toEqual([]);
  });

  it('4 estourados mostram 3 nomes e "e mais 1"', () => {
    const [alerta] = alertasDeOrcamento(
      resumo([['a', 100, 150], ['b', 100, 140], ['c', 100, 130], ['d', 100, 100.1]]),
      nomeDe,
    );
    expect(alerta).toMatchObject({
      titulo: '4 categorias passaram do orçamento',
      detalhe: 'a 150%, b 140%, c 130% e mais 1',
      quantidade: 4,
      valor: 120.1,
    });
  });

  it('em exatamente 100% diz que atingiu, não que passou', () => {
    expect(alertasDeOrcamento(resumo([['a', 100, 100]]), nomeDe)[0]).toMatchObject({
      tipo: 'orcamento_estourado', titulo: '1 categoria atingiu o orçamento', valor: 0,
    });
    expect(alertasDeOrcamento(resumo([['a', 100, 100], ['b', 50, 50]]), nomeDe)[0].titulo)
      .toBe('2 categorias atingiram o orçamento');
  });

  it('com categorias no limite e acima dele, diz que chegaram a 100%', () => {
    expect(alertasDeOrcamento(resumo([['a', 100, 100], ['b', 100, 130]]), nomeDe)[0]).toMatchObject({
      titulo: '2 categorias chegaram a 100% do orçamento', valor: 30,
    });
  });

  it('usa o plural na atenção', () => {
    const [alerta] = alertasDeOrcamento(resumo([['a', 100, 90], ['b', 200, 170]]), nomeDe);
    expect(alerta).toMatchObject({
      titulo: '2 categorias chegaram a 80% do orçamento', detalhe: 'a 90%, b 85%', valor: 40,
    });
  });
});

describe('alertasEmpresariais', () => {
  const vazio: ContextoEmpresarial = { projecao30: null, tetoMei: null, fatorR: null };

  it('avisa saldo previsto negativo, teto do MEI e Fator R', () => {
    const alertas = alertasEmpresariais({
      projecao30: { primeiroNegativo: '2027-01-08', menorSaldo: -1500.5 },
      tetoMei: { percentual: 0.8567, faixa: 'atencao', tolerancia: 0.2 },
      fatorR: { fator: 0.2, meta: 0.28, faltaPorMes: 1600 },
    });
    expect(alertas).toEqual([
      {
        tipo: 'saldo_projetado_negativo', titulo: 'Saldo previsto negativo',
        detalhe: `O caixa fica negativo em 08/01. Menor saldo: ${formatarBRL(-1500.5)}.`,
        quantidade: 1, valor: -1500.5, rota: '/fluxo-caixa',
      },
      {
        tipo: 'teto_mei', titulo: 'Faturamento perto do teto do MEI',
        detalhe: 'Você já faturou 85% do teto do ano.', quantidade: 1, valor: 0, rota: '/impostos',
      },
      {
        tipo: 'fator_r', titulo: 'Fator R abaixo de 28%',
        detalhe: `Hoje em 20,0%. Faltam cerca de ${formatarBRL(1600)} por mês de pró-labore ou folha.`,
        quantidade: 1, valor: 1600, rota: '/impostos',
      },
    ]);
  });

  it('muda o título do teto conforme a faixa', () => {
    const titulo = (faixa: 'ok' | 'excedido' | 'retroativo') =>
      alertasEmpresariais({ ...vazio, tetoMei: { percentual: 1.3, faixa, tolerancia: 0.2 } })[0]?.titulo;
    expect(titulo('ok')).toBeUndefined();
    expect(titulo('excedido')).toBe('Teto do MEI ultrapassado');
    expect(titulo('retroativo')).toBe('Teto do MEI ultrapassado em mais de 20%');
  });

  it('tolerância com uma casa e sem ,0', () => {
    expect(formatarTolerancia(0.2)).toBe('20%');
    expect(formatarTolerancia(0.255)).toBe('25,5%');
  });

  it('o percentual do título retroativo vem da tolerância do parâmetro', () => {
    const [alerta] = alertasEmpresariais({ ...vazio, tetoMei: { percentual: 1.5, faixa: 'retroativo', tolerancia: 0.255 } });
    expect(alerta.titulo).toBe('Teto do MEI ultrapassado em mais de 25,5%');
  });

  it('não arredonda para cima até a meta nem até 100%', () => {
    const [teto, fator] = alertasEmpresariais({
      ...vazio,
      tetoMei: { percentual: 0.9999, faixa: 'atencao', tolerancia: 0.2 },
      fatorR: { fator: 0.27999, meta: 0.28, faltaPorMes: 0.1 },
    });
    expect(teto.detalhe).toBe('Você já faturou 99% do teto do ano.');
    expect(fator.detalhe).toContain('Hoje em 27,9%.');
  });

  it('sem dados, sem saldo negativo ou com o Fator R na meta não há alerta', () => {
    expect(alertasEmpresariais(vazio)).toEqual([]);
    expect(alertasEmpresariais({
      projecao30: { primeiroNegativo: null, menorSaldo: 10 },
      tetoMei: null,
      fatorR: { fator: 0.3, meta: 0.28, faltaPorMes: 0 },
    })).toEqual([]);
    expect(alertasEmpresariais({ ...vazio, fatorR: { fator: null, meta: 0.28, faltaPorMes: 0 } })).toEqual([]);
  });
});
