import { describe, expect, it } from 'vitest';
import type { CategoriaPersonalizada } from './categorias.ts';
import type { LancamentoDre } from './dre.ts';
import {
  aliquotaEfetivaSimples,
  baseDaReforma,
  calendarioFiscal,
  dasMeiMensal,
  descricaoDaObrigacao,
  distribuicoesNoMes,
  fatorR,
  faturamentoBrutoNoAno,
  linhaDoTempoReforma,
  parametroDaReformaNoAno,
  parametroVigente,
  provisaoDas,
  rbt12,
  simularReforma,
  situacaoTetoMei,
  tetoMeiDoAno,
  validarParametro,
  valorDoParametro,
  type FaixaSimples,
  type ParametroFiscal,
  type ValoresFiscais,
} from './fiscal.ts';

const lanc = (
  tipo: 'receita' | 'despesa', categoria: string, valor: number, data: string,
  extra: Partial<LancamentoDre> = {},
): LancamentoDre => ({ tipo, categoria, valor, data, status: 'paga', ...extra });

const receita = (c: string, v: number, d: string, extra?: Partial<LancamentoDre>) => lanc('receita', c, v, d, extra);
const despesa = (c: string, v: number, d: string, extra?: Partial<LancamentoDre>) => lanc('despesa', c, v, d, extra);
const pendente: Partial<LancamentoDre> = { status: 'pendente' };

const personalizadas: CategoriaPersonalizada[] = [
  { nome: 'Consultoria', tipo: 'receita', grupo_dre: 'receita_bruta' },
];

const anexoI: FaixaSimples[] = [
  { ate: 180000, aliquota: 0.04, deducao: 0 },
  { ate: 360000, aliquota: 0.073, deducao: 5940 },
  { ate: 720000, aliquota: 0.095, deducao: 13860 },
  { ate: 1800000, aliquota: 0.107, deducao: 22500 },
  { ate: 3600000, aliquota: 0.143, deducao: 87300 },
  { ate: 4800000, aliquota: 0.19, deducao: 378000 },
];
const anexoIII: FaixaSimples[] = [
  { ate: 180000, aliquota: 0.06, deducao: 0 },
  { ate: 360000, aliquota: 0.112, deducao: 9360 },
  { ate: 720000, aliquota: 0.135, deducao: 17640 },
  { ate: 1800000, aliquota: 0.16, deducao: 35640 },
  { ate: 3600000, aliquota: 0.21, deducao: 125640 },
  { ate: 4800000, aliquota: 0.33, deducao: 648000 },
];

describe('DAS-MEI', () => {
  it.each([
    [81.05, 'comercio_industria', 82.05],
    [81.05, 'servicos', 86.05],
    [81.05, 'ambos', 87.05],
    [87.15, 'comercio_industria', 88.15],
    [87.15, 'servicos', 92.15],
    [87.15, 'ambos', 93.15],
  ] as const)('INSS %d, %s', (inss, atividade, esperado) => {
    expect(dasMeiMensal({ inss, icms: 1, iss: 5 }, atividade)).toBe(esperado);
  });
});

describe('teto do MEI', () => {
  const teto = { anual: 81000, tolerancia: 0.2 };

  it('é proporcional aos meses no ano de abertura', () => {
    expect(tetoMeiDoAno(teto, 2026, '2026-04-10')).toBe(60750);
    expect(tetoMeiDoAno(teto, 2026, null)).toBe(81000);
    expect(tetoMeiDoAno(teto, 2026, '2025-03-01')).toBe(81000);
  });

  it.each([
    [64799.99, 'ok'],
    [64800, 'atencao'],
    [80999.99, 'atencao'],
    [81000, 'excedido'],
    [97200, 'excedido'],
    [97200.01, 'retroativo'],
  ] as const)('faturamento %d fica na faixa %s', (faturamento, faixa) => {
    expect(situacaoTetoMei(faturamento, 81000, 0.2).faixa).toBe(faixa);
  });

  it('devolve o percentual e não divide por zero', () => {
    expect(situacaoTetoMei(40500, 81000, 0.2).percentual).toBe(0.5);
    expect(situacaoTetoMei(1000, 0, 0.2)).toEqual({ percentual: 0, faixa: 'ok' });
  });

  it('soma só a receita bruta paga, pela data, no ano', () => {
    const ls = [
      receita('vendas', 1000, '2026-03-01'),
      receita('servicos', 500, '2026-04-01', pendente),
      receita('juros-rendimentos', 100, '2026-04-02'),
      receita('emprestimos-recebidos', 5000, '2026-04-03'),
      receita('vendas', 300, '2025-12-31'),
    ];
    expect(faturamentoBrutoNoAno(ls, 2026)).toBe(1000);
  });

  it('usa a data, não a competência, e reconhece categoria personalizada', () => {
    const ls = [
      receita('vendas', 200, '2026-11-28', { competencia: '2026-12-01' }),
      receita('consultoria', 50, '2027-01-05', { categoria_personalizada: 'Consultoria', competencia: '2026-12-01' }),
      receita('outra', 70, '2026-05-05', { categoria_personalizada: 'Consultoria' }),
    ];
    expect(faturamentoBrutoNoAno(ls, 2026, personalizadas)).toBe(270);
  });
});

