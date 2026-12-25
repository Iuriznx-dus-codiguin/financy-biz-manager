// Ferramentas do assistente: definição para o modelo, validação dos argumentos e execução.
// Tudo é filtrado por usuário e, quando informado, pelo dashboard (antes, excluir/alterar ignorava o
// dashboard e aceitava valores negativos, datas inválidas e textos sem limite).
import {
  ArgumentoInvalido, categoriaParaGravar, dataDoArgumento, lancamentoDoAssistente, textoDoArgumento, valorDoArgumento,
} from '../_shared/assistente.ts';
import type { TipoLancamento, TipoPerfil } from '../_shared/categorias.ts';
import { lancamentosDoPeriodo } from '../_shared/consultas.ts';
import { contasDoPerfil, ehEstruturaAusente, personalizadasDoPerfil } from '../_shared/consultasIA.ts';
import { hojeISO } from '../_shared/datas.ts';
import { arredondarReais, formatarBRL, somarReais } from '../_shared/dinheiro.ts';
import { semConvertidos } from '../_shared/impostos.ts';
import type { SupabaseClient } from '../_shared/supabase.ts';
import { invalidarContexto } from './contexto.ts';
import { intervaloDoPeriodo, PERIODOS } from './periodos.ts';

export interface ResultadoFerramenta {
  success: boolean;
  type?: string;
  message?: string;
  error?: string;
  id?: number;
  data?: unknown;
}

type Args = Record<string, unknown>;
type Linha = Record<string, unknown> & { id: number; valor: number; categoria: string; data: string; descricao: string };

// Os valores do formulário de lançamento (cartao = cartão de débito).
const FORMAS_PAGAMENTO = ['pix', 'dinheiro', 'cartao_credito', 'cartao', 'transferencia', 'boleto'];
const TIPOS_CONSULTA = ['receitas', 'despesas', 'lucro', 'saldo', 'por_categoria', 'por_periodo', 'impostos', 'metas', 'todas_transacoes'];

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
        categoria: { type: 'string', description: 'Categoria' },
        data: { type: 'string', description: 'Data AAAA-MM-DD. Omita para usar hoje.' },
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
        'Consultar dados financeiros do usuário (receitas, despesas, lucro, saldo, impostos, metas). Use SEMPRE que o usuário perguntar sobre valores. Inclui lançamentos feitos na plataforma e pelo WhatsApp.',
      parameters: {
        type: 'object',
        properties: {
          query_type: { type: 'string', enum: TIPOS_CONSULTA, description: "Tipo de consulta. 'todas_transacoes' lista receitas e despesas juntas." },
          periodo: { type: 'string', enum: [...PERIODOS], description: "Período. 'tudo' = todo o histórico." },
          categoria: { type: 'string', description: 'Filtrar por categoria (opcional)' },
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
  // Conta não achada: o modelo pergunta qual usar, com as contas do perfil.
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

async function excluir(escopo: Escopo, args: Args): Promise<ResultadoFerramenta> {
  const tabela = tabelaDoTipo(args.type);
  const id = idTransacao(args.id);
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

function somaPorCategoria(linhas: Linha[]): Record<string, number> {
  const grupos: Record<string, number[]> = {};
  for (const l of linhas) (grupos[l.categoria ?? 'outros'] ??= []).push(Number(l.valor));
  return Object.fromEntries(Object.entries(grupos).map(([c, v]) => [c, somarReais(v)]));
}

const resumo = (l: Linha, tipo?: string) => ({
  id: l.id, data: l.data, descricao: l.descricao, categoria: l.categoria, valor: Number(l.valor), ...(tipo ? { tipo } : {}),
});

async function consultar(escopo: Escopo, args: Args): Promise<ResultadoFerramenta> {
  const tipo = String(args.query_type ?? '');
  if (!TIPOS_CONSULTA.includes(tipo)) return { success: false, error: 'Tipo de consulta não suportado' };
  const { inicio, fim } = intervaloDoPeriodo(typeof args.periodo === 'string' ? args.periodo : undefined);
  const periodo = `${inicio} a ${fim}`;

  if (tipo === 'impostos') {
    const { data: linhas, error } = await doEscopo(escopo.supabase.from('impostos').select('*'), escopo)
      .gte('vencimento', inicio).lte('vencimento', fim).order('vencimento', { ascending: true }).limit(200);
    if (error) throw new Error(`Erro ao consultar impostos: ${error.message}`);
    const impostos = semConvertidos((linhas ?? []) as Record<string, unknown>[]);
    // Percentuais incidem sobre receitas e não somam como valor em reais.
    const fixos = impostos.filter((i) => (i.valor_tipo ?? 'fixo') !== 'porcentagem');
    return {
      success: true,
      data: {
        total_pago: somarReais(fixos.filter((i) => i.pago).map((i) => Number(i.valor))),
        total_pendente: somarReais(fixos.filter((i) => !i.pago).map((i) => Number(i.valor))),
        count: impostos.length,
        periodo,
        impostos: impostos.map((i: Record<string, unknown>) => ({
          descricao: i.descricao, tipo: i.tipo, valor: Number(i.valor), valor_tipo: i.valor_tipo ?? 'fixo',
          vencimento: i.vencimento, pago: i.pago,
        })),
      },
    };
  }

  if (tipo === 'metas') {
    const { data: linhas, error } = await doEscopo(escopo.supabase.from('metas').select('titulo, valor_meta, valor_atual, progresso, prazo, status'), escopo).limit(50);
    if (error) throw new Error(`Erro ao consultar metas: ${error.message}`);
    return {
      success: true,
      data: { metas: ((linhas ?? []) as Record<string, unknown>[]).map((m) => ({ ...m, valor_meta: Number(m.valor_meta), valor_atual: Number(m.valor_atual) })) },
    };
  }

  const filtro = {
    userId: escopo.userId,
    dashboardId: escopo.dashboardId,
    inicio,
    fim,
    categoria: textoDoArgumento(args.categoria, 'a categoria', 60) ?? null,
  };
  const colunas = 'id, data, descricao, categoria, valor';
  const [receitas, despesas] = await Promise.all([
    lancamentosDoPeriodo<Linha>(escopo.supabase, 'receitas', colunas, filtro),
    lancamentosDoPeriodo<Linha>(escopo.supabase, 'despesas', colunas, filtro),
  ]);
  const totalReceitas = somarReais(receitas.map((r) => r.valor));
  const totalDespesas = somarReais(despesas.map((d) => d.valor));
  const totais = { total_receitas: totalReceitas, total_despesas: totalDespesas, lucro: arredondarReais(totalReceitas - totalDespesas), periodo };

  if (['receitas', 'despesas', 'lucro', 'saldo'].includes(tipo)) return { success: true, data: totais };
  if (tipo === 'por_categoria') {
    return {
      success: true,
      data: { ...totais, receitas_por_categoria: somaPorCategoria(receitas), despesas_por_categoria: somaPorCategoria(despesas) },
    };
  }
  if (tipo === 'todas_transacoes') {
    return {
      success: true,
      data: {
        ...totais,
        receitas: receitas.slice(0, 20).map((r) => resumo(r, 'receita')),
        despesas: despesas.slice(0, 20).map((d) => resumo(d, 'despesa')),
        num_receitas: receitas.length,
        num_despesas: despesas.length,
      },
    };
  }
  return {
    success: true,
    data: {
      ...totais,
      num_receitas: receitas.length,
      num_despesas: despesas.length,
      ultimas_receitas: receitas.slice(0, 10).map((r) => resumo(r)),
      ultimas_despesas: despesas.slice(0, 10).map((d) => resumo(d)),
    },
  };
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
