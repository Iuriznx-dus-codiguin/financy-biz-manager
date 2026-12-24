// Tabelas criadas pelas migrações de 2026-12-17, 2026-12-22 e 2026-12-24. Ainda não aparecem em integrations/supabase/types.ts
// (gerado pelo Lovable a partir do banco); quando aparecerem, este arquivo pode ser removido.
import type { PostgrestQueryBuilder } from '@supabase/postgrest-js';
import { supabase } from '@/integrations/supabase/client';
import type { TipoConta } from '@/shared/lib/financeiro';

export interface ContaFinanceira {
  id: string;
  user_id: string;
  dashboard_id: string;
  nome: string;
  tipo: TipoConta;
  saldo_inicial: number;
  data_saldo_inicial: string | null;
  principal: boolean;
  arquivada: boolean;
  cor: string | null;
  icone: string | null;
  limite: number | null;
  dia_fechamento: number | null;
  dia_vencimento: number | null;
  conta_pagamento_id: string | null;
}

export interface Transferencia {
  id: string;
  dashboard_id: string;
  conta_origem_id: string;
  conta_destino_id: string;
  valor: number;
  data: string;
  descricao: string | null;
  tipo: 'transferencia' | 'pagamento_fatura' | 'aporte_objetivo';
}

export interface TransacaoExterna {
  id: string;
  conta_id: string;
  provedor: string;
  id_externo: string;
  data: string;
  descricao: string;
  valor: number;
  status: 'pendente' | 'importada' | 'ignorada';
  categoria_sugerida: string | null;
}

export interface Orcamento {
  id: string;
  dashboard_id: string;
  categoria: string;
  /** '' = sem personalizada. */
  categoria_personalizada: string;
  valor_mensal: number;
}

/** Aporte (positivo) ou resgate (negativo) de um objetivo. */
export interface AporteObjetivo {
  id: string;
  meta_id: string;
  valor: number;
  data: string;
  transferencia_id: string | null;
}

type Linha = Record<string, unknown>;
type TabelaSemTipos = { Row: Linha; Insert: Linha; Update: Linha; Relationships: [] };
type EsquemaSemTipos = { Tables: Record<string, TabelaSemTipos>; Views: Record<string, never>; Functions: Record<string, never> };

export type NomeTabelaNova = 'contas_financeiras' | 'transferencias' | 'transacoes_externas' | 'conexoes_bancarias'
  | 'orcamentos' | 'metas_aportes' | 'contatos' | 'perfil_fiscal' | 'parametros_fiscais';

/** Query builder das tabelas novas; linhas e payloads são `Record<string, unknown>` (o chamador converte). */
export function tabelaNova(nome: NomeTabelaNova): PostgrestQueryBuilder<EsquemaSemTipos, TabelaSemTipos, string> {
  return (supabase.from as unknown as (n: string) => PostgrestQueryBuilder<EsquemaSemTipos, TabelaSemTipos, string>)(nome);
}

/** receitas/despesas com as colunas novas (conta_id, competencia, parcelas...) que ainda não estão em types.ts. */
export function tabelaDeLancamentos(tipo: 'receita' | 'despesa'): PostgrestQueryBuilder<EsquemaSemTipos, TabelaSemTipos, string> {
  return (supabase.from as unknown as (n: string) => PostgrestQueryBuilder<EsquemaSemTipos, TabelaSemTipos, string>)(
    tipo === 'receita' ? 'receitas' : 'despesas',
  );
}
