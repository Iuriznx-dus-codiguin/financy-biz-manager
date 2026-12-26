// Ferramentas do assistente: definição para o modelo, leitura e gravação. As regras (o que gravar, os números das
// consultas) ficam em _shared/assistente.ts; aqui só se lê o banco e se passa pelas regras.
// Tudo é filtrado por usuário e pelo dashboard já conferido (perfilDoUsuario).
import {
  ArgumentoInvalido, categoriaParaGravar, dataDoArgumento, intervaloDaConsulta, lancamentoDoAssistente,
  PERIODOS_CONSULTA, respostaDaConsulta, textoDoArgumento, TIPOS_CONSULTA, type TipoConsulta, valorDoArgumento,
} from '../_shared/assistente.ts';
import type { TipoLancamento, TipoPerfil } from '../_shared/categorias.ts';
import { contasDoPerfil, dadosParaIA, ehEstruturaAusente, personalizadasDoPerfil } from '../_shared/consultasIA.ts';
import { hojeISO, inicioDoMes } from '../_shared/datas.ts';
import { formatarBRL } from '../_shared/dinheiro.ts';
import type { SupabaseClient } from '../_shared/supabase.ts';
import { invalidarContexto } from './contexto.ts';

export interface ResultadoFerramenta {
  success: boolean;
  type?: string;
  message?: string;
  error?: string;
  id?: number;
  data?: unknown;
}

type Args = Record<string, unknown>;

// Os valores do formulário de lançamento (cartao = cartão de débito).
const FORMAS_PAGAMENTO = ['pix', 'dinheiro', 'cartao_credito', 'cartao', 'transferencia', 'boleto'];

const lancamento = (nome: string, rotulo: string, extra: [string, string]) => ({
  type: 'function',
  function: {
    name: nome,
    description: `Registrar ${rotulo} no sistema financeiro do usuário`,
    parameters: {
      type: 'object',
      properties: {
        descricao: { type: 'string', description: 'Descrição curta' },
        valor: { type: 'number', description: 'Valor em reais, positivo' },
        categoria: { type: 'string', description: 'Identificador da categoria do perfil ou nome de uma personalizada' },
        data: { type: 'string', description: 'Data AAAA-MM-DD. Omita para usar hoje; depois de hoje fica pendente.' },
        conta: { type: 'string', description: 'Nome da conta ou do cartão, como cadastrado. Omita para usar a conta principal.' },
        forma_pagamento: {
          type: 'string', enum: FORMAS_PAGAMENTO, description: 'Forma de pagamento (cartao = débito). Omita para usar a da conta.',
        },
        [extra[0]]: { type: 'string', description: extra[1] },
      },
      required: ['descricao', 'valor', 'categoria'],
      additionalProperties: false,
    },
  },
});

export const FERRAMENTAS = [
  lancamento('register_expense', 'uma nova despesa/gasto', ['fornecedor', 'Fornecedor ou estabelecimento (opcional)']),
  lancamento('register_revenue', 'uma nova receita/entrada', ['cliente', 'Nome do cliente (opcional)']),
  {
    type: 'function',
    function: {
      name: 'query_financial_data',
      description:
        'Consultar dados financeiros do perfil, com as mesmas regras das telas. Use SEMPRE que o usuário perguntar sobre valores. Inclui lançamentos feitos na plataforma e pelo WhatsApp.',
      parameters: {
        type: 'object',
        properties: {
          query_type: {
            type: 'string',
            enum: [...TIPOS_CONSULTA],
            description: "'saldo'/'contas': saldo disponível, contas e faturas dos cartões (hoje). 'a_pagar_receber': pendentes por vencimento e os mais próximos. "
              + "'receitas'/'despesas': pagos e pendentes no período. 'lucro': no pessoal, o resultado pago; no empresarial, o lucro da DRE (competência). "
              + "'por_categoria': gastos pagos por categoria. 'impostos': despesas da categoria de impostos. 'metas': objetivos. "
              + "'todas_transacoes'/'por_periodo': lista de receitas e despesas.",
          },
          periodo: { type: 'string', enum: [...PERIODOS_CONSULTA], description: "Período. 'este_mes' = o mês inteiro; 'tudo' = todo o histórico. Padrão: este mês." },
          categoria: { type: 'string', description: 'Filtrar por categoria, pelo identificador ou nome (opcional; receitas, despesas, por_categoria e listas)' },
        },
        required: ['query_type'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_transaction',
      description: 'Excluir uma receita ou despesa pelo ID',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['receita', 'despesa'] },
          id: { type: 'number', description: 'ID da transação' },
        },
        required: ['type', 'id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_transaction',
      description: 'Alterar uma receita ou despesa existente',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['receita', 'despesa'] },
          id: { type: 'number', description: 'ID da transação' },
          descricao: { type: 'string', description: 'Nova descrição (opcional)' },
          valor: { type: 'number', description: 'Novo valor (opcional)' },
          categoria: { type: 'string', description: 'Nova categoria (opcional)' },
          data: { type: 'string', description: 'Nova data AAAA-MM-DD (opcional)' },
        },
        required: ['type', 'id'],
        additionalProperties: false,
      },
    },
  },
];