describe('rbt12', () => {
  it('soma a receita bruta das 12 competências anteriores, pagas e pendentes', () => {
    const ls = [
      receita('vendas', 100000, '2026-06-10'),
      receita('vendas', 50000, '2027-01-10', { status: 'pendente', competencia: '2026-11-01' }),
      receita('servicos', 10000, '2025-12-01'),
      receita('vendas', 30000, '2026-11-28', { competencia: '2026-12-01' }),
      receita('vendas', 20000, '2025-11-30'),
      receita('juros-rendimentos', 999, '2026-06-10'),
      despesa('fornecedores', 999, '2026-06-10'),
    ];
    expect(rbt12(ls, '2026-12-01')).toBe(160000);
  });
});

describe('Simples Nacional', () => {
  it('calcula a alíquota efetiva pela faixa do RBT12', () => {
    expect(aliquotaEfetivaSimples(anexoIII, 300000))
      .toEqual({ faixa: 2, nominal: 0.112, deducao: 9360, efetiva: 0.0808 });
    expect(aliquotaEfetivaSimples(anexoI, 180000)).toMatchObject({ faixa: 1, efetiva: 0.04 });
    const virada = aliquotaEfetivaSimples(anexoI, 180000.01);
    expect(virada?.faixa).toBe(2);
    expect(virada?.efetiva).toBeCloseTo(0.04, 6);
  });

  it('sem receita usa a nominal da 1ª faixa; acima do limite não há alíquota', () => {
    expect(aliquotaEfetivaSimples(anexoIII, 0)).toEqual({ faixa: 1, nominal: 0.06, deducao: 0, efetiva: 0.06 });
    expect(aliquotaEfetivaSimples(anexoIII, 4800000)?.faixa).toBe(6);
    expect(aliquotaEfetivaSimples(anexoIII, 4800000.01)).toBeNull();
    expect(aliquotaEfetivaSimples([], 0)).toBeNull();
  });

  it('provisiona o DAS do mês', () => {
    expect(provisaoDas(20000, 0.0808)).toBe(1616);
    expect(Object.is(provisaoDas(0, 0.0808), 0)).toBe(true);
  });
});

describe('Fator R', () => {
  const folha = [
    despesa('salarios', 30000, '2026-03-05'),
    despesa('encargos-beneficios', 6000, '2026-04-05', pendente),
    despesa('pro-labore', 12000, '2026-05-05'),
    despesa('salarios', 7000, '2026-12-05'),
    despesa('salarios', 7000, '2025-11-05'),
    despesa('aluguel', 7000, '2026-05-05'),
  ];

  it('compara a folha dos 12 meses anteriores com o RBT12', () => {
    const r = fatorR([...folha, receita('servicos', 240000, '2026-06-10')], '2026-12-01', 0.28);
    expect(r).toEqual({
      folha12: 48000, rbt12: 240000, fator: 0.2, meta: 0.28, atingido: false,
      faltaNoPeriodo: 19200, faltaPorMes: 1600,
    });
  });

  it('sem receita não há fator nem falta', () => {
    expect(fatorR(folha, '2026-12-01', 0.28))
      .toMatchObject({ rbt12: 0, fator: null, atingido: false, faltaNoPeriodo: 0, faltaPorMes: 0 });
  });

  it('atinge a meta no limite exato', () => {
    const ls = [receita('servicos', 100000, '2026-06-10'), despesa('pro-labore', 28000, '2026-06-10')];
    expect(fatorR(ls, '2026-12-01', 0.28)).toMatchObject({ atingido: true, faltaNoPeriodo: 0 });
  });
});

