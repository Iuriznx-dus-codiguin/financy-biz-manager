import { describe, expect, it } from 'vitest';
import {
  competenciaDe,
  dreDosMeses,
  lancamentosDaLinha,
  montarDre,
  ORDEM_DRE,
  percentualDaReceita,
  pontoDeEquilibrio,
  variacao,
  type LancamentoDre,
} from './dre.ts';
import type { CategoriaPersonalizada } from './categorias.ts';

const lanc = (
  tipo: 'receita' | 'despesa', categoria: string, valor: number, data: string,
  extra: Partial<LancamentoDre> = {},
): LancamentoDre => ({ tipo, categoria, valor, data, status: 'paga', ...extra });

const receita = (c: string, v: number, d: string, extra?: Partial<LancamentoDre>) => lanc('receita', c, v, d, extra);
const despesa = (c: string, v: number, d: string, extra?: Partial<LancamentoDre>) => lanc('despesa', c, v, d, extra);

const personalizadas: CategoriaPersonalizada[] = [{ nome: 'Brindes', tipo: 'despesa', grupo_dre: 'marketing' }];

const DEZ = '2026-12-01';

const ls: LancamentoDre[] = [
  receita('vendas', 10000, '2026-12-05'),
  receita('servicos', 5000, '2027-01-10', { status: 'pendente', competencia: DEZ }),
  receita('juros-rendimentos', 100, '2026-12-15'),
  receita('emprestimos-recebidos', 2000, '2026-12-02'),
  receita('vendas', 700, '2026-11-28', { competencia: '2026-11-01' }),
  despesa('impostos', 900, '2027-01-20', { status: 'pendente', competencia: DEZ }),
  despesa('fornecedores', 3000, '2026-12-08'),
  despesa('comissoes', 500, '2026-12-09'),
  despesa('salarios', 2000, '2026-12-05'),
  despesa('pro-labore', 1500, '2026-12-05'),
  despesa('aluguel', 1000, '2026-12-10'),
  despesa('tecnologia', 300, '2026-12-11'),
  despesa('marketing', 400, '2026-12-12'),
  despesa('outros', 120, '2026-12-13', { categoria_personalizada: 'Brindes' }),
  despesa('tarifas-bancarias', 50, '2026-12-14'),
  despesa('distribuicao-lucros', 1000, '2026-12-20'),
  despesa('alimentacao', 80, '2026-12-21'),
  despesa('fornecedores', 250, '2026-11-30'),
];

describe('dre de dezembro', () => {
  const dre = montarDre(ls, DEZ, personalizadas);

  it('soma cada linha pela competência, pagos e pendentes', () => {
    expect(dre.competencia).toBe(DEZ);
    expect(dre.valores).toEqual({
      receita_bruta: 15000,
      impostos_vendas: 900,
      receita_liquida: 14100,
      custos_variaveis: 3500,
      margem_contribuicao: 10600,
      pessoal: 2000,
      pro_labore: 1500,
      ocupacao: 1000,
      administrativas: 300,
      marketing: 520,
      despesas_fixas: 5320,
      resultado_operacional: 5280,
      financeiro: 50,
      irpj_csll: 0,
      nao_classificado: -80,
      lucro_liquido: 5250,
    });
    expect(dre.abaixoDaLinha).toEqual({ entradas: 2000, saidas: 1000 });
    expect(dre.quantidade).toBe(16);
  });

  it('a ordem das linhas cobre todas, uma vez cada', () => {
    expect(ORDEM_DRE[0]).toBe('receita_bruta');
    expect(ORDEM_DRE[ORDEM_DRE.length - 1]).toBe('lucro_liquido');
    expect([...ORDEM_DRE].sort()).toEqual(Object.keys(dre.valores).sort());
  });

  it('percentuais sobre a receita bruta', () => {
    expect(percentualDaReceita(10600, 15000)).toBeCloseTo(0.7067, 4);
    expect(percentualDaReceita(5250, 15000)).toBe(0.35);
    expect(percentualDaReceita(100, 0)).toBeNull();
    expect(percentualDaReceita(100, -50)).toBeNull();
    expect(Object.is(percentualDaReceita(-0, 100), 0)).toBe(true);
  });

  it('ponto de equilíbrio', () => {
    expect(pontoDeEquilibrio(dre)).toBe(7528.3);
    expect(pontoDeEquilibrio(montarDre([despesa('aluguel', 1000, '2026-12-01')], DEZ))).toBeNull();
    const negativa = montarDre(
      [receita('vendas', 100, '2026-12-01'), despesa('fornecedores', 300, '2026-12-01')], DEZ,
    );
    expect(pontoDeEquilibrio(negativa)).toBeNull();
  });
});

describe('variação', () => {
  it('compara com o valor anterior em módulo', () => {
    expect(variacao(110, 100)).toBe(0.1);
    expect(variacao(90, -100)).toBe(1.9);
    expect(variacao(5, 0)).toBeNull();
    expect(variacao(0, 0)).toBeNull();
    expect(Object.is(variacao(100, 100), -0)).toBe(false);
  });
});

describe('competência', () => {
  it('usa a competência e, sem ela, o mês da data', () => {
    expect(competenciaDe({ data: '2027-01-10', competencia: DEZ })).toBe(DEZ);
    expect(competenciaDe({ data: '2026-11-30', competencia: null })).toBe('2026-11-01');
  });

  it('a venda de novembro e os 250 sem competência caem em novembro', () => {
    const nov = montarDre(ls, '2026-11-01', personalizadas);
    expect(nov.valores.receita_bruta).toBe(700);
    expect(nov.valores.custos_variaveis).toBe(250);
    expect(nov.quantidade).toBe(2);
  });
});

describe('dreDosMeses', () => {
  it('vai do mais antigo ao mais recente, com mês sem lançamentos zerado', () => {
    const meses = dreDosMeses(ls, DEZ, 3, personalizadas);
    expect(meses.map((m) => m.competencia)).toEqual(['2026-10-01', '2026-11-01', DEZ]);
    expect(meses[0].quantidade).toBe(0);
    for (const linha of ORDEM_DRE) expect(Object.is(meses[0].valores[linha], 0), linha).toBe(true);
    expect(Object.is(meses[0].abaixoDaLinha.entradas, 0)).toBe(true);
    expect(Object.is(meses[0].abaixoDaLinha.saidas, 0)).toBe(true);
    expect(meses[2].valores.lucro_liquido).toBe(5250);
  });
});

describe('lancamentosDaLinha', () => {
  it('devolve os lançamentos do grupo na competência', () => {
    const valores = (g: Parameters<typeof lancamentosDaLinha>[2]) =>
      lancamentosDaLinha(ls, DEZ, g, personalizadas).map((l) => l.valor);
    expect(valores('marketing')).toEqual([400, 120]);
    expect(valores('nao_classificado')).toEqual([80]);
    expect(valores('abaixo_da_linha')).toEqual([2000, 1000]);
  });
});

describe('categoria personalizada gravada em `categoria` (lançamento antigo)', () => {
  it('entra na linha do grupo dela, não em "Não classificado"', () => {
    const antigo = [despesa('Brindes', 60, '2026-12-03')];
    const dre = montarDre(antigo, DEZ, personalizadas);
    expect(dre.valores.marketing).toBe(60);
    expect(dre.valores.nao_classificado).toBeCloseTo(0);
    expect(lancamentosDaLinha(antigo, DEZ, 'marketing', personalizadas)).toEqual(antigo);
  });
});
