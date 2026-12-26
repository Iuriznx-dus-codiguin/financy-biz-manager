// O que cada tela faz hoje, por modo. Fonte única para os textos que explicam o produto (suporte, Central de Ajuda e
// tour). Os ids são os de src/app/rotas.ts; o teste confere a ordem e os nomes contra os menus. Regras puras.
import { DIAS_DE_CARENCIA } from './assinatura.ts';
import { formatarBRL } from './dinheiro.ts';
import { familiasComRecurso, listaEmPortugues, resumoDosPlanos } from './planos.ts';

type ModoDoProduto = 'personal' | 'business';

export interface SecaoDoProduto {
  id: string;
  nome: string;
  nomePessoal?: string;
  modos: ModoDoProduto[];
  resumo: string;
}

const PESSOAL: ModoDoProduto[] = ['personal'];
const EMPRESARIAL: ModoDoProduto[] = ['business'];
const OS_DOIS: ModoDoProduto[] = ['personal', 'business'];

const comRecurso = (recurso: Parameters<typeof familiasComRecurso>[0]) => listaEmPortugues(familiasComRecurso(recurso));
const RESUMO_COM_IA = `No fim da tela, o Resumo do mês com IA, nos planos ${comRecurso('ia_avancada')}.`;

const LANCAMENTOS = 'Entradas e gastos na mesma lista, com filtros, contas a receber e a pagar, marcar como pago, parcelas e recorrências '
  + '(geradas todo dia ou pelo botão "Processar agora").';

/** Na ordem dos menus: filtrar por modo dá a ordem do menu daquele modo, seguida do grupo "Conta". */
export const SECOES_DO_PRODUTO: readonly SecaoDoProduto[] = [
  // Início e Lançamentos têm uma entrada por modo, para nenhum citar tela ou ação do outro.
  {
    id: 'painel', nome: 'Início', modos: PESSOAL,
    resumo: 'Lançamento rápido, saldo em contas, faturas, quanto sobrou no mês, orçamento, próximas contas, cartões, objetivos e alertas. '
      + RESUMO_COM_IA,
  },
  {
    id: 'painel', nome: 'Início', modos: EMPRESARIAL,
    resumo: 'Lançamento rápido, saldo em caixa, a receber e a pagar, lucro da DRE, fluxo projetado, vencimentos, impostos, alertas e cartões. '
      + RESUMO_COM_IA,
  },
  {
    id: 'lancamentos', nome: 'Lançamentos', modos: PESSOAL,
    resumo: `${LANCAMENTOS} Permite importar e exportar planilhas.`,
  },
  {
    id: 'lancamentos', nome: 'Lançamentos', modos: EMPRESARIAL,
    resumo: `${LANCAMENTOS} Permite importar e exportar planilhas e registrar a retirada do sócio.`,
  },
  {
    id: 'contas', nome: 'Contas e cartões', modos: OS_DOIS,
    resumo: 'Saldos das contas e faturas dos cartões, com transferir entre contas e pagar fatura. '
      + 'Permite importar o extrato do banco (OFX, CSV ou planilha) e revisar antes de virar lançamento.',
  },
  {
    id: 'orcamento', nome: 'Orçamento', modos: PESSOAL,
    resumo: 'Limite mensal de gasto por categoria, com avisos em 80% e 100%. '
      + 'Sugere limites pela média de 3 meses ou pelos gastos do mês passado.',
  },
  {
    id: 'metas', nome: 'Metas', nomePessoal: 'Objetivos', modos: PESSOAL,
    resumo: 'Objetivos com valor e prazo, quanto guardar por mês e o progresso. '
      + 'Permite registrar aportes e resgates e ver o histórico.',
  },
  {
    id: 'relatorios', nome: 'Relatórios', modos: PESSOAL,
    resumo: 'Gastos por categoria, entradas × gastos e orçado × realizado. '
      + 'Os números podem ser exportados.',
  },
  {
    id: 'fluxo-caixa', nome: 'Fluxo de caixa', modos: EMPRESARIAL,
    resumo: 'Fluxo diário e mensal, com o realizado e o previsto, e projeção de 30, 60 e 90 dias. '
      + 'Permite filtrar por conta e exportar em planilha ou PDF.',
  },
  {
    id: 'dre', nome: 'DRE', modos: EMPRESARIAL,
    resumo: 'DRE gerencial por competência, com comparação entre meses, margem, lucro e ponto de equilíbrio. '
      + `O pacote do contador (planilha do mês e PDF da DRE) está nos planos ${comRecurso('exportacao_contador')}.`,
  },
  {
    id: 'impostos', nome: 'Impostos', modos: EMPRESARIAL,
    resumo: 'Perfil fiscal da empresa, calendário, DAS, teto do MEI, Fator R e simulador da reforma, conforme o regime. '
      + 'Os valores são sempre estimativas, a confirmar com o contador.',
  },
  {
    id: 'cadastros', nome: 'Cadastros', modos: EMPRESARIAL,
    resumo: 'Clientes e fornecedores, com quem deve à empresa e a quem ela deve. '
      + 'A Folha reúne as pessoas pagas pela empresa e cria a conta a pagar recorrente de cada uma.',
  },
  {
    id: 'agentes-ia', nome: 'Assistente de IA', modos: OS_DOIS,
    resumo: 'Perguntas sobre as finanças do perfil atual, respondidas em conversa. '
      + 'Também registra lançamentos a partir de uma mensagem.',
  },
  {
    id: 'assinatura', nome: 'Assinatura', modos: OS_DOIS,
    resumo: 'Planos, contratação pelo checkout seguro da Cakto e situação da assinatura. '
      + 'O acesso é liberado assim que o pagamento é confirmado.',
  },
  {
    id: 'configuracoes', nome: 'Configurações', modos: OS_DOIS,
    resumo: 'Nome, e-mail, telefone (formato +55), senha, tema claro ou escuro e perfis ou empresas, conforme o plano. '
      + 'Também reúne as categorias personalizadas (as que têm lançamentos não podem ser removidas).',
  },
  {
    id: 'ajuda', nome: 'Central de Ajuda', modos: OS_DOIS,
    resumo: 'Guias, tutoriais interativos e perguntas frequentes.',
  },
  {
    id: 'suporte', nome: 'Suporte', modos: OS_DOIS,
    resumo: 'Chat de suporte para dúvidas e códigos de erro, com encaminhamento para atendimento humano.',
  },
];

