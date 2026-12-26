// Hook único de assinatura: situação, plano do catálogo, recursos e limites.
// Substitui useSubscription, useUserSubscription, useFeatureAccess e subscriptionHelpers, que aplicavam
// regras diferentes entre si (AUDITORIA A-05, A-08).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { useAuth } from '@/features/auth/useAuth';
import { logger } from '@/shared/lib/logger';
import {
  acessoAte,
  assinaturaAtiva,
  type AvisoDaAssinatura,
  avisoDaAssinatura,
  emCarencia,
  ehDesenvolvedor,
  limiteDeDashboards,
  limitesDePerfis,
  type LimitesDePerfis,
  type LinhaAssinante,
  nomeComercial,
  type Plano,
  planoDaAssinatura,
  type Recurso,
  situacaoAssinatura,
  type SituacaoAssinatura,
  temRecurso,
} from './regras';

export type RegistroAssinatura = Tables<'user_subscriptions'>;

export const CHAVE_ASSINATURA = 'assinatura';

interface DadosAssinatura {
  linha: RegistroAssinatura | null;
  assinante: LinhaAssinante | null;
}

async function buscarAssinatura(userId: string): Promise<DadosAssinatura> {
  const [assinatura, assinante] = await Promise.all([
    supabase.from('user_subscriptions').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('subscribers').select('subscription_tier, subscribed').eq('user_id', userId).maybeSingle(),
  ]);
  if (assinatura.error) throw assinatura.error;

  let linha = assinatura.data;
  if (!linha) {
    // Conta antiga sem registro: cria o registro pendente (sem acesso) e lê de novo.
    const { error } = await supabase.rpc('ensure_user_has_subscription', { p_user_id: userId });
    if (error) logger.warn('Não foi possível criar o registro de assinatura pendente:', error.message);
    const novo = await supabase.from('user_subscriptions').select('*').eq('user_id', userId).maybeSingle();
    if (novo.error) throw novo.error;
    linha = novo.data;
  }
  return { linha, assinante: assinante.data ?? null };
}

export interface EstadoAssinatura {
  assinatura: RegistroAssinatura | null;
  plano: Plano | null;
  /** Nome comercial com período ("Pessoal Plus (mensal)"), "Desenvolvedor" ou o plan_name gravado. */
  nomePlano: string | null;
  situacao: SituacaoAssinatura;
  /** Acesso liberado (assinatura ativa ou desenvolvedor). */
  ativa: boolean;
  /** Usuário logado sem acesso: só Assinatura, Configurações, Ajuda e Suporte. */
  bloqueada: boolean;
  desenvolvedor: boolean;
  /** Venceu sem renovação e ainda está nos 3 dias de carência (acesso completo). */
  emCarencia: boolean;
  /** Cancelada, com acesso até o fim do período pago. */
  cancelamentoAgendado: boolean;
  /** Quando o acesso termina (com a carência, se não houver cancelamento); null = sem data. */
  acessoAte: Date | null;
  /** Aviso do banner e de /assinatura, e se os planos aparecem (R-F4-16). */
  aviso: AvisoDaAssinatura;
  pagamentoPendente: boolean;
  /** Total de perfis/empresas permitidos (-1 = sem limite, 0 = sem assinatura ativa). */
  limiteDashboards: number;
  /** Limites por tipo (-1 = sem limite); null em registro antigo, que só tem o total (`limiteDashboards`). */
  limitesPerfis: LimitesDePerfis | null;
  /** Plano com ao menos uma empresa (ou desenvolvedor): pode criar dashboards do tipo empresa. */
  podeCriarEmpresa: boolean;
  diasParaExpirar: number | null;
  temRecurso: (recurso: Recurso) => boolean;
  carregando: boolean;
  erro: string | null;
  recarregar: () => Promise<unknown>;
}

export function useAssinatura(): EstadoAssinatura {
  const { user } = useAuth();
  const consulta = useQuery({
    queryKey: [CHAVE_ASSINATURA, user?.id],
    queryFn: () => buscarAssinatura(user!.id),
    enabled: !!user,
    staleTime: 60_000,
  });

  const { data, isLoading, error, refetch } = consulta;

  return useMemo(() => {
    const linha = data?.linha ?? null;
    const assinante = data?.assinante ?? null;
    const agora = new Date();
    const desenvolvedor = ehDesenvolvedor(linha, assinante);
    const ativa = assinaturaAtiva(linha, assinante, agora);
    const situacao = situacaoAssinatura(linha, assinante, agora);
    const plano = planoDaAssinatura(linha);
    const limitesPerfis = limitesDePerfis(linha, assinante, agora);
    const expira = linha?.expires_at ? new Date(linha.expires_at).getTime() : null;

    return {
      assinatura: linha,
      plano,
      nomePlano: desenvolvedor ? 'Desenvolvedor' : plano ? nomeComercial(plano) : linha?.plan_name || null,
      situacao,
      ativa,
      bloqueada: !!user && !ativa,
      desenvolvedor,
      emCarencia: !desenvolvedor && emCarencia(linha, agora),
      cancelamentoAgendado: !desenvolvedor && ativa && !!linha?.cancelled_at && !!linha.expires_at,
      acessoAte: desenvolvedor ? null : acessoAte(linha),
      aviso: avisoDaAssinatura(linha, assinante, agora),
      pagamentoPendente: situacao === 'pagamento_pendente',
      limiteDashboards: limiteDeDashboards(linha, assinante, agora),
      limitesPerfis,
      podeCriarEmpresa:
        desenvolvedor ||
        (ativa &&
          (limitesPerfis
            ? limitesPerfis.empresas !== 0
            : plano ? plano.tipo === 'business' : linha?.subscription_type === 'business')),
      diasParaExpirar: expira === null || desenvolvedor ? null : Math.ceil((expira - agora.getTime()) / 86_400_000),
      temRecurso: (recurso: Recurso) => temRecurso(recurso, linha, assinante, agora),
      carregando: !!user && isLoading,
      erro: error ? 'Erro ao carregar dados da assinatura' : null,
      recarregar: refetch,
    };
  }, [data, isLoading, error, refetch, user]);
}

/** Recarrega a assinatura em todas as telas (após pagamento confirmado, por exemplo). */
export function useAtualizarAssinatura() {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: [CHAVE_ASSINATURA] }), [queryClient]);
}