describe('reforma tributária', () => {
  it('simula débito, crédito e saldo devido', () => {
    expect(simularReforma({ cbs: 0.104, ibs: 0.001 }, { vendas: 100000, compras: 40000 }))
      .toEqual({ aliquota: 0.105, debito: 10500, credito: 4200, devido: 6300 });
    expect(simularReforma({ cbs: 0.1, ibs: 0 }, { vendas: 0, compras: 100 }).devido).toBe(-10);
    expect(Object.is(simularReforma({ cbs: 0.1, ibs: 0 }, { vendas: 0, compras: 0 }).devido, 0)).toBe(true);
  });

  it('forma a base com vendas pela competência e compras pagas dos 4 grupos', () => {
    const ls = [
      receita('vendas', 1000, '2026-11-28', { competencia: '2026-12-01' }),
      receita('servicos', 500, '2026-01-10', pendente),
      receita('vendas', 9999, '2025-12-10'),
      receita('juros-rendimentos', 9999, '2026-12-10'),
      despesa('fornecedores', 100, '2026-12-01'),
      despesa('aluguel', 200, '2026-06-01'),
      despesa('tecnologia', 300, '2026-06-01'),
      despesa('marketing', 400, '2026-01-01'),
      despesa('fornecedores', 9999, '2026-12-01', pendente),
      despesa('salarios', 9999, '2026-12-01'),
      despesa('impostos', 9999, '2026-12-01'),
      despesa('tarifas-bancarias', 9999, '2026-12-01'),
      despesa('fornecedores', 9999, '2025-12-31'),
      despesa('fornecedores', 9999, '2027-01-01'),
    ];
    expect(baseDaReforma(ls, '2026-12-01')).toEqual({ vendas: 1500, compras: 1000 });
  });

  it('monta a linha do tempo em ordem de ano, ignorando linhas inválidas', () => {
    const linha = (ano: number, valor: unknown): ParametroFiscal => ({
      chave: 'reforma_aliquotas', vigencia_inicio: `${ano}-01-01`, vigencia_fim: `${ano}-12-31`, valor,
      fonte: `fonte ${ano}`, provisorio: ano > 2027,
    });
    const lista = [
      linha(2027, { cbs: 0.104, ibs: 0.001, marco: 'CBS plena' }),
      linha(2028, { cbs: 2, ibs: 0.001, marco: 'errada' }),
      linha(2026, { cbs: 0.009, ibs: 0.001, marco: 'Teste' }),
    ];
    expect(linhaDoTempoReforma(lista)).toEqual([
      { ano: 2026, cbs: 0.009, ibs: 0.001, marco: 'Teste', provisorio: false, fonte: 'fonte 2026' },
      { ano: 2027, cbs: 0.104, ibs: 0.001, marco: 'CBS plena', provisorio: false, fonte: 'fonte 2027' },
    ]);
  });

  it('com a linha mais recente do ano inválida, não cai numa mais antiga', () => {
    const linha = (inicio: string, valor: unknown): ParametroFiscal => ({
      chave: 'reforma_aliquotas', vigencia_inicio: inicio, vigencia_fim: null, valor, fonte: 'f', provisorio: false,
    });
    const antiga = linha('2027-01-01', { cbs: 0.104, ibs: 0.001, marco: 'antiga' });
    const errada = linha('2027-07-01', { cbs: 2, ibs: 0.001, marco: 'errada' });
    expect(parametroDaReformaNoAno([antiga, errada], 2027)).toBe(errada);
    expect(parametroDaReformaNoAno([antiga, errada], 2028)).toBeNull();
    expect(linhaDoTempoReforma([errada, antiga])).toEqual([]);
  });
});

const calendario: ValoresFiscais['calendario_fiscal'] = {
  mei: [
    { chave: 'das_mei', nome: 'DAS-MEI', periodicidade: 'mensal', dia: 20, pagamento: true },
    { chave: 'dasn_simei', nome: 'DASN-SIMEI', periodicidade: 'anual', dia: 31, mes: 5, pagamento: false },
  ],
  simples: [
    { chave: 'das', nome: 'DAS', periodicidade: 'mensal', dia: 20, pagamento: true },
    { chave: 'defis', nome: 'DEFIS', periodicidade: 'anual', dia: 31, mes: 3, pagamento: false },
  ],
};