/** Seções do menu do modo (e do grupo "Conta"), na ordem do menu e com o nome usado naquele modo. */
export function secoesDoModo(modo: ModoDoProduto): { id: string; nome: string; resumo: string }[] {
  return SECOES_DO_PRODUTO.filter((s) => s.modos.includes(modo)).map((s) => ({
    id: s.id, nome: modo === 'personal' && s.nomePessoal ? s.nomePessoal : s.nome, resumo: s.resumo,
  }));
}

const CONTA = ['assinatura', 'configuracoes', 'ajuda', 'suporte'];

const linhas = (secoes: { nome: string; resumo: string }[]) => secoes.map((s) => `- ${s.nome}: ${s.resumo}`).join('\n');

/** Texto sobre o produto para o assistente de suporte: telas por modo, o que vale para todos e a assinatura. */
export function visaoGeralDoProduto(): string {
  const doModo = (modo: ModoDoProduto) => linhas(secoesDoModo(modo).filter((s) => !CONTA.includes(s.id)));
  return `Financy é uma plataforma brasileira de gestão financeira pessoal e empresarial.

Modo pessoal
${doModo('personal')}

Modo empresarial
${doModo('business')}

Em todos os modos
- Lançamento rápido por texto ou foto do comprovante.
- WhatsApp: lance por texto, áudio ou foto.
- Alertas no sino.
- Troca de perfil ou empresa no topo do Início.
${linhas(secoesDoModo('personal').filter((s) => CONTA.includes(s.id)))}

ASSINATURA (Cakto)
Não existe plano gratuito nem teste grátis. Sem assinatura ativa o usuário acessa apenas Assinatura, Configurações, Ajuda e Suporte.
Planos:
${resumoDosPlanos(formatarBRL)}
A assinatura é feita pela página Assinatura (checkout seguro da Cakto); o acesso é liberado assim que o pagamento é confirmado.
Cancelamento: o acesso continua até o fim do período já pago (estorno e chargeback encerram o acesso na hora).
Renovação: se a cobrança não chegar no vencimento, o acesso continua por mais ${DIAS_DE_CARENCIA} dias de carência, com um aviso na tela. Se a renovação foi recusada, atualize a forma de pagamento na Cakto, pelo link do e-mail da compra.
Atendimento humano: pelo WhatsApp, das 8h às 18h, ou pelo encaminhamento deste chat.
Não invente funcionalidades, preços ou prazos que não estejam neste texto.
`;
}
