// RPCs criadas pelas migrações de 2026-09-27 em diante. Ainda não aparecem em integrations/supabase/types.ts
// (gerado pelo Lovable a partir do banco); quando aparecerem, este arquivo pode ser removido.
import type { PostgrestError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import type { AnexoSimples, AtividadeMei, Regime } from '@/shared/lib/fiscal';

/** Corpo de concluir_onboarding (20261222120200). Objetivo só no perfil pessoal; cartão só quando marcado. */
export type CorpoDoOnboarding = {
  user_type: 'pessoal' | 'empresarial';
  nome_preferido: string | null;
  nome_empresa: string | null;
  termos_aceitos: boolean;
  /** E.164. */
  whatsapp: string | null;
  /** Saldo de hoje da conta principal, em reais. */
  saldo_conta: number | null;
  cartao?: { nome: string; limite: number; dia_fechamento: number; dia_vencimento: number };
  meta_financeira?: string;
  valor_meta?: number;
  prazo_meta?: string;
  /** Data-alvo do objetivo (AAAA-MM-DD). */
  prazo?: string;
  /** Só no empresarial (20261224120000). */
  perfil_fiscal?: {
    regime: Regime;
    anexo_simples?: AnexoSimples | null;
    atividade_mei?: AtividadeMei | null;
    uf?: string | null;
    inicio_atividade?: string | null;
  };
};

export interface RpcsNovas {
  excluir_dashboard: { args: { p_dashboard_id: string }; retorno: null };
  apagar_meus_dados: { args: Record<string, never>; retorno: null };
  concluir_onboarding: { args: { p_dados: CorpoDoOnboarding }; retorno: { dashboard_id: string | null; ja_concluido: boolean } };
  // Migrações de 2026-12-17 (contas, cartão e importação).
  criar_compra_parcelada: {
    args: {
      p_conta_id: string; p_descricao: string; p_categoria: string; p_valor_total: number; p_parcelas: number;
      p_data: string; p_fornecedor?: string | null; p_categoria_personalizada?: string | null;
    };
    retorno: string; // grupo_parcelamento
  };
  pagar_fatura: { args: { p_cartao_id: string; p_conta_origem_id: string; p_valor: number; p_data: string }; retorno: string };
  marcar_como_pago: { args: { p_tipo: 'receita' | 'despesa'; p_id: number; p_data: string; p_conta_id?: string | null }; retorno: null };
  confirmar_importacao: {
    args: { p_itens: Json }; // [{ id, categoria, categoria_personalizada?, descricao? }]
    retorno: number; // quantidade de lançamentos criados
  };
  // Migrações de 2026-12-22 (orçamentos e objetivos).
  registrar_aporte: {
    args: { p_meta_id: string; p_valor: number; p_data: string; p_conta_origem_id?: string | null };
    retorno: string; // id do aporte
  };
  // Migrações de 2026-12-24 (folha e retirada do sócio).
  salvar_membro_folha: {
    args: {
      p_dashboard_id: string; p_id: string | null; p_nome: string; p_tipo: 'funcionario' | 'pro_labore';
      p_valor: number; p_periodicidade: 'mensal' | 'quinzenal' | 'semanal'; p_dia_pagamento: number; p_ativo: boolean;
    };
    retorno: string; // id do membro
  };
  registrar_retirada: {
    args: {
      p_empresa_id: string; p_tipo: 'pro_labore' | 'distribuicao_lucros'; p_valor: number; p_data: string;
      p_perfil_pessoal_id?: string | null; p_socio?: string | null; p_conta_empresa_id?: string | null;
      p_conta_pessoal_id?: string | null;
    };
    retorno: string; // vinculo_id
  };
  excluir_retirada: { args: { p_vinculo_id: string }; retorno: number };
}

type Chamada = (nome: string, args?: object) => PromiseLike<{ data: unknown; error: PostgrestError | null }>;

export async function rpcNova<N extends keyof RpcsNovas>(
  nome: N,
  args: RpcsNovas[N]['args'],
): Promise<{ data: RpcsNovas[N]['retorno'] | null; error: PostgrestError | null }> {
  const { data, error } = await (supabase.rpc as unknown as Chamada)(nome, args);
  return { data: (data as RpcsNovas[N]['retorno']) ?? null, error };
}
