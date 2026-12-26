import { describe, expect, it } from 'vitest';
import {
  type ContaParaIA, type DadosParaIA, type LancamentoParaIA, resumoParaIA, textoDoResumoParaIA,
} from './resumoIA.ts';

const principal: ContaParaIA = {
  id: 'p', nome: 'Conta principal', tipo: 'corrente', principal: true, saldo_inicial: 1000, data_saldo_inicial: '2026-12-01',
};
const nubank: ContaParaIA = {
  id: 'n', nome: 'Nubank', tipo: 'cartao_credito', saldo_inicial: 0, limite: 5000, dia_fechamento: 28, dia_vencimento: 5,
};
const HOJE = '2026-12-20';

const lanc = (p: Partial<LancamentoParaIA> & Pick<LancamentoParaIA, 'tipo' | 'valor' | 'data'>): LancamentoParaIA => ({
  status: 'paga', conta_id: 'p', categoria: 'outros', categoria_personalizada: null, competencia: null, ...p,
});
const dados = (p: Partial<DadosParaIA> = {}): DadosParaIA => ({
  modo: 'personal', hoje: HOJE, mes: '2026-12-01', contas: [principal, nubank], transferencias: [], lancamentos: [],
  personalizadas: [], orcamentos: [], objetivos: [], parcial: false, ...p,
});

const doMes = [
  lanc({ tipo: 'receita', valor: 3000, data: '2026-12-05', categoria: 'salario' }),
  lanc({ tipo: 'despesa', valor: 1200, data: '2026-12-10', categoria: 'moradia' }),
  lanc({ tipo: 'despesa', valor: 500, data: '2026-12-22', categoria: 'lazer', status: 'pendente' }),
];
const comCartao = [...doMes, lanc({ tipo: 'despesa', valor: 300, data: '2026-12-15', categoria: 'compras', conta_id: 'n' })];

const venda = lanc({
  tipo: 'receita', valor: 2000, data: '2026-11-28', competencia: '2026-12-01', categoria: 'vendas', status: 'pendente',
});
const aluguel = lanc({ tipo: 'despesa', valor: 800, data: '2026-12-10', categoria: 'aluguel' });

const comOrcamento = dados({
  orcamentos: [
    { categoria: 'alimentacao', categoria_personalizada: '', valor_mensal: 500 },
    { categoria: 'transporte', categoria_personalizada: '', valor_mensal: 200 },
  ],
  lancamentos: [
    lanc({ tipo: 'despesa', valor: 600, data: '2026-12-03', categoria: 'alimentacao' }),
    lanc({ tipo: 'despesa', valor: 170, data: '2026-12-04', categoria: 'transporte' }),
  ],
});
const comPersonalizada = dados({
  personalizadas: [{ nome: 'Ração', tipo: 'despesa' }],
  lancamentos: [lanc({ tipo: 'despesa', valor: 90, data: '2026-12-08', categoria_personalizada: 'Ração' })],
});

