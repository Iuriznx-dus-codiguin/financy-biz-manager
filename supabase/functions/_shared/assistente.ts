// Regras do assistente in-app (function ai-agent): o que ele grava e o que responde às consultas, pelas mesmas
// regras das telas. Pura e testada em assistente.test.ts; o front reexporta formaPagamentoPadrao em
// src/features/financeiro/modelo.ts.
import {
  type CategoriaPersonalizada, categoriasDo, type TipoLancamento, type TipoPerfil,
} from './categorias.ts';
import { normalizarNome } from './contatos.ts';
import { type DataISO, ehDataISO } from './datas.ts';
import { arredondarReais, interpretarValor } from './dinheiro.ts';
import type { TipoConta } from './financeiro.ts';

// ---------------------------------------------------------------- validação dos argumentos do modelo

/** Argumento recusado: a mensagem volta ao modelo, que a explica ao usuário. */
export class ArgumentoInvalido extends Error {}

export function textoDoArgumento(valor: unknown, campo: string, maximo: number, obrigatorio = false): string | undefined {
  if (valor === undefined || valor === null || valor === '') {
    if (obrigatorio) throw new ArgumentoInvalido(`Informe ${campo}.`);
    return undefined;
  }
  if (typeof valor !== 'string' && typeof valor !== 'number') throw new ArgumentoInvalido(`${campo} inválido.`);
  const limpo = String(valor).trim().slice(0, maximo);
  if (!limpo && obrigatorio) throw new ArgumentoInvalido(`Informe ${campo}.`);
  return limpo || undefined;
}

/** Positivo até 1 bilhão, arredondado ao centavo. */
export function valorDoArgumento(valor: unknown, obrigatorio = true): number | undefined {
  if ((valor === undefined || valor === null || valor === '') && !obrigatorio) return undefined;
  const numero = interpretarValor(valor);
  if (numero === null || numero <= 0 || numero > 1_000_000_000) {
    throw new ArgumentoInvalido('O valor precisa ser um número positivo.');
  }
  return arredondarReais(numero);
}

export function dataDoArgumento(valor: unknown, padrao?: DataISO): DataISO | undefined {
  if (valor === undefined || valor === null || valor === '') return padrao;
  if (!ehDataISO(valor)) throw new ArgumentoInvalido('Data inválida. Use o formato AAAA-MM-DD.');
  return valor;
}

// ---------------------------------------------------------------- registro

/** Cartão → cartão de crédito, dinheiro → dinheiro, o resto (ou sem conta) → pix. */
export function formaPagamentoPadrao(conta: { tipo: TipoConta } | null): string {
  if (conta?.tipo === 'cartao_credito') return 'cartao_credito';
  if (conta?.tipo === 'dinheiro') return 'dinheiro';
  return 'pix';
}

/**
 * Slug do catálogo do perfil e do tipo; senão o nome do catálogo; senão uma personalizada do tipo (ou 'ambos'),
 * gravada como o formulário grava (`outros` + o nome dela); senão `outros`.
 */
export function categoriaParaGravar(
  texto: string | undefined,
  modo: TipoPerfil,
  tipo: TipoLancamento,
  personalizadas: CategoriaPersonalizada[],
): { categoria: string; categoria_personalizada: string | null } {
  const alvo = normalizarNome(texto ?? '');
  const catalogo = categoriasDo(modo, tipo);
  const doCatalogo = catalogo.find((c) => c.slug === alvo) ?? catalogo.find((c) => normalizarNome(c.nome) === alvo);
  if (alvo && doCatalogo) return { categoria: doCatalogo.slug, categoria_personalizada: null };
  const mesmoNome = (p: CategoriaPersonalizada) => normalizarNome(p.nome) === alvo;
  const personalizada = personalizadas.find((p) => p.tipo === tipo && mesmoNome(p))
    ?? personalizadas.find((p) => p.tipo === 'ambos' && mesmoNome(p));
  return { categoria: 'outros', categoria_personalizada: alvo && personalizada ? personalizada.nome : null };
}

