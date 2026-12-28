import { describe, expect, it } from 'vitest';
import {
  categoriaParaGravar, categoriasParaOModelo, type ContextoDoRegistro, contaPeloNome, formaPagamentoPadrao,
  intervaloDaConsulta, lancamentoDoAssistente, respostaDaConsulta, type TipoConsulta,
} from './assistente.ts';
import { somarDias } from './datas.ts';
import { type ContaParaIA, type DadosParaIA, type LancamentoParaIA, resumoParaIA } from './resumoIA.ts';

const HOJE = '2026-12-20';
const contas = [
  { id: 'nu', nome: 'Nubank', tipo: 'cartao_credito' as const },
  { id: 'ci', nome: 'Conta Itaú', tipo: 'corrente' as const },
  { id: 'ip', nome: 'Itaú Poupança', tipo: 'poupanca' as const },
];
const ctx = (p: Partial<ContextoDoRegistro> = {}): ContextoDoRegistro => ({
  modo: 'personal', tipo: 'despesa', hoje: HOJE, userId: 'u', dashboardId: 'd', contas, personalizadas: [], ...p,
});

describe('categoriaParaGravar', () => {
  const personalizadas = [{ nome: 'Ração', tipo: 'despesa' as const }];
  const gravar = (texto: string | undefined) => categoriaParaGravar(texto, 'personal', 'despesa', personalizadas);

  it('categoria pelo slug, pelo nome do catálogo e pela personalizada', () => {
    expect(gravar('alimentacao')).toEqual({ categoria: 'alimentacao', categoria_personalizada: null });
    expect(gravar('Alimentação')).toEqual({ categoria: 'alimentacao', categoria_personalizada: null });
    expect(gravar('Ração')).toEqual({ categoria: 'outros', categoria_personalizada: 'Ração' });
    expect(gravar('racao')).toEqual({ categoria: 'outros', categoria_personalizada: 'Ração' });
    expect(gravar('foguete')).toEqual({ categoria: 'outros', categoria_personalizada: null });
    expect(gravar(undefined)).toEqual({ categoria: 'outros', categoria_personalizada: null });
  });

  it('categoria do outro perfil vira outros', () => {
    expect(gravar('marketing')).toEqual({ categoria: 'outros', categoria_personalizada: null });
    expect(categoriaParaGravar('marketing', 'business', 'despesa', [])).toEqual({ categoria: 'marketing', categoria_personalizada: null });
  });

  it('personalizada de outro tipo não vale; a de "ambos" vale', () => {
    const lista = [{ nome: 'Pet', tipo: 'receita' as const }, { nome: 'Casa de praia', tipo: 'ambos' as const }];
    expect(categoriaParaGravar('Pet', 'personal', 'despesa', lista).categoria_personalizada).toBeNull();
    expect(categoriaParaGravar('casa de praia', 'personal', 'despesa', lista))
      .toEqual({ categoria: 'outros', categoria_personalizada: 'Casa de praia' });
  });
});

describe('categoriasParaOModelo', () => {
  it('slug e nome do catálogo do perfil, mais as personalizadas', () => {
    const texto = categoriasParaOModelo('personal', [{ nome: 'Ração', tipo: 'despesa' }, { nome: 'Bicos', tipo: 'receita' }]);
    expect(texto).toContain('Gastos: alimentacao (Alimentação), moradia (Moradia)');
    expect(texto).toContain('Entradas: salario (Salário)');
    expect(texto).toContain('Personalizadas: Ração (gasto), Bicos (entrada)');
    expect(texto).not.toContain('marketing');
    const empresarial = categoriasParaOModelo('business', []);
    expect(empresarial).toContain('Despesas: fornecedores (Fornecedores / Compras)');
    expect(empresarial).toContain('Receitas: vendas (Vendas)');
    expect(empresarial).not.toContain('Personalizadas');
    expect(empresarial).not.toContain('alimentacao');
  });
});