export const NOMES_FERRAMENTAS = new Set(FERRAMENTAS.map((f) => f.function.name));

// ---------------------------------------------------------------- validação

function idTransacao(valor: unknown): number {
  const id = Number(valor);
  if (!Number.isSafeInteger(id) || id <= 0) throw new ArgumentoInvalido('ID de transação inválido.');
  return id;
}

function tabelaDoTipo(tipo: unknown): 'receitas' | 'despesas' {
  if (tipo === 'receita') return 'receitas';
  if (tipo === 'despesa') return 'despesas';
  throw new ArgumentoInvalido("Tipo deve ser 'receita' ou 'despesa'.");
}

// ---------------------------------------------------------------- execução

/** Perfil já conferido (perfilDoUsuario): o dashboard é sempre do usuário e o modo vem do banco. */
export interface Escopo {
  supabase: SupabaseClient;
  userId: string;
  dashboardId: string;
  modo: TipoPerfil;
}

async function registrar(escopo: Escopo, tabela: 'receitas' | 'despesas', args: Args): Promise<ResultadoFerramenta> {
  const despesa = tabela === 'despesas';
  const [contas, personalizadas] = await Promise.all([
    contasDoPerfil(escopo.supabase, escopo.userId, escopo.dashboardId),
    personalizadasDoPerfil(escopo.supabase, escopo.userId, escopo.dashboardId),
  ]);
  const pedido = lancamentoDoAssistente(args, {
    modo: escopo.modo,
    tipo: despesa ? 'despesa' : 'receita',
    hoje: hojeISO(),
    userId: escopo.userId,
    dashboardId: escopo.dashboardId,
    contas: contas.linhas,
    personalizadas: personalizadas.linhas,
  });
  // Conta não achada (ou gasto no cartão sem dizer qual, com mais de um cartão): o modelo pergunta qual usar.
  if (pedido.ok === false) return { success: false, error: pedido.erro };
  const registro = pedido.linha;

  const inserir = (linha: Record<string, unknown>) => escopo.supabase.from(tabela).insert(linha).select('id').single();
  let { data: criado, error } = await inserir(registro);
  if (error && ehEstruturaAusente(error)) {
    // Banco ainda sem as colunas de 2026-12-17 (origem, conta_id): grava como antes, na conta principal.
    const { origem: _origem, conta_id: _conta, ...basico } = registro;
    ({ data: criado, error } = await inserir(basico));
  }
  if (error || !criado) throw new Error(`Erro ao registrar ${despesa ? 'despesa' : 'receita'}: ${error?.message ?? 'sem retorno'}`);
  await invalidarContexto(escopo.supabase, escopo.userId, escopo.dashboardId);
  return {
    success: true,
    type: despesa ? 'expense_created' : 'revenue_created',
    message: `✅ ${despesa ? 'Despesa' : 'Receita'} "${registro.descricao}" de ${formatarBRL(registro.valor as number)} registrada.`,
    id: criado.id,
  };
}

// Filtro de dono e dashboard. `any` evita a instanciação profunda dos tipos do supabase-js (TS2589).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function doEscopo(consulta: any, escopo: Escopo): any {
  return consulta.eq('user_id', escopo.userId).eq('dashboard_id', escopo.dashboardId);
}

const RETIRADA_DO_SOCIO = 'É uma retirada do sócio: exclua pela tela de Lançamentos, que apaga os dois lados.';

/** true se o lançamento é um lado da retirada do sócio. Banco sem a coluna vinculo_id: não há retirada. */
async function ehRetirada(escopo: Escopo, tabela: 'receitas' | 'despesas', id: number): Promise<boolean> {
  const { data, error } = await doEscopo(escopo.supabase.from(tabela).select('vinculo_id').eq('id', id), escopo).maybeSingle();
  if (error && !ehEstruturaAusente(error)) throw new Error(`Erro ao consultar: ${error.message}`);
  return !!data?.vinculo_id;
}

