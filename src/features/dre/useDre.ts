// DRE do perfil atual, sobre o mesmo cache de lançamentos de Início e Contas, mais as categorias personalizadas.
import { useMemo } from 'react';
import { useCategoriasPersonalizadas, type CategoriaPersonalizada } from '@/features/categorias/useCategoriasPersonalizadas';
import { paraLancamentoDre, type Lancamento } from '@/features/financeiro/modelo';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { dreDosMeses, type DreMes } from '@/shared/lib/dre';
import type { ContaFinanceira, Transferencia } from '@/shared/lib/tabelasNovas';

export function useDre(ultimaCompetencia: string, meses: number): {
  meses: DreMes[];
  lancamentos: Lancamento[];
  personalizadas: CategoriaPersonalizada[];
  contas: ContaFinanceira[];
  transferencias: Transferencia[];
  hoje: string;
  carregando: boolean;
  erro: Error | null;
  tentarNovamente: () => void;
  /** Relê as categorias (uma nova pode ter sido criada no formulário de lançamento). */
  atualizarCategorias: () => void;
} {
  const { lancamentos, contas, transferencias, hoje, carregando, erro, tentarNovamente } = useResumoFinanceiro();
  const { categorias, loading, erro: erroDasCategorias, refetch } = useCategoriasPersonalizadas();
  const dre = useMemo(
    () => dreDosMeses(lancamentos.map(paraLancamentoDre), ultimaCompetencia, meses, categorias),
    [lancamentos, ultimaCompetencia, meses, categorias],
  );
  return {
    meses: dre,
    lancamentos,
    personalizadas: categorias,
    contas,
    transferencias,
    hoje,
    carregando: carregando || loading,
    erro: erro ?? erroDasCategorias,
    tentarNovamente: () => { tentarNovamente(); void refetch(); },
    atualizarCategorias: () => { void refetch(true); },
  };
}