describe('contaPeloNome', () => {
  it('conta pelo nome, sem confundir', () => {
    expect(contaPeloNome('nubank', contas)).toEqual({ ok: true, id: 'nu', tipo: 'cartao_credito' });
    expect(contaPeloNome('conta itau', contas)).toEqual({ ok: true, id: 'ci', tipo: 'corrente' });
    expect(contaPeloNome('poupança', contas)).toEqual({ ok: true, id: 'ip', tipo: 'poupanca' });
    const lista = 'Contas deste perfil: Nubank, Conta Itaú, Itaú Poupança.';
    expect(contaPeloNome('itau', contas)).toEqual({ ok: false, erro: `Não achei a conta "itau". ${lista}` });
    expect(contaPeloNome('Inter', contas)).toEqual({ ok: false, erro: `Não achei a conta "Inter". ${lista}` });
  });

  it('conta arquivada não é achada nem listada', () => {
    const comArquivada = [...contas, { id: 'in', nome: 'Inter', tipo: 'corrente' as const, arquivada: true }];
    expect(contaPeloNome('Inter', comArquivada)).toEqual({
      ok: false, erro: 'Não achei a conta "Inter". Contas deste perfil: Nubank, Conta Itaú, Itaú Poupança.',
    });
  });
});

describe('formaPagamentoPadrao', () => {
  it('cartão, dinheiro e o resto (ou sem conta) como pix', () => {
    expect(formaPagamentoPadrao({ tipo: 'cartao_credito' })).toBe('cartao_credito');
    expect(formaPagamentoPadrao({ tipo: 'dinheiro' })).toBe('dinheiro');
    expect(formaPagamentoPadrao({ tipo: 'poupanca' })).toBe('pix');
    expect(formaPagamentoPadrao(null)).toBe('pix');
  });
});