describe('calendário fiscal', () => {
  it('lista 12 meses do MEI em ordem de vencimento', () => {
    const itens = calendarioFiscal(calendario, 'mei', '2026-12-24');
    expect(itens).toHaveLength(13);
    expect(itens[0]).toEqual({
      chave: 'das_mei', nome: 'DAS-MEI', vencimento: '2027-01-20', competencia: '2026-12-01',
      anoBase: null, pagamento: true,
    });
    expect(itens.find((i) => i.chave === 'dasn_simei')).toEqual({
      chave: 'dasn_simei', nome: 'DASN-SIMEI', vencimento: '2027-05-31', competencia: null,
      anoBase: 2026, pagamento: false,
    });
    expect(itens.map((i) => i.vencimento)).toEqual(itens.map((i) => i.vencimento).sort());
  });

  it('inclui o vencimento que ainda não passou no mês corrente', () => {
    const [primeiro] = calendarioFiscal(calendario, 'mei', '2026-12-10');
    expect(primeiro).toMatchObject({ vencimento: '2026-12-20', competencia: '2026-11-01' });
  });

  it('limita o dia ao fim do mês e respeita a janela pedida', () => {
    const cal: ValoresFiscais['calendario_fiscal'] = {
      mei: [{ chave: 'x', nome: 'X', periodicidade: 'mensal', dia: 31, pagamento: true }],
    };
    expect(calendarioFiscal(cal, 'mei', '2027-02-01', 2).map((i) => i.vencimento))
      .toEqual(['2027-02-28', '2027-03-31']);
  });

  it('a declaração anual aparece uma vez, mesmo vencendo hoje', () => {
    const anuais = calendarioFiscal(calendario, 'mei', '2027-05-31').filter((i) => i.chave === 'dasn_simei');
    expect(anuais.map((i) => i.vencimento)).toEqual(['2027-05-31']);
  });

  it('descreve a obrigação', () => {
    const itens = calendarioFiscal(calendario, 'mei', '2026-12-24');
    expect(descricaoDaObrigacao(itens[0])).toBe('DAS-MEI — competência 12/2026');
    expect(descricaoDaObrigacao(itens.find((i) => i.chave === 'dasn_simei')!)).toBe('DASN-SIMEI — ano 2026');
  });

  it('Simples tem a DEFIS; regime sem obrigações fica vazio', () => {
    expect(calendarioFiscal(calendario, 'simples', '2026-12-24').find((i) => i.chave === 'defis')?.vencimento)
      .toBe('2027-03-31');
    expect(calendarioFiscal(calendario, 'presumido', '2026-12-24')).toEqual([]);
  });
});

describe('distribuição de lucros', () => {
  const regra = { limite_mensal: 50000, aliquota: 0.1 };
  const lucro = (v: number, d: string, contraparte: string | null, extra?: Partial<LancamentoDre>) =>
    despesa('distribuicao-lucros', v, d, { contraparte, ...extra });

  it('soma por pessoa no mês e estima a retenção acima do limite', () => {
    const ls = [
      lucro(30000, '2026-12-05', 'João Silva'),
      lucro(25000, '2026-12-20', 'joão silva ', pendente),
      lucro(10000, '2026-12-10', 'Maria'),
      lucro(60000, '2026-11-30', 'Maria'),
      despesa('pro-labore', 90000, '2026-12-05', { contraparte: 'Maria' }),
    ];
    expect(distribuicoesNoMes(ls, '2026-12-01', regra)).toEqual([
      { pessoa: 'João Silva', total: 55000, acimaDoLimite: true, retencaoEstimada: 5500 },
      { pessoa: 'Maria', total: 10000, acimaDoLimite: false, retencaoEstimada: 0 },
    ]);
  });

  it('exatamente no limite não passa, e sem nome é agrupado', () => {
    const ls = [lucro(30000, '2026-12-05', null), lucro(20000, '2026-12-06', '  ')];
    expect(distribuicoesNoMes(ls, '2026-12-01', regra))
      .toEqual([{ pessoa: 'Sem nome', total: 50000, acimaDoLimite: false, retencaoEstimada: 0 }]);
  });
});

