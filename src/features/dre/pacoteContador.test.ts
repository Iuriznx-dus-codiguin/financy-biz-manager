import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contato } from '@/features/cadastros/modelo';
import type { Lancamento } from '@/features/financeiro/modelo';
import type { CategoriaPersonalizada } from '@/shared/lib/categorias';
import { exportarTabelasPdf } from '@/shared/lib/exportarPdf';
import { downloadXlsx } from '@/shared/lib/spreadsheetIO';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';
import { exportarPacoteContador, montarPacoteContador, type DadosPacote } from './pacoteContador';

vi.mock('@/shared/lib/spreadsheetIO', () => ({ downloadXlsx: vi.fn() }));
vi.mock('@/shared/lib/exportarPdf', () => ({ exportarTabelasPdf: vi.fn() }));

// Mesma fixture de supabase/functions/_shared/dre.test.ts.
let id = 0;
const lanc = (
  tipo: 'receita' | 'despesa', categoria: string, valor: number, data: string, extra: Partial<Lancamento> = {},
): Lancamento => ({
  id: ++id, tipo, categoria, valor, data, status: 'paga', descricao: `${categoria} ${data}`, categoriaPersonalizada: null,
  dataPagamento: null, competencia: null, contaId: null, contraparte: null, formaPagamento: 'pix', origem: null,
  parcela: null, recorrente: false, tipoRecorrencia: null, statusRecorrencia: null, dashboardId: 'p', contatoId: null,
  vinculoId: null, equipeMembroId: null, proximaData: null, diaAncora: null, ...extra,
});
const receita = (c: string, v: number, d: string, extra?: Partial<Lancamento>) => lanc('receita', c, v, d, extra);
const despesa = (c: string, v: number, d: string, extra?: Partial<Lancamento>) => lanc('despesa', c, v, d, extra);

const personalizadas: CategoriaPersonalizada[] = [{ nome: 'Brindes', tipo: 'despesa', grupo_dre: 'marketing' }];
const DEZ = '2026-12-01';
const lancamentos: Lancamento[] = [
  receita('vendas', 10000, '2026-12-05', { contraparte: 'Maria Silva', dataPagamento: '2026-12-06' }),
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
  despesa('outros', 120, '2026-12-13', { categoriaPersonalizada: 'Brindes' }),
  despesa('tarifas-bancarias', 50, '2026-12-14'),
  despesa('distribuicao-lucros', 1000, '2026-12-20'),
  despesa('alimentacao', 80, '2026-12-21'),
  despesa('fornecedores', 250, '2026-11-30', { status: 'pendente' }),
];

const conta: ContaFinanceira = {
  id: 'c1', user_id: 'u', dashboard_id: 'p', nome: 'Conta principal', tipo: 'corrente', saldo_inicial: 1000,
  data_saldo_inicial: null, principal: true, arquivada: false, cor: null, icone: null, limite: null,
  dia_fechamento: null, dia_vencimento: null, conta_pagamento_id: null,
};

const contatos: Contato[] = [
  { id: '1', nome: 'Maria Silva', tipo: 'cliente', documento: '123', email: 'maria@ex.com', telefone: null },
  { id: '2', nome: 'Papelaria', tipo: 'ambos', documento: null, email: null, telefone: '1199' },
];

const dados: DadosPacote = {
  perfil: 'Ateliê', competencia: DEZ, lancamentos, contas: [conta], transferencias: [], contatos, personalizadas,
  regime: 'simples', hoje: '2026-12-24',
};

const aba = (nome: string) => montarPacoteContador(dados).find((a) => a.name === nome)!.aoa!;

describe('montarPacoteContador', () => {
  it('tem as 5 abas, nesta ordem', () => {
    expect(montarPacoteContador(dados).map((a) => a.name)).toEqual([
      'Lançamentos', 'DRE', 'Fluxo de caixa', 'A pagar e a receber', 'Contatos',
    ]);
  });

  it('lista só os lançamentos da competência, com os rótulos e o valor numérico', () => {
    const [cabecalho, ...linhas] = aba('Lançamentos');
    expect(cabecalho).toEqual([
      'Data', 'Competência', 'Tipo', 'Descrição', 'Categoria', 'Grupo DRE', 'Cliente/Fornecedor', 'Conta',
      'Situação', 'Data de pagamento', 'Valor',
    ]);
    expect(linhas).toHaveLength(16);
    expect(linhas.map((l) => l[3])).not.toContain('vendas 2026-11-28');
    expect(linhas.find((l) => l[3] === 'vendas 2026-12-05')).toEqual([
      '05/12/2026', '12/2026', 'Receita', 'vendas 2026-12-05', 'Vendas', 'Receita bruta', 'Maria Silva',
      'Conta principal', 'Recebida', '06/12/2026', 10000,
    ]);
    // Pendente de janeiro com competência de dezembro entra, sem data de pagamento.
    expect(linhas.find((l) => l[3] === 'impostos 2027-01-20')!.slice(8)).toEqual(['Pendente', '', 900]);
  });

  it('traz a DRE do mês e o fluxo diário de todas as contas', () => {
    const dre = aba('DRE');
    expect(dre[0]).toEqual(['Linha', 'Valor', '% da receita', 'Variação vs. mês anterior']);
    expect(dre.find((l) => l[0] === '(+) Receita bruta')![1]).toBe(15000);
    const fluxo = aba('Fluxo de caixa');
    expect(fluxo[0][0]).toBe('Período');
    expect(fluxo[1][0]).toBe('02/12/2026');
    expect(fluxo.at(-1)).toEqual(['Todas as contas · dezembro de 2026']);
  });

  it('lista os pendentes de qualquer data, marcando vencido e a vencer', () => {
    const [cabecalho, ...linhas] = aba('A pagar e a receber');
    expect(cabecalho).toEqual(['Vencimento', 'Tipo', 'Descrição', 'Cliente/Fornecedor', 'Valor', 'Situação']);
    expect(linhas).toEqual([
      ['30/11/2026', 'Despesa', 'fornecedores 2026-11-30', '', 250, 'Vencido'],
      ['10/01/2027', 'Receita', 'servicos 2027-01-10', '', 5000, 'A vencer'],
      ['20/01/2027', 'Despesa', 'impostos 2027-01-20', '', 900, 'A vencer'],
    ]);
  });

  it('o que vence hoje ainda está a vencer', () => {
    const abas = montarPacoteContador({ ...dados, hoje: '2026-11-30' });
    expect(abas[3].aoa![1][5]).toBe('A vencer');
  });

  it('lista os contatos', () => {
    expect(aba('Contatos')).toEqual([
      ['Nome', 'Tipo', 'Documento', 'E-mail', 'Telefone'],
      ['Maria Silva', 'Cliente', '123', 'maria@ex.com', ''],
      ['Papelaria', 'Cliente e fornecedor', '', '', '1199'],
    ]);
  });
});

describe('exportarPacoteContador', () => {
  beforeEach(() => vi.clearAllMocks());

  it('baixa a planilha do mês e o PDF da DRE', async () => {
    await exportarPacoteContador(dados);
    expect(downloadXlsx).toHaveBeenCalledWith('contador-2026-12.xlsx', montarPacoteContador(dados));
    expect(exportarTabelasPdf).toHaveBeenCalledWith(
      'dre-2026-12.pdf', 'DRE gerencial - Financy', 'Perfil: Ateliê\nMês: dezembro de 2026', expect.any(Array),
    );
  });
});