describe('lancamentoDoAssistente', () => {
  it('compra no cartão é paga e com forma cartao_credito', () => {
    const r = lancamentoDoAssistente({ descricao: 'Mercado', valor: '120', conta: 'Nubank', categoria: 'alimentacao' }, ctx());
    expect(r).toEqual({
      ok: true,
      linha: {
        user_id: 'u', dashboard_id: 'd', descricao: 'Mercado', valor: 120, categoria: 'alimentacao',
        categoria_personalizada: null, data: HOJE, status: 'paga', forma_pagamento: 'cartao_credito',
        origem: 'assistente', conta_id: 'nu',
      },
    });
  });

  it('no cartão é paga mesmo com data futura', () => {
    const r = lancamentoDoAssistente({ descricao: 'Tênis', valor: 300, conta: 'nubank', data: somarDias(HOJE, 3) }, ctx());
    expect(r.ok && r.linha.status).toBe('paga');
  });

  it('data futura fora do cartão vira pendente', () => {
    const futura = somarDias(HOJE, 3);
    const r = lancamentoDoAssistente({ descricao: 'Aluguel', valor: 1500, data: futura, conta: 'Conta Itaú' }, ctx());
    expect(r.ok && r.linha).toMatchObject({ data: futura, status: 'pendente', forma_pagamento: 'pix', conta_id: 'ci' });
    const hoje = lancamentoDoAssistente({ descricao: 'Aluguel', valor: 1500, data: HOJE }, ctx());
    expect(hoje.ok && hoje.linha.status).toBe('paga');
  });

  it('sem conta não manda conta_id', () => {
    const r = lancamentoDoAssistente({ descricao: 'Padaria', valor: 12.5 }, ctx());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.linha).not.toHaveProperty('conta_id');
      expect(r.linha).toMatchObject({ status: 'paga', forma_pagamento: 'pix', origem: 'assistente', categoria: 'outros' });
    }
  });

  it('conta desconhecida não grava: devolve o erro com as contas do perfil', () => {
    expect(lancamentoDoAssistente({ descricao: 'Mercado', valor: 120, conta: 'Inter' }, ctx())).toEqual({
      ok: false, erro: 'Não achei a conta "Inter". Contas deste perfil: Nubank, Conta Itaú, Itaú Poupança.',
    });
  });

  it('valor inválido explica', () => {
    for (const valor of ['abc', -5, 0]) {
      expect(lancamentoDoAssistente({ descricao: 'Mercado', valor }, ctx()))
        .toEqual({ ok: false, erro: 'O valor precisa ser um número positivo.' });
    }
  });

  it('descrição obrigatória e data inválida explicam', () => {
    expect(lancamentoDoAssistente({ valor: 10 }, ctx())).toEqual({ ok: false, erro: 'Informe a descrição.' });
    expect(lancamentoDoAssistente({ descricao: 'X', valor: 10, data: '2026-02-30' }, ctx()))
      .toEqual({ ok: false, erro: 'Data inválida. Use o formato AAAA-MM-DD.' });
  });

  describe('"no cartão" sem nomear o cartão (M2-2)', () => {
    const gastoNoCartao = { descricao: 'Lanche', valor: 50, forma_pagamento: 'cartao_credito', data: somarDias(HOJE, 2) };

    it('com um só cartão ativo, usa esse cartão: compra paga, na fatura dele', () => {
      const r = lancamentoDoAssistente(gastoNoCartao, ctx());
      expect(r.ok && r.linha).toMatchObject({ conta_id: 'nu', status: 'paga', forma_pagamento: 'cartao_credito' });
      // cartão arquivado não conta
      const comArquivado = [...contas, { id: 'velho', nome: 'Cartão antigo', tipo: 'cartao_credito' as const, arquivada: true }];
      const arq = lancamentoDoAssistente(gastoNoCartao, ctx({ contas: comArquivado }));
      expect(arq.ok && arq.linha).toMatchObject({ conta_id: 'nu', status: 'paga' });
    });

    it('com mais de um cartão, pergunta qual', () => {
      const doisCartoes = [...contas, { id: 'in', nome: 'Inter Black', tipo: 'cartao_credito' as const }];
      expect(lancamentoDoAssistente(gastoNoCartao, ctx({ contas: doisCartoes })))
        .toEqual({ ok: false, erro: 'Em qual cartão? Cartões deste perfil: Nubank, Inter Black.' });
    });

    it('sem cartão cadastrado, não grava na conta principal: pergunta', () => {
      const semCartao = contas.filter((c) => c.tipo !== 'cartao_credito');
      expect(lancamentoDoAssistente(gastoNoCartao, ctx({ contas: semCartao })))
        .toEqual({ ok: false, erro: 'Em qual cartão? Não há cartão de crédito cadastrado neste perfil.' });
    });

    it('sem nenhuma conta lida (banco ainda sem contas), grava como antes', () => {
      const r = lancamentoDoAssistente({ descricao: 'Lanche', valor: 50, forma_pagamento: 'cartao_credito' }, ctx({ contas: [] }));
      expect(r.ok && r.linha).toMatchObject({ forma_pagamento: 'cartao_credito', status: 'paga' });
      expect(r.ok && r.linha).not.toHaveProperty('conta_id');
    });

    it('receita "no cartão" (o cliente pagou com cartão) continua na conta, sem cartão', () => {
      const r = lancamentoDoAssistente(
        { descricao: 'Venda', valor: 80, forma_pagamento: 'cartao_credito' }, ctx({ modo: 'business', tipo: 'receita' }),
      );
      expect(r.ok && r.linha).toMatchObject({ forma_pagamento: 'cartao_credito', status: 'paga' });
      expect(r.ok && r.linha).not.toHaveProperty('conta_id');
    });

    it('cartão nomeado e débito (cartao) seguem como antes', () => {
      const doisCartoes = [...contas, { id: 'in', nome: 'Inter Black', tipo: 'cartao_credito' as const }];
      const nomeado = lancamentoDoAssistente({ ...gastoNoCartao, conta: 'Inter Black' }, ctx({ contas: doisCartoes }));
      expect(nomeado.ok && nomeado.linha).toMatchObject({ conta_id: 'in', status: 'paga' });
      const debito = lancamentoDoAssistente({ descricao: 'Padaria', valor: 12, forma_pagamento: 'cartao' }, ctx());
      expect(debito.ok && debito.linha).toMatchObject({ forma_pagamento: 'cartao', status: 'paga' });
      expect(debito.ok && debito.linha).not.toHaveProperty('conta_id');
    });
  });

  it('receita leva o cliente, forma informada e categoria do perfil; valor arredondado', () => {
    const r = lancamentoDoAssistente(
      { descricao: 'Projeto', valor: '1.234,567', cliente: 'ACME', forma_pagamento: 'boleto', categoria: 'Serviços' },
      ctx({ modo: 'business', tipo: 'receita' }),
    );
    expect(r.ok && r.linha).toMatchObject({
      valor: 1234.57, cliente: 'ACME', forma_pagamento: 'boleto', categoria: 'servicos', status: 'paga',
    });
    expect(r.ok && r.linha).not.toHaveProperty('fornecedor');
  });
});

