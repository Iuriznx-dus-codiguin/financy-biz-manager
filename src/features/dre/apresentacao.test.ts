import { describe, expect, it } from 'vitest';
import { montarDre, type LancamentoDre } from '@/shared/lib/dre';
import type { CategoriaPersonalizada } from '@/shared/lib/categorias';
import {
  formatarPercentual, formatarVariacao, grupoAoTrocarTipo, linhasDaTabela, montarAbasDre, montarSecoesDre,
} from './apresentacao';

// Mesma fixture de supabase/functions/_shared/dre.test.ts.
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
const dez = montarDre(ls, DEZ, personalizadas);
const nov = montarDre(ls, '2026-11-01', personalizadas);
const vazio = montarDre([], DEZ);

const rotulos = (linhas: { rotulo: string }[]) => linhas.map((l) => l.rotulo);
const achar = (linhas: ReturnType<typeof linhasDaTabela>, rotulo: string) => linhas.find((l) => l.rotulo === rotulo)!;

describe('linhasDaTabela', () => {
  it('no Simples sem IRPJ/CSLL, com os rótulos na ordem', () => {
    expect(rotulos(linhasDaTabela([dez], 'simples'))).toEqual([
      '(+) Receita bruta', '(−) Impostos sobre vendas', '(=) Receita líquida', '(−) Custos variáveis',
      '(=) Margem de contribuição', '(−) Pessoal', '(−) Pró-labore', '(−) Ocupação', '(−) Administrativas',
      '(−) Marketing', '(=) Resultado operacional', '(±) Resultado financeiro', '(±) Não classificado',
      '(=) Lucro líquido',
    ]);
  });

  it('traz valor, análise vertical, grupo e destaque', () => {
    const linhas = linhasDaTabela([dez], 'simples');
    expect(achar(linhas, '(±) Não classificado').valores).toEqual([-80]);
    expect(achar(linhas, '(=) Lucro líquido')).toMatchObject({ percentual: 0.35, destaque: true, grupo: null, variacao: null });
    expect(achar(linhas, '(−) Marketing')).toMatchObject({ grupo: 'marketing', destaque: false });
  });

  it('mostra IRPJ/CSLL zerado no Presumido e no Real', () => {
    for (const regime of ['presumido', 'real'] as const) {
      expect(achar(linhasDaTabela([dez], regime), '(−) IRPJ/CSLL').valores).toEqual([0]);
    }
    const comImposto = montarDre([despesa('irpj-csll', 10, '2026-12-01')], DEZ);
    expect(rotulos(linhasDaTabela([comImposto], null))).toContain('(−) IRPJ/CSLL');
  });

  it('compara com o mês anterior e mostra só as colunas pedidas', () => {
    const linhas = linhasDaTabela([nov, dez], 'simples', 1);
    const bruta = achar(linhas, '(+) Receita bruta');
    expect(bruta.valores).toEqual([15000]);
    expect(bruta.variacao).toBeCloseTo((15000 - 700) / 700, 6);
    expect(achar(linhasDaTabela([nov, dez], 'simples'), '(+) Receita bruta').valores).toEqual([700, 15000]);
  });

  it('linha condicional depende só das colunas mostradas', () => {
    expect(rotulos(linhasDaTabela([dez, nov], null, 1))).not.toContain('(±) Não classificado');
    expect(rotulos(linhasDaTabela([dez, nov], null))).toContain('(±) Não classificado');
  });

  it('mês sem receita não inventa percentual', () => {
    expect(linhasDaTabela([vazio], null).every((l) => l.percentual === null && l.variacao === null)).toBe(true);
  });
});

describe('percentual e variação', () => {
  it('1 casa, sem -0,0% e com — sem base', () => {
    expect(formatarPercentual(0.2134)).toBe('21,3%');
    expect(formatarPercentual(null)).toBe('—');
    expect(formatarPercentual(-0.0001)).toBe('0,0%');
    expect(formatarPercentual(-0.213)).toBe('-21,3%');
    expect(formatarPercentual(Number.POSITIVE_INFINITY)).toBe('—');
  });

  it('variação leva o sinal de mais', () => {
    expect(formatarVariacao(0.1)).toBe('+10,0%');
    expect(formatarVariacao(-0.1)).toBe('-10,0%');
    expect(formatarVariacao(0.0001)).toBe('0,0%');
    expect(formatarVariacao(null)).toBe('—');
  });
});

describe('exportações', () => {
  it('a planilha tem uma linha por rótulo e o bloco abaixo da linha', () => {
    const [aba] = montarAbasDre('Ateliê', [dez], 'simples');
    expect(aba.name).toBe('DRE');
    expect(aba.aoa![0]).toEqual(['Linha', 'Valor', '% da receita', 'Variação vs. mês anterior']);
    const linhas = linhasDaTabela([dez], 'simples');
    expect(aba.aoa!.slice(1, linhas.length + 1).map((l) => l[0])).toEqual(rotulos(linhas));
    expect(aba.aoa![linhas.length]).toEqual(['(=) Lucro líquido', 5250, '35,0%', '—']);
    expect(aba.aoa!.slice(linhas.length + 1)).toEqual([
      [],
      ['Abaixo da linha (não entra no lucro)'],
      ['Entradas (empréstimos, aportes)', 2000],
      ['Saídas (distribuição de lucros, investimentos, empréstimos pagos)', 1000],
      [],
      ['Perfil: Ateliê · dezembro de 2026'],
    ]);
  });

  it('o PDF divide os meses em blocos e não usa o sinal de menos fora da fonte', () => {
    const meses = Array.from({ length: 12 }, (_, i) => montarDre(ls, `2026-${String(i + 1).padStart(2, '0')}-01`, personalizadas));
    const secoes = montarSecoesDre(meses, 'simples');
    expect(secoes.every((s) => s.cabecalho.length <= 6)).toBe(true);
    expect(secoes.flatMap((s) => s.cabecalho).filter((c) => /\/26$/.test(c))).toHaveLength(24);
    expect(JSON.stringify(secoes)).not.toContain('−');
  });
});

describe('grupo ao trocar o tipo da categoria', () => {
  it('mantém o grupo permitido e volta ao padrão nos demais', () => {
    expect(grupoAoTrocarTipo('financeiro', 'receita')).toBe('financeiro');
    expect(grupoAoTrocarTipo('marketing', 'receita')).toBe('receita_bruta');
    expect(grupoAoTrocarTipo('receita_bruta', 'despesa')).toBe('administrativas');
    expect(grupoAoTrocarTipo('receita_bruta', 'ambos')).toBe('administrativas');
    expect(grupoAoTrocarTipo('marketing', 'ambos')).toBe('marketing');
  });
});
