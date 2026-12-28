// Dados FALSOS para as capturas de tela (scripts/ui/capturas.mjs): nada aqui vem de produção.
// Simulam as respostas do Supabase (Auth, PostgREST e RPCs) para o app renderizar sem backend.

export const SUPABASE_URL = 'https://hbyozfmpsgbxofcetdez.supabase.co';
export const CHAVE_SESSAO = 'sb-hbyozfmpsgbxofcetdez-auth-token';

const USUARIO_ID = '11111111-1111-4111-8111-111111111111';
const PERFIL_PESSOAL = '22222222-2222-4222-8222-222222222222';
const PERFIL_EMPRESA = '33333333-3333-4333-8333-333333333333';
const CONTA = {
  principal: '44444444-0000-4000-8000-000000000001',
  poupanca: '44444444-0000-4000-8000-000000000002',
  digital: '44444444-0000-4000-8000-000000000003',
  carteira: '44444444-0000-4000-8000-000000000004',
  cartao: '44444444-0000-4000-8000-000000000005',
};

const dia = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const primeiroDoMes = (iso, meses = 0) => {
  const d = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + meses);
  return d.toISOString().slice(0, 10);
};

function jwtFalso(exp) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USUARIO_ID, role: 'authenticated', exp, aud: 'authenticated' })}.assinatura-falsa`;
}

const usuario = {
  id: USUARIO_ID, aud: 'authenticated', role: 'authenticated', email: 'ana.exemplo@example.com',
  email_confirmed_at: '2026-01-02T12:00:00Z', app_metadata: { provider: 'email' }, user_metadata: { nome_completo: 'Ana Exemplo' },
  created_at: '2026-01-02T12:00:00Z', updated_at: '2026-01-02T12:00:00Z',
};

/** Sessão falsa gravada no localStorage antes de abrir o app. */
export function sessaoFalsa() {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  return {
    access_token: jwtFalso(exp), refresh_token: 'refresh-falso', token_type: 'bearer',
    expires_in: 3600 * 24, expires_at: exp, user: usuario,
  };
}

/** Rascunho do onboarding (localStorage) já no passo pedido, para as capturas com CAPTURAS_ONBOARDING. */
export function rascunhoDoOnboarding(passo, perfil) {
  return {
    versao: 2,
    passo,
    respostas: {
      tipo: perfil, nomePreferido: 'Ana', nomeEmpresa: 'Ateliê Exemplo', whatsapp: '', aceitouTermos: true, saldo: '2.500,00',
      temCartao: true, cartao: { nome: 'Cartão Roxinho', limite: '6.000,00', diaFechamento: '10', diaVencimento: '17' },
      objetivo: { titulo: 'Reserva de emergência', valor: '6.000,00', prazo: '1-ano' },
      perfilFiscal: { regime: 'simples', anexo: 'III', atividade: '', uf: 'SP', inicio: '2024-03-01' },
    },
  };
}

const linhaFiscal = (n, chave, vigencia_inicio, vigencia_fim, valor, provisorio, fonte) => ({
  id: `fa000000-0000-4000-8000-${String(n).padStart(12, '0')}`, chave, vigencia_inicio, vigencia_fim, valor, provisorio, fonte,
});
const faixas = (...linhas) => linhas.map(([ate, aliquota, deducao]) => ({ ate, aliquota, deducao }));
const ANEXO_III = faixas([180000, 0.06, 0], [360000, 0.112, 9360], [720000, 0.135, 17640], [1800000, 0.16, 35640], [3600000, 0.21, 125640], [4800000, 0.33, 648000]);
const reforma = (n, ano, cbs, ibs, provisorio, marco) => linhaFiscal(
  n, 'reforma_aliquotas', `${ano}-01-01`, ano === 2033 ? null : `${ano}-12-31`, { cbs, ibs, marco }, provisorio,
  provisorio ? 'Estimativa' : 'LC 214/2025',
);
/** Resumo das sementes de parametros_fiscais (os anexos repetem o III). */
const PARAMETROS_FISCAIS = [
  linhaFiscal(1, 'mei_teto', '2018-01-01', null, { anual: 81000, tolerancia: 0.2 }, false, 'LC 123/2006, art. 18-A, §§ 1º e 7º (redação da LC 155/2016)'),
  linhaFiscal(2, 'das_mei', '2026-01-01', '2026-12-31', { inss: 81.05, icms: 1, iss: 5 }, false, 'Salário mínimo de R$ 1.621 (Decreto 12.797/2025)'),
  linhaFiscal(3, 'das_mei', '2027-01-01', null, { inss: 87.15, icms: 1, iss: 5 }, true, 'Salário mínimo de R$ 1.743 anunciado para 2027'),
  linhaFiscal(4, 'simples_anexos', '2018-01-01', null, { I: ANEXO_III, II: ANEXO_III, III: ANEXO_III, IV: ANEXO_III, V: ANEXO_III }, false, 'LC 123/2006, Anexos I a V (redação da LC 155/2016)'),
  linhaFiscal(5, 'fator_r', '2018-01-01', null, { meta: 0.28 }, false, 'LC 123/2006, art. 18, §§ 5º-J e 5º-M'),
  linhaFiscal(6, 'dividendos_retencao', '2026-01-01', null, { limite_mensal: 50000, aliquota: 0.1 }, false, 'Lei 15.270/2025'),
  linhaFiscal(7, 'calendario_fiscal', '2018-01-01', null, {
    mei: [
      { chave: 'das-mei', nome: 'DAS-MEI', periodicidade: 'mensal', dia: 20, pagamento: true },
      { chave: 'dasn-simei', nome: 'DASN-SIMEI', periodicidade: 'anual', dia: 31, mes: 5, pagamento: false },
    ],
    simples: [
      { chave: 'das', nome: 'DAS do Simples', periodicidade: 'mensal', dia: 20, pagamento: true },
      { chave: 'defis', nome: 'DEFIS', periodicidade: 'anual', dia: 31, mes: 3, pagamento: false },
    ],
    presumido: [], real: [],
  }, false, 'Resolução CGSN 140/2018 (DAS no dia 20; DASN-SIMEI até 31/05; DEFIS até 31/03)'),
  reforma(8, 2026, 0.009, 0.001, false, 'Ano de teste: CBS e IBS destacados na nota, sem recolhimento.'),
  reforma(9, 2027, 0.104, 0.001, false, 'A CBS substitui PIS e Cofins; o IBS segue em teste.'),
  reforma(10, 2028, 0.104, 0.001, true, 'Mesmas regras de 2027; a CBS é fixada a cada ano.'),
  reforma(11, 2029, 0.105, 0.016, true, 'ICMS e ISS caem 10% e o IBS começa a subir.'),
  reforma(12, 2030, 0.105, 0.032, true, 'ICMS e ISS caem 20%.'),
  reforma(13, 2031, 0.105, 0.048, true, 'ICMS e ISS caem 30%.'),
  reforma(14, 2032, 0.105, 0.064, true, 'ICMS e ISS caem 40%.'),
  reforma(15, 2033, 0.105, 0.16, true, 'ICMS e ISS acabam; IBS e CBS integrais.'),
];

/**
 * `perfil` escolhe qual perfil é o atual (o padrão do app): 'business' (Ateliê Exemplo) ou 'personal' (Pessoal).
 * Contas, lançamentos e transferências pertencem ao perfil escolhido, então cada um mostra os mesmos dados no seu modo.
 * CAPTURAS_REGIME=mei|simples|presumido|nenhum troca o regime do perfil fiscal (padrão: simples, Anexo III) e, quando
 * informado, acrescenta o que aciona os avisos da tela de Impostos.
 * CAPTURAS_PLANO=<plan_id> troca o plano da assinatura (padrão: empresa_pro_monthly, que tem IA avançada).
 * CAPTURAS_ASSINATURA=carencia|cancelada|renovando|recusada|recusada-carencia muda o vencimento (padrão: vence em 25
 * dias) e, nas duas últimas, o status para past_due (renovação recusada).
 */
export function criarFixtures(hoje, perfil = 'business') {
  const empresarial = perfil !== 'personal';
  const regime = process.env.CAPTURAS_REGIME || 'simples';
  const PERFIL_ATUAL = empresarial ? PERFIL_EMPRESA : PERFIL_PESSOAL;
  const plano = process.env.CAPTURAS_PLANO || 'empresa_pro_monthly';
  const nomeDoPlano = { pessoal: 'Pessoal', pessoal_plus: 'Pessoal Plus', empresa: 'Empresa', empresa_pro: 'Empresa Pro' }[plano.replace(/_[a-z]+$/, '')] ?? plano;
  const agora = '2026-01-02T12:00:00Z';
  // Vencida ontem (carência), cancelada com 12 dias pagos pela frente, a 2 dias de renovar, renovação recusada a 5
  // dias do vencimento ou recusada e vencida ontem (carência).
  const situacao = {
    carencia: { expires_at: dia(hoje, -1) },
    cancelada: { expires_at: dia(hoje, 12), cancelled_at: agora },
    renovando: { expires_at: dia(hoje, 2) },
    recusada: { status: 'past_due', expires_at: dia(hoje, 5) },
    'recusada-carencia': { status: 'past_due', expires_at: dia(hoje, -1) },
  }[process.env.CAPTURAS_ASSINATURA];
  const inicio = dia(hoje, -120);
  const mesAnterior = primeiroDoMes(hoje, -1);
  const esteMes = primeiroDoMes(hoje, 0);
  const proximoMes = primeiroDoMes(hoje, 1);

  const conta = (id, nome, tipo, extra = {}) => ({
    id, user_id: USUARIO_ID, dashboard_id: PERFIL_ATUAL, nome, tipo, saldo_inicial: 0, data_saldo_inicial: inicio,
    principal: false, arquivada: false, cor: null, icone: null, limite: null, dia_fechamento: null, dia_vencimento: null,
    conta_pagamento_id: null, created_at: agora, updated_at: agora, ...extra,
  });
  const contas_financeiras = [
    conta(CONTA.principal, 'Conta principal', 'corrente', { principal: true, saldo_inicial: 2500 }),
    conta(CONTA.poupanca, 'Reserva', 'poupanca'),
    conta(CONTA.digital, 'Conta digital', 'corrente', { saldo_inicial: 300 }),
    conta(CONTA.carteira, 'Carteira', 'dinheiro'),
    conta(CONTA.cartao, 'Cartão Roxinho', 'cartao_credito', {
      limite: 6000, dia_fechamento: 10, dia_vencimento: 17, conta_pagamento_id: CONTA.principal,
    }),
  ];

  const base = { user_id: USUARIO_ID, dashboard_id: PERFIL_ATUAL, categoria_personalizada: null, recorrente: false, tipo_recorrencia: null, status_recorrencia: null, origem: 'app', competencia: null, data_pagamento: null, conta_id: null, parcela_numero: null, parcela_total: null, grupo_parcelamento: null };
  let seq = 1;
  const receita = (extra) => ({ ...base, id: seq++, cliente: null, forma_pagamento: 'pix', status: 'paga', categoria: 'vendas', created_at: agora, ...extra });
  const despesa = (extra) => ({ ...base, id: seq++, fornecedor: null, forma_pagamento: 'pix', status: 'paga', categoria: 'outros', created_at: agora, ...extra });
  const grupo = '55555555-5555-4555-8555-555555555555';

  const receitas = [
    receita({ descricao: 'Vendas da semana', valor: 5200, data: dia(hoje, -9), conta_id: CONTA.principal, cliente: 'Clientes diversos' }),
    receita({ descricao: 'Serviço de consultoria', valor: 1800, data: dia(hoje, 7), status: 'pendente', conta_id: CONTA.principal, cliente: 'Studio Aurora' }),
    receita({ descricao: 'Venda lançada pelo WhatsApp', valor: 150, data: dia(hoje, -2), origem: 'whatsapp', categoria: 'vendas-balcao-xyz' }),
  ];
  const despesas = [
    despesa({ descricao: 'Aluguel da sala', valor: 1800, data: dia(hoje, -8), conta_id: CONTA.principal, categoria: 'aluguel', fornecedor: 'Imobiliária Centro' }),
    despesa({ descricao: 'Mercado do escritório', valor: 320, data: dia(hoje, 3), status: 'pendente', conta_id: CONTA.principal, categoria: 'alimentacao' }),
    despesa({ descricao: 'Software de gestão', valor: 450, data: dia(hoje, -5), conta_id: CONTA.digital, categoria: 'tecnologia' }),
    despesa({ descricao: 'Almoço com cliente (WhatsApp)', valor: 38.9, data: dia(hoje, -1), origem: 'whatsapp', categoria: 'alimentacao' }),
    despesa({ descricao: 'Conta de luz (vencida)', valor: 210.4, data: dia(hoje, -4), status: 'pendente', conta_id: CONTA.principal, categoria: 'energia-agua-internet' }),
    despesa({ descricao: 'Curso online (2/6)', valor: 150, data: dia(hoje, -3), conta_id: CONTA.cartao, forma_pagamento: 'cartao_credito', categoria: 'tecnologia', parcela_numero: 2, parcela_total: 6, grupo_parcelamento: '66666666-6666-4666-8666-666666666666' }),
    // Cartão: duas compras na fatura que já fechou, uma de hoje na atual e um parcelado em 3x.
    despesa({ descricao: 'Material de escritório', valor: 420, data: dia(mesAnterior, 1), conta_id: CONTA.cartao, forma_pagamento: 'cartao_credito', categoria: 'outros' }),
    despesa({ descricao: 'Anúncios online', valor: 180, data: dia(mesAnterior, 1), conta_id: CONTA.cartao, forma_pagamento: 'cartao_credito', categoria: 'marketing' }),
    despesa({ descricao: 'Passagem de trabalho', valor: 260, data: hoje, conta_id: CONTA.cartao, forma_pagamento: 'cartao_credito', categoria: 'transporte' }),
    ...[mesAnterior, esteMes, proximoMes].map((comp, i) => despesa({
      descricao: `Notebook (${i + 1}/3)`, valor: 300, data: dia(mesAnterior, 4), competencia: comp, conta_id: CONTA.cartao,
      forma_pagamento: 'cartao_credito', categoria: 'tecnologia', parcela_numero: i + 1, parcela_total: 3, grupo_parcelamento: grupo,
    })),
  ];

  // Três meses de histórico (para as sugestões do orçamento) e gastos do mês corrente, inclusive numa personalizada.
  for (const atras of [-3, -2, -1]) {
    const comp = primeiroDoMes(hoje, atras);
    receitas.push(receita({ descricao: 'Salário', valor: 3200, data: dia(comp, 4), conta_id: CONTA.principal, categoria: 'salario' }));
    despesas.push(...[
      ['Supermercado', 390 + atras * 15, 'alimentacao'],
      ['Combustível', 180, 'transporte'],
      ['Condomínio', 450, 'moradia'],
      ['Cinema e passeios', 160, 'lazer'],
    ].map(([descricao, valor, categoria]) => despesa({ descricao, valor, categoria, data: dia(comp, 9), conta_id: CONTA.principal })));
  }
  // Na empresa, o aluguel se repete todo mês (entra na projeção do fluxo de caixa).
  if (empresarial) {
    Object.assign(despesas[0], { recorrente: true, tipo_recorrencia: 'mensal', status_recorrencia: 'pendente', proxima_data: dia(hoje, 22) });
  }
  // DRE: vendas e custos em meses anteriores (comparação) e movimentos abaixo da linha no mês.
  if (empresarial) {
    [[-3, 6100, 1900], [-2, 7400, 2300], [-1, 6800, 2100]].forEach(([atras, vendas, compras]) => {
      const comp = primeiroDoMes(hoje, atras);
      receitas.push(receita({ descricao: 'Vendas do mês', valor: vendas, data: dia(comp, 11), conta_id: CONTA.principal }));
      despesas.push(
        despesa({ descricao: 'Mercadorias', valor: compras, data: dia(comp, 12), conta_id: CONTA.principal, categoria: 'mercadorias-insumos' }),
        despesa({ descricao: 'DAS do Simples', valor: Math.round(vendas * 0.06), data: dia(comp, 19), conta_id: CONTA.principal, categoria: 'impostos' }),
      );
    });
    receitas.push(receita({ descricao: 'Aporte da sócia', valor: 2000, data: esteMes, conta_id: CONTA.principal, categoria: 'aportes-socios' }));
    despesas.push(despesa({ descricao: 'Distribuição de lucros', valor: 900, data: esteMes, conta_id: CONTA.principal, categoria: 'distribuicao-lucros' }));
  }
  despesas.push(
    despesa({ descricao: 'Condomínio', valor: 450, data: dia(esteMes, 4), conta_id: CONTA.principal, categoria: 'moradia' }),
    despesa({ descricao: 'Ração e banho', valor: 130, data: dia(esteMes, 6), conta_id: CONTA.principal, categoria_personalizada: 'Pets' }),
  );
  if (empresarial && process.env.CAPTURAS_REGIME && regime !== 'nenhum') {
    if (regime === 'mei') receitas.push(receita({ descricao: 'Contrato anual', valor: 52000, data: dia(hoje, -20), conta_id: CONTA.principal }));
    despesas.push(despesa({ descricao: 'Lucros da sócia', valor: 52000, data: esteMes, conta_id: CONTA.principal, categoria: 'distribuicao-lucros', fornecedor: 'Ana Exemplo' }));
    // O próximo DAS já lançado, para a tela mostrar "Lançado" nele.
    const vencimento = hoje.slice(8) <= '20' ? `${hoje.slice(0, 7)}-20` : `${proximoMes.slice(0, 7)}-20`;
    const competencia = primeiroDoMes(vencimento, -1);
    const nome = regime === 'mei' ? 'DAS-MEI' : 'DAS do Simples';
    if (regime !== 'presumido') {
      despesas.push(despesa({ descricao: `${nome} — competência ${competencia.slice(5, 7)}/${competencia.slice(0, 4)}`, valor: 86.05, data: vencimento, status: 'pendente', conta_id: CONTA.principal, categoria: 'impostos' }));
    }
  }
  // Cadastros: pendências vencidas e a vencer dos contatos (ligadas só pelo nome) e a folha.
  if (empresarial) {
    receitas.push(
      receita({ descricao: 'Encomenda de dezembro', valor: 380, data: dia(hoje, -12), status: 'pendente', conta_id: CONTA.principal, cliente: 'Maria Silva' }),
      receita({ descricao: 'Encomenda de janeiro', valor: 240, data: dia(hoje, 12), status: 'pendente', conta_id: CONTA.principal, cliente: 'maria silva' }),
    );
    despesas.push(
      despesa({ descricao: 'Papel e embalagens', valor: 175.5, data: dia(hoje, -6), status: 'pendente', conta_id: CONTA.principal, categoria: 'mercadorias-insumos', fornecedor: 'Papelaria Central' }),
      despesa({ descricao: 'Reposição de etiquetas', valor: 92, data: dia(hoje, 9), status: 'pendente', conta_id: CONTA.principal, categoria: 'mercadorias-insumos', fornecedor: 'Papelaria Central' }),
    );
  }
  // Retirada do sócio: a despesa na empresa e a entrada ligada no perfil pessoal (um par por tipo). Cada perfil
  // só enxerga o seu lado (o filtro das capturas é por dashboard_id).
  if (empresarial) {
    [['pro-labore', 'Pró-labore', 'Pró-labore de', 4500, -2], ['distribuicao-lucros', 'Distribuição de lucros', 'Lucros de', 1500, -10]]
      .forEach(([categoria, titulo, entrada, valor, quando], i) => {
        const vinculo_id = `77777777-0000-4000-8000-00000000000${i + 1}`;
        despesas.push(despesa({ descricao: `${titulo} — Ana Exemplo`, valor, data: dia(hoje, quando), conta_id: CONTA.principal, categoria, fornecedor: 'Ana Exemplo', vinculo_id }));
        receitas.push(receita({ descricao: `${entrada} Ateliê Exemplo`, valor, data: dia(hoje, quando), categoria: 'pro-labore-lucros', dashboard_id: PERFIL_PESSOAL, vinculo_id }));
      });
  }
  const membro = (n, nome, tipo, salario, periodicidade, dia_pagamento, status = 'ativo') => ({
    id: `e0000000-0000-4000-8000-00000000000${n}`, user_id: USUARIO_ID, dashboard_id: PERFIL_EMPRESA, nome, email: '',
    cargo: tipo === 'pro_labore' ? 'Sócio (pró-labore)' : 'Funcionário', tipo, salario, periodicidade, dia_pagamento, status,
    created_at: agora, updated_at: agora,
  });
  const equipe_membros = empresarial ? [
    membro(1, 'Ana Exemplo', 'pro_labore', 4500, 'mensal', 28),
    membro(2, 'Bruno Costa', 'funcionario', 2200, 'mensal', 5),
    membro(3, 'Carla Dias', 'funcionario', 650, 'semanal', 10, 'inativo'),
  ] : [];
  const orcamento = (n, categoria, valor_mensal) => ({
    id: `0c000000-0000-4000-8000-00000000000${n}`, user_id: USUARIO_ID, dashboard_id: PERFIL_ATUAL, categoria, categoria_personalizada: '', valor_mensal,
  });
  // Um dentro do limite, um em atenção e um estourado.
  const orcamentos = [orcamento(1, 'moradia', 1200), orcamento(2, 'alimentacao', 430), orcamento(3, 'transporte', 200)];
  const categorias_personalizadas = [{
    id: 'ca000000-0000-4000-8000-000000000001', user_id: USUARIO_ID, dashboard_id: PERFIL_ATUAL, nome: 'Pets', tipo: 'despesa',
    cor: '#16a34a', icone: 'folder', ativo: true, created_at: agora, updated_at: agora,
  }];

  const transferencias = [
    { id: 'aaaaaaaa-0000-4000-8000-000000000001', user_id: USUARIO_ID, dashboard_id: PERFIL_ATUAL, conta_origem_id: CONTA.principal, conta_destino_id: CONTA.poupanca, valor: 1000, data: dia(hoje, -6), descricao: 'Reserva do mês', tipo: 'transferencia' },
    { id: 'aaaaaaaa-0000-4000-8000-000000000002', user_id: USUARIO_ID, dashboard_id: PERFIL_ATUAL, conta_origem_id: CONTA.principal, conta_destino_id: CONTA.cartao, valor: 200, data: dia(hoje, -3), descricao: 'Pagamento de fatura', tipo: 'pagamento_fatura' },
  ];

  // Extrato importado aguardando revisão: um repete o aluguel já lançado, um tem categoria sugerida, um não tem.
  const externa = (n, extra) => ({
    id: `eeeeeeee-0000-4000-8000-00000000000${n}`, user_id: USUARIO_ID, dashboard_id: PERFIL_ATUAL, conta_id: CONTA.principal,
    provedor: 'ofx', status: 'pendente', categoria_sugerida: null, lancamento_tipo: null, lancamento_id: null, payload: null,
    created_at: agora, updated_at: agora, ...extra, id_externo: `FIT${n}`,
  });
  const transacoes_externas = [
    externa(1, { data: dia(hoje, -7), descricao: 'PIX ENVIADO IMOBILIARIA CENTRO', valor: -1800, categoria_sugerida: 'aluguel' }),
    externa(2, { data: dia(hoje, -6), descricao: 'SOFTWARE GESTAO MENSAL', valor: -89.9, categoria_sugerida: 'tecnologia' }),
    externa(3, { data: dia(hoje, -5), descricao: 'COMPRA NO DEBITO PAPELARIA CENTRAL', valor: -42.5 }),
    externa(4, { data: dia(hoje, -4), descricao: 'PIX RECEBIDO STUDIO AURORA', valor: 1250, categoria_sugerida: 'servicos' }),
  ];

  // Objetivos: dois em andamento (um com conta de destino), um atrasado e um concluído. valor_atual = soma dos aportes.
  const aportes = [];
  const objetivo = (n, titulo, valor_meta, prazo, conta_id, valores) => {
    const id = `0b000000-0000-4000-8000-00000000000${n}`;
    valores.forEach(([valor, atras, transferencia_id = null]) => aportes.push({
      id: `0a000000-0000-4000-8000-0000000000${String(aportes.length + 1).padStart(2, '0')}`,
      user_id: USUARIO_ID, dashboard_id: PERFIL_ATUAL, meta_id: id, valor, data: dia(hoje, -atras), transferencia_id,
    }));
    return {
      id, user_id: USUARIO_ID, dashboard_id: PERFIL_ATUAL, titulo, valor_meta, valor_atual: valores.reduce((s, [v]) => s + v, 0),
      prazo, conta_id, categoria: 'Financeira', created_at: agora,
    };
  };
  const metas = [
    objetivo(1, 'Reserva de emergência', 6000, dia(hoje, 240), CONTA.poupanca, [[1000, 6, 'aaaaaaaa-0000-4000-8000-000000000001'], [800, 40], [-300, 20]]),
    objetivo(2, 'Viagem em família', 3000, dia(hoje, -15), null, [[900, 60], [300, 30]]),
    objetivo(3, 'Notebook novo', 2000, dia(hoje, 30), null, [[2000, 10]]),
    objetivo(4, 'Curso de inglês', 2400, dia(hoje, 120), null, [[600, 15]]),
  ];

  const tabelas = {
    profiles: [{ id: USUARIO_ID, email: usuario.email, nome_completo: 'Ana Exemplo', telefone: '5511999990000', settings: {}, created_at: agora, updated_at: agora }],
    user_dashboards: [
      { id: PERFIL_PESSOAL, user_id: USUARIO_ID, name: 'Pessoal', type: 'personal', is_default: !empresarial, created_at: agora, updated_at: agora },
      { id: PERFIL_EMPRESA, user_id: USUARIO_ID, name: 'Ateliê Exemplo', type: 'business', is_default: empresarial, created_at: '2026-01-02T12:00:01Z', updated_at: agora },
    ],
    user_subscriptions: [{
      id: 'bbbbbbbb-0000-4000-8000-000000000001', user_id: USUARIO_ID, email: usuario.email, plan_id: plano, plan_name: nomeDoPlano,
      subscription_type: plano.startsWith('pessoal') ? 'personal' : 'business', status: 'active', billing_period: 'monthly', amount: 119.9, currency: 'BRL', features: {}, metadata: {},
      started_at: agora, renewed_at: agora, expires_at: dia(hoje, 25), cancelled_at: null, payment_method: 'credit_card',
      cakto_customer_id: null, cakto_subscription_id: null, created_at: agora, updated_at: agora, ...situacao,
    }],
    subscribers: [],
    // Assistente de IA: sem conversas anteriores (abre na saudação).
    ai_chat_sessions: [],
    ai_chat_messages: [],
    perfil_fiscal: empresarial && regime !== 'nenhum' ? [{
      id: 'f1000000-0000-4000-8000-000000000001', user_id: USUARIO_ID, dashboard_id: PERFIL_EMPRESA, regime,
      anexo_simples: regime === 'simples' ? 'III' : null, atividade_mei: regime === 'mei' ? 'servicos' : null, uf: 'SP', inicio_atividade: '2024-03-01',
    }] : [],
    parametros_fiscais: PARAMETROS_FISCAIS,
    contatos: empresarial ? [
      { id: 'c0000000-0000-4000-8000-000000000001', user_id: USUARIO_ID, dashboard_id: PERFIL_EMPRESA, nome: 'Maria Silva', tipo: 'cliente', documento: null, email: 'maria@exemplo.com', telefone: '5511988880000' },
      { id: 'c0000000-0000-4000-8000-000000000002', user_id: USUARIO_ID, dashboard_id: PERFIL_EMPRESA, nome: 'Papelaria Central', tipo: 'fornecedor', documento: '12.345.678/0001-90', email: null, telefone: null },
      { id: 'c0000000-0000-4000-8000-000000000003', user_id: USUARIO_ID, dashboard_id: PERFIL_EMPRESA, nome: 'Studio Aurora', tipo: 'ambos', documento: null, email: null, telefone: '5511977770000' },
    ] : [],
    // CAPTURAS_ADMIN=1 dá o papel de admin, para fotografar as telas administrativas.
    user_roles: process.env.CAPTURAS_ADMIN ? [{ user_id: USUARIO_ID, role: 'admin' }] : [],
    onboarding_data: [{
      id: 'cccccccc-0000-4000-8000-000000000001', user_id: USUARIO_ID, user_type: empresarial ? 'business' : 'personal', nome_preferido: 'Ana', revenue_range: null,
      salary_range: null, saldo_conta: 0, saldo_carteira: 0, receita_extra: 0, dividas_atuais: 0, how_did_you_know: 'indicacao',
      termos_aceitos: true, created_at: agora,
    }],
    payment_notifications: [], section_tutorials: [`${perfil}:lancamentos`, `${perfil}:dashboard`, `${perfil}:metas`, `${perfil}:relatorios`].map((n) => ({ section_name: n, user_id: USUARIO_ID })), impostos: [], metas, metas_aportes: aportes, equipe_membros,
    contas_financeiras, transferencias, transacoes_externas, receitas, despesas, categorias_personalizadas, orcamentos,
  };

  const rpcs = { ensure_user_has_subscription: null, processar_transacoes_recorrentes_usuario: null, pagar_fatura: 'dddddddd-0000-4000-8000-000000000001', registrar_aporte: '0a000000-0000-4000-8000-000000000099', registrar_retirada: '77777777-0000-4000-8000-000000000009', excluir_retirada: 2,
    get_user_profile_data: [{ email: usuario.email, telefone: '5511999990000' }] };
  const funcoes = {
    'ai-financial-insights': {
      fromCache: false,
      metrics: {},
      insights: empresarial ? [
        { tipo: 'sucesso', titulo: 'Mês no azul', descricao: 'A DRE do mês fecha com lucro. A margem está dentro do resumo.', acao: 'Reserve parte do lucro para o caixa.' },
        { tipo: 'alerta', titulo: 'Conta vencida', descricao: 'Há valor vencido a pagar.', acao: 'Quite a conta de luz.' },
        { tipo: 'dica', titulo: 'Acompanhe recebimentos', descricao: 'Há valor a receber nos próximos 30 dias.', acao: 'Confirme o prazo com o cliente.' },
      ] : [
        { tipo: 'sucesso', titulo: 'Sobrou no mês', descricao: 'As entradas pagas superam os gastos pagos.', acao: 'Guarde parte no seu objetivo.' },
        { tipo: 'alerta', titulo: 'Fatura aberta', descricao: 'Há fatura de cartão em aberto.', acao: 'Separe o valor antes do vencimento.' },
        { tipo: 'info', titulo: 'Orçamento do mês', descricao: 'Acompanhe as categorias em atenção.', acao: 'Revise os gastos da semana.' },
      ],
    },
  };
  return { tabelas, rpcs, funcoes };
}