// Mesmo cenário de resumoIA.test.ts (o do Início): a consulta do assistente e a tela dizem os mesmos números.
const principal: ContaParaIA = {
  id: 'p', nome: 'Conta principal', tipo: 'corrente', principal: true, saldo_inicial: 1000, data_saldo_inicial: '2026-12-01',
};
const nubank: ContaParaIA = {
  id: 'n', nome: 'Nubank', tipo: 'cartao_credito', saldo_inicial: 0, limite: 5000, dia_fechamento: 28, dia_vencimento: 5,
};
let proximoId = 1;
const lanc = (p: Partial<LancamentoParaIA> & Pick<LancamentoParaIA, 'tipo' | 'valor' | 'data'>): LancamentoParaIA => ({
  id: proximoId++, descricao: 'Item', status: 'paga', conta_id: 'p', categoria: 'outros', categoria_personalizada: null,
  competencia: null, ...p,
});
const dados = (p: Partial<DadosParaIA> = {}): DadosParaIA => ({
  modo: 'personal', hoje: HOJE, mes: '2026-12-01', contas: [principal, nubank], transferencias: [], lancamentos: [],
  personalizadas: [], orcamentos: [], objetivos: [], parcial: false, ...p,
});
const salario = lanc({ tipo: 'receita', valor: 3000, data: '2026-12-05', categoria: 'salario', descricao: 'Salário' });
const moradia = lanc({ tipo: 'despesa', valor: 1200, data: '2026-12-10', categoria: 'moradia', descricao: 'Aluguel' });
const lazer = lanc({ tipo: 'despesa', valor: 500, data: '2026-12-22', categoria: 'lazer', status: 'pendente', descricao: 'Show' });
const cartao = lanc({ tipo: 'despesa', valor: 300, data: '2026-12-15', categoria: 'compras', conta_id: 'n', descricao: 'Loja' });
const comCartao = [salario, moradia, lazer, cartao];
const venda = lanc({
  tipo: 'receita', valor: 2000, data: '2026-11-28', competencia: '2026-12-01', categoria: 'vendas', status: 'pendente',
});
const aluguel = lanc({ tipo: 'despesa', valor: 800, data: '2026-12-10', categoria: 'aluguel' });

const DEZEMBRO = { inicio: '2026-12-01', fim: '2026-12-31' };
const consultar = (tipo: TipoConsulta, d: DadosParaIA, intervalo = DEZEMBRO, categoria?: string) =>
  respostaDaConsulta(tipo, d, intervalo, categoria);