export interface ContaDoRegistro {
  id: string;
  nome: string;
  tipo: TipoConta;
  arquivada?: boolean;
}

/**
 * Conta não arquivada pelo nome (sem acento nem caixa): primeiro a igual, depois a única que contém o texto.
 * Ambígua ou ausente, devolve o erro com as contas do perfil para o modelo perguntar qual usar.
 */
export function contaPeloNome(
  nome: string, contas: ContaDoRegistro[],
): { ok: true; id: string; tipo: TipoConta } | { ok: false; erro: string } {
  const ativas = contas.filter((c) => !c.arquivada);
  const alvo = normalizarNome(nome);
  const iguais = ativas.filter((c) => normalizarNome(c.nome) === alvo);
  const candidatas = iguais.length ? iguais : ativas.filter((c) => alvo && normalizarNome(c.nome).includes(alvo));
  if (candidatas.length === 1) return { ok: true, id: candidatas[0].id, tipo: candidatas[0].tipo };
  const nomes = ativas.map((c) => c.nome).join(', ') || '—';
  return { ok: false, erro: `Não achei a conta "${nome.trim()}". Contas deste perfil: ${nomes}.` };
}

export interface ContextoDoRegistro {
  modo: TipoPerfil;
  tipo: TipoLancamento;
  hoje: DataISO;
  userId: string;
  dashboardId: string;
  contas: ContaDoRegistro[];
  personalizadas: CategoriaPersonalizada[];
}

/**
 * Linha de receita ou despesa pedida ao assistente, com origem `assistente`. Sem conta, `conta_id` não vai e o
 * gatilho do banco usa a principal. No cartão é sempre paga (spec §5.3); fora dele, data depois de hoje é pendente.
 */
export function lancamentoDoAssistente(
  args: Record<string, unknown>, ctx: ContextoDoRegistro,
): { ok: true; linha: Record<string, unknown> } | { ok: false; erro: string } {
  try {
    const despesa = ctx.tipo === 'despesa';
    const descricao = textoDoArgumento(args.descricao, 'a descrição', 200, true);
    const valor = valorDoArgumento(args.valor);
    const data = dataDoArgumento(args.data, ctx.hoje) as DataISO;
    const nomeDaConta = textoDoArgumento(args.conta, 'a conta', 120);
    let conta: { id: string; tipo: TipoConta } | null = null;
    if (nomeDaConta) {
      const achada = contaPeloNome(nomeDaConta, ctx.contas);
      // `=== false`: o tsconfig do front (strict desligado) não estreita a união com `!achada.ok`.
      if (achada.ok === false) return achada;
      conta = achada;
    }
    const pendente = conta?.tipo !== 'cartao_credito' && data > ctx.hoje;
    const linha: Record<string, unknown> = {
      user_id: ctx.userId,
      dashboard_id: ctx.dashboardId,
      descricao,
      valor,
      ...categoriaParaGravar(textoDoArgumento(args.categoria, 'a categoria', 60), ctx.modo, ctx.tipo, ctx.personalizadas),
      data,
      status: pendente ? 'pendente' : 'paga',
      forma_pagamento: textoDoArgumento(args.forma_pagamento, 'a forma de pagamento', 40) ?? formaPagamentoPadrao(conta),
      origem: 'assistente',
    };
    if (conta) linha.conta_id = conta.id;
    const contraparte = textoDoArgumento(
      despesa ? args.fornecedor : args.cliente, despesa ? 'o fornecedor' : 'o cliente', 120,
    );
    if (contraparte) linha[despesa ? 'fornecedor' : 'cliente'] = contraparte;
    return { ok: true, linha };
  } catch (erro) {
    if (erro instanceof ArgumentoInvalido) return { ok: false, erro: erro.message };
    throw erro;
  }
}
