// Regra única de assinatura (front, functions e — espelhada em SQL — `public.tem_assinatura_ativa`).
// Regras puras, sem dependências.

import { type LimitesPlano, type Plano, type Recurso, planoPorId, planoPorNomeAproximado, planoPorNomeCompleto } from './planos.ts';

/** Carência depois do vencimento, para quem não cancelou, inclusive com a renovação recusada (D-12). */
export const DIAS_DE_CARENCIA = 3;

/** Colunas de user_subscriptions que decidem o acesso. */
export interface LinhaAssinatura {
  status: string | null;
  subscription_type: string | null;
  expires_at: string | null;
  plan_id?: string | null;
  plan_name?: string | null;
  features?: unknown;
  cancelled_at?: string | null;
}

/** Colunas de subscribers (legado) que concedem o acesso de desenvolvedor. */
export interface LinhaAssinante {
  subscription_tier: string | null;
  subscribed: boolean | null;
}

export type SituacaoAssinatura =
  | 'ativa'
  | 'desenvolvedor'
  | 'pagamento_pendente'
  | 'pagamento_atrasado'
  | 'cancelada'
  | 'expirada'
  | 'sem_assinatura';

export function ehDesenvolvedor(linha: LinhaAssinatura | null, assinante?: LinhaAssinante | null): boolean {
  if (assinante?.subscription_tier === 'developer' && assinante.subscribed === true) return true;
  return linha?.subscription_type === 'developer' && linha.status === 'active';
}

/**
 * Instante em que o acesso termina: o vencimento mais a carência; com cancelamento agendado, o próprio vencimento
 * (D-11, D-12). `null` = sem data de expiração.
 */
export function acessoAte(linha: LinhaAssinatura | null): Date | null {
  if (!linha?.expires_at) return null;
  const fim = new Date(linha.expires_at);
  if (!linha.cancelled_at) fim.setTime(fim.getTime() + DIAS_DE_CARENCIA * 86_400_000);
  return fim;
}

/**
 * Assinatura ativa: desenvolvedor, ou status `active` com tipo definido e antes de `acessoAte`. A renovação recusada
 * (`past_due`) vale pelo mesmo prazo, desde que haja data de vencimento. Tipo `pending` é quem nunca pagou (o
 * cadastro grava `expires_at` = criação): sem acesso e sem carência.
 * Espelhada em SQL por `public.tem_assinatura_ativa` e pelas funções de limite de perfis.
 */
export function assinaturaAtiva(
  linha: LinhaAssinatura | null,
  assinante?: LinhaAssinante | null,
  agora: Date = new Date(),
): boolean {
  if (ehDesenvolvedor(linha, assinante)) return true;
  const statusComAcesso = linha?.status === 'active' || (linha?.status === 'past_due' && !!linha.expires_at);
  if (!linha || !statusComAcesso || !linha.subscription_type || linha.subscription_type === 'pending') return false;
  const fim = acessoAte(linha);
  return fim === null || agora.getTime() < fim.getTime();
}

/** Vencida, sem cancelamento e ainda dentro da carência: o acesso continua, com aviso. */
export function emCarencia(linha: LinhaAssinatura | null, agora: Date = new Date()): boolean {
  if (!linha?.expires_at || linha.cancelled_at || ehDesenvolvedor(linha)) return false;
  return assinaturaAtiva(linha, null, agora) && agora.getTime() >= new Date(linha.expires_at).getTime();
}

/** Até quantos dias antes do vencimento aparece "Sua assinatura renova em N dias" (D-17). */
export const DIAS_DO_AVISO_DE_RENOVACAO = 3;

export type TipoDeAviso =
  | 'nenhum'
  | 'renova_em'
  | 'aguardando_renovacao'
  | 'renovacao_recusada'
  | 'cancelamento_agendado'
  | 'sem_acesso';

/** Aviso de assinatura do banner e de /assinatura. */
export interface AvisoDaAssinatura {
  tipo: TipoDeAviso;
  /** Mostrar os planos com checkout (nova compra). */
  planos: boolean;
  /** Fim do acesso (com a carência, se houver), nos avisos que o citam. */
  acessoAte: Date | null;
  /** Dias até o vencimento, no aviso de renovação próxima. */
  dias: number | null;
}

/**
 * Qual aviso mostrar e se os planos aparecem (R-F4-16). Só o cancelamento agendado e quem está sem acesso veem os
 * planos: em carência com `active`, o vencimento é calculado pela function e a cobrança da Cakto pode só estar
 * atrasada, e uma nova compra abriria uma segunda assinatura cobrando junto. Renovação recusada (`past_due`), antes ou
 * durante a carência, pede a atualização da forma de pagamento na Cakto (D-22).
 */