describe('respostaDaConsulta', () => {
  it('saldo e contas: saldo disponível sem o cartão, que entra na fatura', () => {
    const r = consultar('saldo', dados({ lancamentos: comCartao }));
    expect(r).toMatchObject({
      saldo_disponivel: 2800,
      faturas_abertas: 300,
      contas: [{ nome: 'Conta principal', saldo: 2800 }],
      cartoes: [{ nome: 'Nubank', faturaAtual: 300, faturaFechada: 0, vencimentoAtual: '2027-01-05' }],
    });
    expect(consultar('contas', dados({ lancamentos: comCartao }))).toEqual(r);
  });

  it('a pagar e receber: faixas e as pendências mais próximas primeiro', () => {
    const atrasada = lanc({ tipo: 'receita', valor: 90, data: '2026-12-01', status: 'pendente', descricao: 'Reembolso' });
    const r = consultar('a_pagar_receber', dados({ lancamentos: [...comCartao, atrasada] }));
    expect(r.pagar).toEqual({ vencidos: 0, proximos7: 500, proximos30: 500, depois: 0, total: 500 });
    expect(r.receber).toMatchObject({ vencidos: 90, total: 90 });
    expect(r.proximas).toEqual([
      { id: atrasada.id, tipo: 'receita', data: '2026-12-01', descricao: 'Reembolso', categoria: 'Outros', valor: 90, status: 'pendente', vencida: true },
      { id: lazer.id, tipo: 'despesa', data: '2026-12-22', descricao: 'Show', categoria: 'Lazer', valor: 500, status: 'pendente', vencida: false },
    ]);
  });

  it('a pagar e receber traz no máximo 10 pendências', () => {
    const muitas = Array.from({ length: 12 }, (_, i) => lanc({
      tipo: 'despesa', valor: 1, data: somarDias(HOJE, i), status: 'pendente',
    }));
    expect((consultar('a_pagar_receber', dados({ lancamentos: muitas })).proximas as unknown[])).toHaveLength(10);
  });

  it('receitas e despesas: pagos e pendentes separados, pela data no período', () => {
    const r = consultar('despesas', dados({ lancamentos: comCartao }));
    expect(r).toEqual({
      periodo: '2026-12-01 a 2026-12-31',
      receitas: { pagas: 3000, pendentes: 0, quantidade: 1 },
      despesas: { pagas: 1500, pendentes: 500, quantidade: 3 },
    });
    expect(consultar('receitas', dados({ lancamentos: comCartao }), { inicio: '2026-12-01', fim: HOJE }).despesas)
      .toEqual({ pagas: 1500, pendentes: 0, quantidade: 2 });
  });

  it('totais somam em centavos', () => {
    const r = consultar('despesas', dados({
      lancamentos: [0.1, 0.2].map((valor) => lanc({ tipo: 'despesa', valor, data: '2026-12-02' })),
    }));
    expect(r.despesas).toEqual({ pagas: 0.3, pendentes: 0, quantidade: 2 });
  });

  it('categoria filtra pelo slug ou pelo nome', () => {
    const d = dados({ lancamentos: comCartao });
    expect(consultar('despesas', d, DEZEMBRO, 'Moradia').despesas).toEqual({ pagas: 1200, pendentes: 0, quantidade: 1 });
    expect(consultar('despesas', d, DEZEMBRO, 'lazer').despesas).toEqual({ pagas: 0, pendentes: 500, quantidade: 1 });
  });

  it('lucro do pessoal é o resultado pago (o "sobrou no mês" do Início)', () => {
    expect(consultar('lucro', dados({ lancamentos: comCartao }))).toMatchObject({
      periodo: '2026-12-01 a 2026-12-31', receitas_pagas: 3000, despesas_pagas: 1500, resultado: 1500,
    });
  });

  it('"este mês" da consulta é o mês inteiro: lucro, gastos e despesas iguais ao resumo (o Início)', () => {
    // Compra no cartão é sempre paga, mesmo com data depois de hoje: entra no "sobrou no mês" do Início.
    const compraFutura = lanc({ tipo: 'despesa', valor: 300, data: '2026-12-27', categoria: 'compras', conta_id: 'n' });
    const d = dados({ lancamentos: [salario, compraFutura] });
    const intervalo = intervaloDaConsulta('este_mes', HOJE);
    const { resultadoPago, gastosPorCategoria } = resumoParaIA(d);
    expect(resultadoPago).toEqual({ receitas: 3000, despesas: 300, resultado: 2700 });

    const lucro = respostaDaConsulta('lucro', d, intervalo);
    expect({ receitas: lucro.receitas_pagas, despesas: lucro.despesas_pagas, resultado: lucro.resultado }).toEqual(resultadoPago);
    const categorias = respostaDaConsulta('por_categoria', d, intervalo).categorias as { nome: string; valor: number }[];
    expect(categorias.map((c) => [c.nome, c.valor])).toEqual(gastosPorCategoria.map((g) => [g.nome, g.valor]));
    expect(respostaDaConsulta('despesas', d, intervalo).despesas).toEqual({ pagas: 300, pendentes: 0, quantidade: 1 });
    // Sem período, a consulta usa o mesmo mês inteiro.
    expect(intervaloDaConsulta(undefined, HOJE)).toEqual(intervalo);
  });

  it('os outros períodos seguem os filtros da plataforma', () => {
    expect(intervaloDaConsulta('este_mes', HOJE)).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
    expect(intervaloDaConsulta('mes_passado', HOJE)).toEqual({ inicio: '2026-11-01', fim: '2026-11-30' });
    expect(intervaloDaConsulta('ultimos_30_dias', HOJE)).toEqual({ inicio: '2026-11-20', fim: HOJE });
    expect(intervaloDaConsulta('este_ano', HOJE)).toEqual({ inicio: '2026-01-01', fim: HOJE });
    expect(intervaloDaConsulta('tudo', HOJE)).toEqual({ inicio: '2000-01-01', fim: HOJE });
    expect(intervaloDaConsulta('qualquer', HOJE)).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
  });

  it('lucro do empresarial soma o lucro da DRE das competências do período', () => {
    const d = dados({ modo: 'business', lancamentos: [venda, aluguel] });
    expect(consultar('lucro', d)).toMatchObject({
      competencias: '2026-12 a 2026-12', receita_bruta: 2000, lucro_liquido: 1200, margem: '60,0%',
    });
    // A venda de novembro é da competência de dezembro: em novembro e dezembro o lucro continua 1.200.
    expect(consultar('lucro', d, { inicio: '2026-11-20', fim: HOJE })).toMatchObject({
      competencias: '2026-11 a 2026-12', receita_bruta: 2000, lucro_liquido: 1200,
    });
    expect(consultar('lucro', dados({ modo: 'business', lancamentos: [aluguel] }))).toMatchObject({
      lucro_liquido: -800, margem: '—',
    });
  });

  it('lucro de todo o histórico soma desde a competência pedida', () => {
    const d = dados({ modo: 'business', lancamentos: [venda, aluguel] });
    expect(consultar('lucro', d, { inicio: '2000-01-01', fim: HOJE })).toMatchObject({
      competencias: '2000-01 a 2026-12', receita_bruta: 2000, lucro_liquido: 1200,
    });
  });

  it('por categoria: despesas pagas pelo nome', () => {
    expect(consultar('por_categoria', dados({ lancamentos: comCartao }))).toEqual({
      periodo: '2026-12-01 a 2026-12-31',
      total_pago: 1500,
      categorias: [
        { nome: 'Moradia', valor: 1200, percentual: '80,0%' },
        { nome: 'Compras', valor: 300, percentual: '20,0%' },
      ],
    });
  });

  it('impostos saem das despesas da categoria de impostos do perfil', () => {
    const iptu = lanc({ tipo: 'despesa', valor: 150, data: '2026-12-03', categoria: 'impostos-taxas', descricao: 'IPTU' });
    const ipva = lanc({ tipo: 'despesa', valor: 90, data: '2026-12-18', categoria: 'impostos-taxas', status: 'pendente' });
    const das = lanc({ tipo: 'despesa', valor: 70, data: '2026-12-18', categoria: 'impostos' });
    const pessoal = consultar('impostos', dados({ lancamentos: [...comCartao, iptu, ipva, das] }));
    expect(pessoal).toMatchObject({ categoria: 'Impostos e taxas', total_pago: 150, total_pendente: 90, quantidade: 2 });
    expect((pessoal.lancamentos as { id: number }[]).map((l) => l.id)).toEqual([iptu.id, ipva.id]);
    const empresarial = consultar('impostos', dados({ modo: 'business', lancamentos: [iptu, das] }));
    expect(empresarial).toMatchObject({ categoria: 'Impostos / Taxas', total_pago: 70, total_pendente: 0, quantidade: 1 });
  });

  it('metas: objetivos com progresso, situação e sugestão mensal', () => {
    const objetivos = [{ titulo: 'Viagem', valor_meta: 1000, valor_atual: 250, prazo: '2027-03-31' }];
    expect(consultar('metas', dados({ objetivos }))).toEqual({
      metas: [{
        titulo: 'Viagem', valor_meta: 1000, valor_atual: 250, prazo: '2027-03-31', progresso: '25,0%',
        situacao: 'em_andamento', sugestao_mensal: 250,
      }],
    });
    expect(consultar('metas', dados({ modo: 'business' }))).toMatchObject({ metas: [] });
  });

  it('listagens trazem status, tipo, nome da categoria e marcam a retirada do sócio', () => {
    const retirada = lanc({ tipo: 'receita', valor: 700, data: '2026-12-12', categoria: 'pro-labore-lucros', vinculo_id: 'v1' });
    const d = dados({ lancamentos: [...comCartao, retirada] });
    const todas = consultar('todas_transacoes', d);
    expect(todas).toMatchObject({ num_receitas: 2, num_despesas: 3, despesas: { pagas: 1500, pendentes: 500, quantidade: 3 } });
    expect(todas.lista_receitas).toEqual([
      { id: retirada.id, tipo: 'receita', data: '2026-12-12', descricao: 'Item', categoria: 'Pró-labore e lucros', valor: 700, status: 'paga', retirada_do_socio: true },
      { id: salario.id, tipo: 'receita', data: '2026-12-05', descricao: 'Salário', categoria: 'Salário', valor: 3000, status: 'paga' },
    ]);
    expect((todas.lista_despesas as { id: number }[]).map((l) => l.id)).toEqual([lazer.id, cartao.id, moradia.id]);
    const periodo = consultar('por_periodo', d);
    expect(periodo).toMatchObject({ num_receitas: 2, num_despesas: 3 });
    expect((periodo.ultimas_despesas as { status: string }[])[0].status).toBe('pendente');
  });
});
