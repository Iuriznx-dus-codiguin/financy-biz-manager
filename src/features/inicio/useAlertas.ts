// Alertas do perfil atual: os básicos (contas e faturas) e depois os de orçamento (estourado antes de atenção).
// A mesma lista alimenta o Início e o sino.
import { useMemo } from 'react';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { paraRegraCategorizada } from '@/features/financeiro/modelo';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { ehCartao } from '@/features/contas/tipos';
import { useOrcamentos } from '@/features/orcamento/useOrcamentos';
import { alertasBasicos, alertasDeOrcamento } from '@/shared/lib/alertas';
import { nomeDaCategoria } from '@/shared/lib/categorias';
import { inicioDoMes } from '@/shared/lib/datas';
import { resumoDoOrcamento } from '@/shared/lib/orcamento';
import { estadoDosAlertas, type EstadoDosAlertas } from './estadoDosAlertas';

export function useAlertas(): EstadoDosAlertas & { carregando: boolean } {
  const { currentDashboardType: perfil } = useUserContext();
  const { hoje, contas, lancamentos, regras, carregando, erro } = useResumoFinanceiro();
  const orcamentosQ = useOrcamentos();
  const orcamentos = orcamentosQ.data;

  const basicos = useMemo(() => alertasBasicos({
    hoje,
    pendentes: regras.filter((l) => l.status === 'pendente'),
    cartoes: contas
      .filter((c) => ehCartao(c) && !c.arquivada && c.dia_fechamento != null && c.dia_vencimento != null)
      .map((c) => ({ nome: c.nome, dia_fechamento: c.dia_fechamento as number, dia_vencimento: c.dia_vencimento as number })),
  }), [hoje, regras, contas]);

  const doOrcamento = useMemo(() => {
    if (!orcamentos?.length) return [];
    const resumo = resumoDoOrcamento(orcamentos, lancamentos.map(paraRegraCategorizada), inicioDoMes(hoje));
    return alertasDeOrcamento(resumo, (i) => nomeDaCategoria(perfil, 'despesa', i.categoria, i.categoria_personalizada));
  }, [hoje, orcamentos, lancamentos, perfil]);

  return {
    ...estadoDosAlertas({ basicos, orcamento: doOrcamento, erroResumo: erro, erroOrcamento: orcamentosQ.error }),
    carregando: carregando || orcamentosQ.isLoading,
  };
}