async function excluir(escopo: Escopo, args: Args): Promise<ResultadoFerramenta> {
  const tabela = tabelaDoTipo(args.type);
  const id = idTransacao(args.id);
  if (await ehRetirada(escopo, tabela, id)) return { success: false, error: RETIRADA_DO_SOCIO };
  const { data: apagados, error } = await doEscopo(escopo.supabase.from(tabela).delete().eq('id', id), escopo).select('id');
  if (error) throw new Error(`Erro ao excluir: ${error.message}`);
  const rotulo = tabela === 'receitas' ? 'Receita' : 'Despesa';
  if (!apagados?.length) return { success: false, error: `${rotulo} #${id} não encontrada neste perfil.` };
  await invalidarContexto(escopo.supabase, escopo.userId, escopo.dashboardId);
  return { success: true, type: 'transaction_deleted', message: `✅ ${rotulo} #${id} excluída.` };
}

async function alterar(escopo: Escopo, args: Args): Promise<ResultadoFerramenta> {
  const tabela = tabelaDoTipo(args.type);
  const id = idTransacao(args.id);
  const campos: Record<string, unknown> = {};
  const descricao = textoDoArgumento(args.descricao, 'a descrição', 200);
  const valor = valorDoArgumento(args.valor, false);
  const categoria = textoDoArgumento(args.categoria, 'a categoria', 60);
  const novaData = dataDoArgumento(args.data);
  if (descricao) campos.descricao = descricao;
  if (valor !== undefined) campos.valor = valor;
  if (categoria) {
    // A mesma regra do registro: fora do catálogo do perfil (e das personalizadas) vira outros.
    const tipo: TipoLancamento = tabela === 'receitas' ? 'receita' : 'despesa';
    const { linhas } = await personalizadasDoPerfil(escopo.supabase, escopo.userId, escopo.dashboardId);
    Object.assign(campos, categoriaParaGravar(categoria, escopo.modo, tipo, linhas));
  }
  if (novaData) campos.data = novaData;
  if (!Object.keys(campos).length) return { success: false, error: 'Nenhum campo para atualizar.' };

  const { data: alterados, error } = await doEscopo(escopo.supabase.from(tabela).update(campos).eq('id', id), escopo).select('id');
  if (error) throw new Error(`Erro ao atualizar: ${error.message}`);
  const rotulo = tabela === 'receitas' ? 'Receita' : 'Despesa';
  if (!alterados?.length) return { success: false, error: `${rotulo} #${id} não encontrada neste perfil.` };
  await invalidarContexto(escopo.supabase, escopo.userId, escopo.dashboardId);
  return { success: true, type: 'transaction_updated', message: `✅ ${rotulo} #${id} atualizada.` };
}

async function consultar(escopo: Escopo, args: Args): Promise<ResultadoFerramenta> {
  const tipo = String(args.query_type ?? '') as TipoConsulta;
  if (!TIPOS_CONSULTA.includes(tipo)) return { success: false, error: 'Tipo de consulta não suportado' };
  const hoje = hojeISO();
  const intervalo = intervaloDaConsulta(typeof args.periodo === 'string' ? args.periodo : undefined, hoje);
  const dados = await dadosParaIA(escopo.supabase, escopo.userId, escopo.dashboardId, escopo.modo, inicioDoMes(hoje), hoje);
  const categoria = textoDoArgumento(args.categoria, 'a categoria', 60) ?? null;
  const data = respostaDaConsulta(tipo, dados, intervalo, categoria);
  return { success: true, data: dados.parcial ? { ...data, aviso: 'Alguns dados novos ainda não estão disponíveis.' } : data };
}

/** Executa uma ferramenta. Erros de validação voltam como { success: false } para o modelo explicar. */
export async function executarFerramenta(escopo: Escopo, nome: string, args: Args): Promise<ResultadoFerramenta> {
  try {
    switch (nome) {
      case 'register_expense':
        return await registrar(escopo, 'despesas', args);
      case 'register_revenue':
        return await registrar(escopo, 'receitas', args);
      case 'query_financial_data':
        return await consultar(escopo, args);
      case 'delete_transaction':
        return await excluir(escopo, args);
      case 'update_transaction':
        return await alterar(escopo, args);
      default:
        return { success: false, error: `Ferramenta desconhecida: ${nome}` };
    }
  } catch (erro) {
    if (erro instanceof ArgumentoInvalido) return { success: false, error: erro.message };
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    // Sem assinatura ativa a RLS recusa a escrita; a mensagem do banco não ajuda o usuário.
    if (/row-level security/i.test(mensagem)) return { success: false, error: 'Operação não permitida para esta conta.' };
    return { success: false, error: mensagem };
  }
}
