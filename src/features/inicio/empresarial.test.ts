import { describe, expect, it } from 'vitest';
import type { LancamentoRegra } from '@/shared/lib/financeiro';
import type { Projecao } from '@/shared/lib/fluxoCaixa';
import { somarDias } from '@/shared/lib/datas';
import { contextoEmpresarial, fiscalParaAlertas, resumoDeVencimentos } from './empresarial';

const HOJE = '2026-12-25';
const pendente = (tipo: 'receita' | 'despesa', valor: number, emDias: number): LancamentoRegra => ({
  tipo, valor, data: somarDias(HOJE, emDias), status: 'pendente', conta_id: null,
});

describe('resumoDeVencimentos', () => {
  it('separa atrasados do que vence de hoje a 7 dias', () => {
    const resumo = resumoDeVencimentos([
      pendente('despesa', 1900, -1),
      pendente('receita', 3400, 3),
      pendente('despesa', 2100, 7),
      pendente('despesa', 500, 8),
    ], HOJE);
    expect(resumo).toEqual({ atrasados: { quantidade: 1, valor: 1900 }, pagar7: 2100, receber7: 3400 });
  });

  it('soma receitas e despesas atrasadas, conta hoje nos 7 dias e ignora o que já foi pago', () => {
    const resumo = resumoDeVencimentos([
      pendente('despesa', 0.1, -3),
      pendente('receita', 0.2, -40),
      pendente('despesa', 80, 0),
      { ...pendente('despesa', 999, -2), status: 'paga' },
    ], HOJE);
    expect(resumo).toEqual({ atrasados: { quantidade: 2, valor: 0.3 }, pagar7: 80, receber7: 0 });
  });
});

describe('contextoEmpresarial', () => {
  const projecao: Projecao = {
    saldoInicial: 100,
    dias: [],
    primeiroNegativo: '2027-01-05',
    menorSaldo: { data: '2027-01-07', valor: -350 },
  };

  it('leva a projeção com negativo e o teto em atenção para os alertas', () => {
    const usado = { vigencia_inicio: '2018-01-01', fonte: 'LC 123/2006', provisorio: false };
    const contexto = contextoEmpresarial(projecao, {
      teto: { faturamento: 70000, limite: 81000, percentual: 70000 / 81000, faixa: 'atencao', tolerancia: 0.2, usado },
      fatorR: null,
    });
    expect(contexto).toEqual({
      projecao30: { primeiroNegativo: '2027-01-05', menorSaldo: -350 },
      tetoMei: { percentual: 70000 / 81000, faixa: 'atencao', tolerancia: 0.2 },
      fatorR: null,
    });
  });

  it('sem nada para calcular, o contexto fica vazio', () => {
    expect(contextoEmpresarial(null, { teto: null, fatorR: null }))
      .toEqual({ projecao30: null, tetoMei: null, fatorR: null });
  });
});

describe('fiscalParaAlertas', () => {
  const usado = { vigencia_inicio: '2018-01-01', fonte: 'LC 123/2006', provisorio: false };
  const fatorR = {
    folha12: 1000, rbt12: 10000, fator: 0.1, meta: 0.28, atingido: false, faltaNoPeriodo: 1800, faltaPorMes: 150, usado,
  };
  const teto = { faturamento: 70000, limite: 81000, percentual: 0.86, faixa: 'atencao' as const, tolerancia: 0.2, usado };

  it('com a leitura fiscal completa, o teto e o Fator R chegam aos alertas', () => {
    const contexto = contextoEmpresarial(null, fiscalParaAlertas({ teto, fatorR, erro: null, carregando: false }));
    expect(contexto.fatorR).toEqual({ fator: 0.1, meta: 0.28, faltaPorMes: 150 });
    expect(contexto.tetoMei).toEqual({ percentual: 0.86, faixa: 'atencao', tolerancia: 0.2 });
  });

  it.each([
    ['com erro', { erro: new Error('500'), carregando: false }],
    ['ainda carregando', { erro: null, carregando: true }],
  ])('%s, descarta o fiscal: sairia de dados incompletos', (_, estado) => {
    expect(fiscalParaAlertas({ teto, fatorR, ...estado })).toEqual({ teto: null, fatorR: null });
  });
});