describe('resumoParaIA', () => {
  it('sobrou no mês só conta pagos pela data', () => {
    const r = resumoParaIA(dados({ lancamentos: doMes }));
    expect(r.resultadoPago).toEqual({ receitas: 3000, despesas: 1200, resultado: 1800 });
    expect(r.pagar.proximos30).toBe(500);
  });

  it('compra no cartão não sai do saldo disponível, entra na fatura', () => {
    const r = resumoParaIA(dados({ lancamentos: comCartao }));
    expect(r.saldoDisponivel).toBe(2800);
    expect(r.faturasAbertas).toBe(300);
    expect(r.contas).toEqual([{ nome: 'Conta principal', saldo: 2800 }]);
    expect(r.cartoes).toEqual([
      { nome: 'Nubank', faturaAtual: 300, faturaFechada: 0, vencimentoAtual: '2027-01-05' },
    ]);
  });

  it('parcela do cartão cai na fatura da competência, não na da data', () => {
    // 2ª de 2 parcelas: a data é de dezembro (fatura atual), mas a competência gravada pela RPC é janeiro.
    const parcela = lanc({
      tipo: 'despesa', valor: 100, data: '2026-12-15', conta_id: 'n', parcela_total: 2, competencia: '2027-01-01',
    });
    const r = resumoParaIA(dados({ lancamentos: [parcela] }));
    expect(r.cartoes).toEqual([{ nome: 'Nubank', faturaAtual: 0, faturaFechada: 0, vencimentoAtual: '2027-01-05' }]);
    expect(r.faturasAbertas).toBe(0);
    expect(r.saldoDisponivel).toBe(1000);
    // Sem parcela_total vale a data: a mesma compra entra na fatura atual.
    expect(resumoParaIA(dados({ lancamentos: [{ ...parcela, parcela_total: null }] })).cartoes[0].faturaAtual).toBe(100);
  });

  it('conta arquivada e cartão sem fechamento ficam fora das listas', () => {
    const r = resumoParaIA(dados({
      contas: [
        principal,
        { ...principal, id: 'a', nome: 'Antiga', principal: false, arquivada: true },
        { ...nubank, id: 's', nome: 'Sem dias', dia_fechamento: null },
        { ...nubank, id: 'x', nome: 'Cancelado', arquivada: true },
      ],
    }));
    expect(r.contas.map((c) => c.nome)).toEqual(['Conta principal']);
    expect(r.cartoes).toEqual([]);
  });

  it('empresarial usa o lucro da DRE com pendentes e competência', () => {
    const r = resumoParaIA(dados({ modo: 'business', lancamentos: [venda, aluguel] }));
    expect(r.dre).toEqual({ receitaBruta: 2000, lucroLiquido: 1200, margem: 0.6, naoClassificado: 0 });
    expect(r.orcamento).toBeNull();
    expect(r.objetivos).toEqual([]);
    expect(resumoParaIA(dados({ lancamentos: [venda, aluguel] })).dre).toBeNull();
  });

  it('receita zero deixa a margem nula', () => {
    const r = resumoParaIA(dados({ modo: 'business', lancamentos: [aluguel] }));
    expect(r.dre?.margem).toBeNull();
  });

  it('orçamento separa estourado e atenção pelo nome', () => {
    const r = resumoParaIA(comOrcamento);
    expect(r.orcamento).toEqual({ orcado: 700, gasto: 770, estourados: ['Alimentação'], emAtencao: ['Transporte'] });
    expect(resumoParaIA(dados()).orcamento).toBeNull();
    expect(resumoParaIA({ ...comOrcamento, modo: 'business' }).orcamento).toBeNull();
  });

  it('gastos por categoria usam o nome da personalizada', () => {
    const r = resumoParaIA(comPersonalizada);
    expect(r.gastosPorCategoria).toEqual([{ nome: 'Ração', valor: 90, percentual: 100 }]);
  });

  it('gastos por categoria trazem no máximo 8, da maior para a menor', () => {
    const slugs = ['alimentacao', 'moradia', 'transporte', 'educacao', 'saude', 'lazer', 'compras', 'viagens', 'dividas'];
    const r = resumoParaIA(dados({
      lancamentos: slugs.map((categoria, i) => lanc({ tipo: 'despesa', valor: i + 1, data: '2026-12-02', categoria })),
    }));
    expect(r.gastosPorCategoria).toHaveLength(8);
    expect(r.gastosPorCategoria[0].nome).toBe('Dívidas');
    expect(r.gastosPorCategoria.map((g) => g.nome)).not.toContain('Alimentação');
  });

  it('objetivos trazem progresso, situação e sugestão mensal', () => {
    const objetivos = [{ titulo: 'Viagem', valor_meta: 1000, valor_atual: 250, prazo: '2027-03-31' }];
    expect(resumoParaIA(dados({ objetivos })).objetivos).toEqual([
      { titulo: 'Viagem', progresso: 25, situacao: 'em_andamento', sugestaoMensal: 250 },
    ]);
  });
});

describe('textoDoResumoParaIA', () => {
  const texto = (d: DadosParaIA) => textoDoResumoParaIA(resumoParaIA(d)).replace(/\u00a0/g, ' ');

  it('usa os rótulos do modo pessoal', () => {
    const t = texto(dados({ lancamentos: comCartao }));
    expect(t).toContain('Saldo em contas (hoje): R$ 2.800,00');
    expect(t).toContain('Faturas abertas (hoje): R$ 300,00');
    expect(t).toContain('Sobrou no mês: R$ 1.500,00');
    expect(t).toContain('Gastos por categoria');
    expect(t).not.toContain('DRE');
  });

  it('usa os rótulos do modo empresarial, com a margem em 1 casa', () => {
    const t = texto(dados({ modo: 'business', lancamentos: [venda, aluguel] }));
    expect(t).toContain('Saldo em caixa (hoje): ');
    expect(t).toContain('Receita bruta (DRE): R$ 2.000,00');
    expect(t).toContain('Lucro do mês (DRE): R$ 1.200,00 (60,0% da receita)');
    expect(t).toContain('A receber em 30 dias (a partir de hoje): ');
    expect(t).toContain('A pagar em 30 dias (a partir de hoje): ');
    expect(t).not.toContain('Sobrou no mês');
  });

  it('texto do resumo não tem NaN nem Infinity', () => {
    const cenarios = [
      dados(), dados({ lancamentos: doMes }), dados({ lancamentos: comCartao }),
      dados({ modo: 'business', lancamentos: [venda, aluguel] }),
      dados({ modo: 'business', lancamentos: [aluguel] }), comOrcamento, comPersonalizada,
    ];
    for (const c of cenarios) expect(texto(c)).not.toMatch(/NaN|Infinity|undefined|null/);
    expect(texto(dados({ modo: 'business', lancamentos: [aluguel] }))).toContain('(— da receita)');
  });

  it('mês passado: saldos, faturas e prazos saem marcados como de hoje', () => {
    const t = texto(dados({ mes: '2026-11-01', lancamentos: comCartao }));
    expect(t).toContain('Mês de referência: 11/2026. Hoje: 20/12/2026.');
    expect(t).toContain('Conta Conta principal (hoje): ');
    expect(t).toContain('Cartão Nubank (hoje): fatura atual ');
    expect(t).toContain('Saldo em contas (hoje): ');
    expect(t).toContain('Faturas abertas (hoje): ');
    expect(t).toContain('A receber em 30 dias (a partir de hoje): ');
    expect(t).toContain('A pagar em 30 dias (a partir de hoje): ');
  });

  it('texto avisa dados parciais', () => {
    expect(texto(dados({ parcial: true }))).toContain('Alguns dados novos ainda não estão disponíveis');
    expect(texto(dados())).not.toContain('Alguns dados novos');
  });
});