export function avisoDaAssinatura(
  linha: LinhaAssinatura | null,
  assinante?: LinhaAssinante | null,
  agora: Date = new Date(),
): AvisoDaAssinatura {
  const aviso = (tipo: TipoDeAviso, extra: Partial<AvisoDaAssinatura> = {}): AvisoDaAssinatura => ({
    tipo, planos: tipo === 'cancelamento_agendado' || tipo === 'sem_acesso', acessoAte: null, dias: null, ...extra,
  });
  if (ehDesenvolvedor(linha, assinante)) return aviso('nenhum');
  if (!linha || !assinaturaAtiva(linha, assinante, agora)) return aviso('sem_acesso');
  if (linha.cancelled_at && linha.expires_at) return aviso('cancelamento_agendado', { acessoAte: acessoAte(linha) });
  if (linha.status === 'past_due') return aviso('renovacao_recusada', { acessoAte: acessoAte(linha) });
  if (emCarencia(linha, agora)) return aviso('aguardando_renovacao', { acessoAte: acessoAte(linha) });
  if (linha.expires_at) {
    const dias = Math.ceil((new Date(linha.expires_at).getTime() - agora.getTime()) / 86_400_000);
    if (dias >= 0 && dias <= DIAS_DO_AVISO_DE_RENOVACAO) return aviso('renova_em', { dias });
  }
  return aviso('nenhum');
}

/** Texto do aviso para quem tem acesso; `data` é o fim do acesso já formatado. `null` = sem aviso. */
export function textoDoAviso(aviso: AvisoDaAssinatura, data: string): string | null {
  switch (aviso.tipo) {
    case 'cancelamento_agendado':
      return `Assinatura cancelada. Seu acesso continua até ${data}.`;
    case 'renovacao_recusada':
      return `Não recebemos a renovação. Seu acesso continua até ${data}. `
        + 'Atualize a forma de pagamento na Cakto, pelo link do e-mail da compra.';
    case 'aguardando_renovacao':
      return `Aguardando a confirmação da renovação. Seu acesso continua até ${data}.`;
    case 'renova_em':
      return `Sua assinatura renova em ${aviso.dias} ${aviso.dias === 1 ? 'dia' : 'dias'}.`;
    default:
      return null;
  }
}

/**
 * Compra recusada (ex.: troca de plano com cartão recusado) não altera a assinatura de quem ainda tem acesso,
 * inclusive em carência. A renovação recusada segue o próprio caminho (`past_due`).
 */
export function recusaMantemAcesso(eventType: string, linha: LinhaAssinatura | null, agora: Date = new Date()): boolean {
  return eventType !== 'subscription_renewal_refused' && assinaturaAtiva(linha, null, agora);
}

/**
 * Status depois de um pagamento recusado que não mantém o acesso: `past_due` só na renovação de uma assinatura que
 * já foi paga (`active` ou `past_due`); o resto continua aguardando pagamento.
 */
export function statusAposRecusa(eventType: string, linha: LinhaAssinatura | null): 'past_due' | 'pending_payment' {
  const jaPagou = linha?.status === 'active' || linha?.status === 'past_due';
  return eventType === 'subscription_renewal_refused' && jaPagou ? 'past_due' : 'pending_payment';
}

export function situacaoAssinatura(
  linha: LinhaAssinatura | null,
  assinante?: LinhaAssinante | null,
  agora: Date = new Date(),
): SituacaoAssinatura {
  if (ehDesenvolvedor(linha, assinante)) return 'desenvolvedor';
  if (!linha) return 'sem_assinatura';
  if (assinaturaAtiva(linha, assinante, agora)) return 'ativa';
  switch (linha.status) {
    case 'pending_payment':
      return 'pagamento_pendente';
    case 'past_due':
      return 'pagamento_atrasado';
    case 'cancelled':
    case 'canceled':
    case 'refunded':
      return 'cancelada';
    case 'active':
      // Cancelamento agendado que chegou ao fim: é cancelada, não expirada.
      return linha.cancelled_at ? 'cancelada' : 'expirada';
    case 'expired':
      return 'expirada';
    default:
      return linha.subscription_type === 'pending' ? 'pagamento_pendente' : 'sem_assinatura';
  }
}

/**
 * Quem recebe o lembrete diário (D-13): assinatura ativa (inclusive carência e desenvolvedor) e telefone preenchido.
 */
export function destinatariosDoLembrete<P extends { id: string; telefone: string | null }>(
  perfis: P[],
  assinaturas: (LinhaAssinatura & { user_id: string })[],
  assinantes: (LinhaAssinante & { user_id: string | null })[],
  agora: Date = new Date(),
): P[] {
  const linhaDe = new Map(assinaturas.map((a) => [a.user_id, a]));
  const desenvolvedores = new Set(assinantes.filter((a) => ehDesenvolvedor(null, a)).map((a) => a.user_id));
  return perfis.filter((perfil) =>
    !!perfil.telefone?.trim()
    && (desenvolvedores.has(perfil.id) || assinaturaAtiva(linhaDe.get(perfil.id) ?? null, null, agora))
  );
}

