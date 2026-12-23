// RPCs criadas pelas migrações de 2026-09-27 em diante. Ainda não aparecem em integrations/supabase/types.ts
// (gerado pelo Lovable a partir do banco); quando aparecerem, este arquivo pode ser removido.
import type { PostgrestError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';

interface RpcsNovas {
  excluir_dashboard: { args: { p_dashboard_id: string }; retorno: null };
  apagar_meus_dados: { args: Record<string, never>; retorno: null };
  concluir_onboarding: { args: { p_dados: Json }; retorno: { dashboard_id: string | null; ja_concluido: boolean } };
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
}

type Chamada = (nome: string, args?: object) => PromiseLike<{ data: unknown; error: PostgrestError | null }>;

export async function rpcNova<N extends keyof RpcsNovas>(
  nome: N,
  args: RpcsNovas[N]['args'],
): Promise<{ data: RpcsNovas[N]['retorno'] | null; error: PostgrestError | null }> {
  const { data, error } = await (supabase.rpc as unknown as Chamada)(nome, args);
  return { data: (data as RpcsNovas[N]['retorno']) ?? null, error };
}