describe('parâmetros fiscais', () => {
  const linha = (extra: Partial<ParametroFiscal>): ParametroFiscal => ({
    chave: 'das_mei', vigencia_inicio: '2026-01-01', vigencia_fim: null, valor: { inss: 81.05, icms: 1, iss: 5 },
    fonte: 'fonte', provisorio: false, ...extra,
  });
  const das2026 = linha({ vigencia_fim: '2026-12-31' });
  const das2027 = linha({
    vigencia_inicio: '2027-01-01', valor: { inss: 87.15, icms: 1, iss: 5 }, provisorio: true,
  });

  it('escolhe a vigência certa na virada do ano', () => {
    expect(parametroVigente([das2027, das2026], 'das_mei', '2026-12-31')).toBe(das2026);
    expect(parametroVigente([das2027, das2026], 'das_mei', '2027-01-01')).toBe(das2027);
    expect(parametroVigente([das2026], 'das_mei', '2027-01-01')).toBeNull();
    expect(parametroVigente([das2026], 'mei_teto', '2026-06-01')).toBeNull();
  });

  it('devolve o valor com a fonte usada', () => {
    expect(valorDoParametro([das2026, das2027], 'das_mei', '2027-02-01')).toEqual({
      valor: { inss: 87.15, icms: 1, iss: 5 },
      usado: { fonte: 'fonte', vigencia_inicio: '2027-01-01', provisorio: true },
    });
    expect(valorDoParametro([das2026], 'mei_teto', '2026-06-01')).toBeNull();
  });

  it('recusa valor malformado sem derrubar o resto', () => {
    const errado = { anual: -1, tolerancia: 0.2 };
    expect(validarParametro('mei_teto', errado)).toMatch(/^Valor inválido para mei_teto: .+\.$/);
    expect(valorDoParametro([linha({ chave: 'mei_teto', valor: errado })], 'mei_teto', '2026-06-01')).toBeNull();
    expect(validarParametro('outra_chave', { qualquer: 1 })).toBeNull();
    expect(validarParametro('toString', null)).toBeNull();
  });

  const anexos = { I: anexoI, II: anexoI, III: anexoIII, IV: anexoIII, V: anexoIII };
  const validos: [string, unknown][] = [
    ['mei_teto', { anual: 81000, tolerancia: 0.2 }],
    ['das_mei', { inss: 81.05, icms: 1, iss: 5 }],
    ['simples_anexos', anexos],
    ['fator_r', { meta: 0.28 }],
    ['reforma_aliquotas', { cbs: 0.009, ibs: 0.001, marco: 'Teste' }],
    ['dividendos_retencao', { limite_mensal: 50000, aliquota: 0.1 }],
    ['calendario_fiscal', calendario],
  ];
  it.each(validos)('aceita %s bem formado', (chave, valor) => {
    expect(validarParametro(chave, valor)).toBeNull();
  });

  const item = { chave: 'x', nome: 'X', periodicidade: 'mensal', dia: 20, pagamento: true };
  const invalidos: [string, unknown][] = [
    ['mei_teto', null],
    ['mei_teto', { anual: 81000, tolerancia: 2 }],
    ['das_mei', { inss: 81.05, icms: -1, iss: 5 }],
    ['das_mei', { inss: '81.05', icms: 1, iss: 5 }],
    ['simples_anexos', { ...anexos, V: undefined }],
    ['simples_anexos', { ...anexos, I: [] }],
    ['simples_anexos', { ...anexos, I: [{ ate: 180000, aliquota: 1.5, deducao: 0 }] }],
    ['simples_anexos', { ...anexos, I: [anexoI[1], anexoI[0]] }],
    ['fator_r', { meta: 1 }],
    ['reforma_aliquotas', { cbs: 0.009, ibs: 1, marco: 'x' }],
    ['reforma_aliquotas', { cbs: 0.009, ibs: 0.001 }],
    ['dividendos_retencao', { limite_mensal: 0, aliquota: 0.1 }],
    ['dividendos_retencao', { limite_mensal: 50000, aliquota: 0 }],
    ['calendario_fiscal', []],
    ['calendario_fiscal', { outro: [] }],
    ['calendario_fiscal', { mei: [{ ...item, dia: 32 }] }],
    ['calendario_fiscal', { mei: [{ ...item, periodicidade: 'anual' }] }],
    ['calendario_fiscal', { mei: [{ ...item, pagamento: 'sim' }] }],
    ['calendario_fiscal', { mei: [null] }],
  ];
  it.each(invalidos)('recusa %s: %j', (chave, valor) => {
    expect(validarParametro(chave, valor)).toContain(`Valor inválido para ${chave}: `);
  });
});