/**
 * Plano do catálogo pelo plan_id; registros antigos sem plan_id caem para o plan_name exato (inclusive os nomes dos
 * planos antigos, que recebem os limites do equivalente) e, por fim, para as palavras do plan_name.
 */
export function planoDaAssinatura(linha: LinhaAssinatura | null): Plano | null {
  if (!linha) return null;
  return planoPorId(linha.plan_id) ?? planoPorNomeCompleto(linha.plan_name) ?? planoPorNomeAproximado(linha.plan_name);
}

function numero(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : null;
}

/**
 * Limite de dashboards (perfis/empresas). Ordem: o que o webhook gravou em `features`,
 * depois o catálogo; desenvolvedor é ilimitado (-1); sem assinatura ativa, 0.
 */
export function limiteDeDashboards(
  linha: LinhaAssinatura | null,
  assinante?: LinhaAssinante | null,
  agora: Date = new Date(),
): number {
  if (ehDesenvolvedor(linha, assinante)) return -1;
  if (!assinaturaAtiva(linha, assinante, agora)) return 0;
  const gravado = numero((linha?.features as Partial<LimitesPlano> | null)?.max_dashboards);
  if (gravado !== null && gravado !== 0) return gravado;
  return planoDaAssinatura(linha)?.limites.max_dashboards ?? 1;
}

/** Limites por tipo de perfil gravados pelo webhook (`max_perfis_pessoais`, `max_empresas`). -1 = sem limite. */
export interface LimitesDePerfis {
  pessoais: number;
  empresas: number;
}

/**
 * Limites por tipo de perfil. Desenvolvedor: sem limite; sem assinatura ativa: nenhum. `null` quando o registro é
 * antigo e não tem as chaves novas em `features`: quem chama usa o total (`limiteDeDashboards`).
 */
export function limitesDePerfis(
  linha: LinhaAssinatura | null,
  assinante?: LinhaAssinante | null,
  agora: Date = new Date(),
): LimitesDePerfis | null {
  if (ehDesenvolvedor(linha, assinante)) return { pessoais: -1, empresas: -1 };
  if (!assinaturaAtiva(linha, assinante, agora)) return { pessoais: 0, empresas: 0 };
  const features = linha?.features as Partial<LimitesPlano> | null | undefined;
  const pessoais = numero(features?.max_perfis_pessoais);
  const empresas = numero(features?.max_empresas);
  return pessoais === null || empresas === null ? null : { pessoais, empresas };
}

/**
 * true se ainda cabe outro perfil do tipo. Sem limites por tipo (registro antigo), vale o total.
 * Com limites por tipo, além da conta por tipo vale o teto do total (pessoais + empresas; -1 em qualquer
 * um = sem teto), como o gatilho validar_limite_de_dashboards. O primeiro perfil é sempre permitido.
 */
export function podeCriarPerfil(
  tipo: 'personal' | 'business',
  contagem: { pessoais: number; empresas: number },
  limites: LimitesDePerfis | null,
  limiteTotal: number,
): boolean {
  if (!limites) return podeCriarDashboard(contagem.pessoais + contagem.empresas, limiteTotal);
  const quantidade = contagem.pessoais + contagem.empresas;
  if (quantidade === 0) return true;
  const doTipo = tipo === 'business'
    ? podeCriarDashboard(contagem.empresas, limites.empresas)
    : podeCriarDashboard(contagem.pessoais, limites.pessoais);
  if (!doTipo) return false;
  if (limites.pessoais === -1 || limites.empresas === -1) return true;
  return quantidade < limites.pessoais + limites.empresas;
}

export function temRecurso(
  recurso: Recurso,
  linha: LinhaAssinatura | null,
  assinante?: LinhaAssinante | null,
  agora: Date = new Date(),
): boolean {
  if (ehDesenvolvedor(linha, assinante)) return true;
  if (!assinaturaAtiva(linha, assinante, agora)) return false;
  const plano = planoDaAssinatura(linha);
  if (plano) return plano.recursos.includes(recurso);
  // Assinatura ativa sem plano do catálogo (registro antigo): só o que vale para todos os planos.
  return false;
}

/** O que as functions exigem para um recurso do plano: assinatura ativa e recurso no plano (mesma regra da tela). */
export function recursoLiberado(
  linha: LinhaAssinatura | null,
  assinante: LinhaAssinante | null | undefined,
  recurso: Recurso,
  agora: Date = new Date(),
): boolean {
  return temRecurso(recurso, linha, assinante, agora);
}

/** true se ainda cabe outro dashboard (-1 = ilimitado). */
export function podeCriarDashboard(quantidadeAtual: number, limite: number): boolean {
  return limite === -1 || quantidadeAtual < limite;
}
