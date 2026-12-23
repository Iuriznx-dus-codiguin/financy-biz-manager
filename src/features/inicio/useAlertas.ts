// Alertas do perfil atual: os básicos (contas e faturas) e depois os de orçamento (estourado antes de atenção).
// A mesma lista alimenta o Início e o sino.
import { useMemo } from 'react';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { paraRegraCategorizada } from '@/features/financeiro/modelo';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { ehCartao } from '@/features/contas/tipos';
import { useOrcamentos } from '@/features/orcamento/useOrcamentos';
import { alertasBasicos, alertasDeOrcamento, type Alerta } from '@/shared/lib/alertas';
import { nomeDaCategoria } from '@/shared/lib/categorias';
import { inicioDoMes } from '@/shared/lib/datas';
import { resumoDoOrcamento } from '@/shared/lib/orcamento';

export function useAlertas(): { alertas: Alerta[]; carregando: boolean; erro: boolean } {
  const { currentDashboardType: perfil } = useUserContext();
  const { hoje, contas, lancamentos, regras, carregando, erro } = useResumoFinanceiro();
  const orcamentosQ = useOrcamentos();
  const orcamentos = orcamentosQ.data;

  const alertas = useMemo(() => {
    const basicos = alertasBasicos({
      hoje,
      pendentes: regras.filter((l) => l.status === 'pendente'),
      cartoes: contas
        .filter((c) => ehCartao(c) && !c.arquivada && c.dia_fechamento != null && c.dia_vencimento != null)
        .map((c) => ({ nome: c.nome, dia_fechamento: c.dia_fechamento as number, dia_vencimento: c.dia_vencimento as number })),
    });
    // Sem a leitura dos orçamentos (erro ou migração pendente), ficam só os básicos.
    if (!orcamentos?.length) return basicos;
    const resumo = resumoDoOrcamento(orcamentos, lancamentos.map(paraRegraCategorizada), inicioDoMes(hoje));
    return [
      ...basicos,
      ...alertasDeOrcamento(resumo, (i) => nomeDaCategoria(perfil, 'despesa', i.categoria, i.categoria_personalizada)),
    ];
  }, [hoje, regras, contas, orcamentos, lancamentos, perfil]);

  return { alertas, carregando: carregando || orcamentosQ.isLoading, erro: !!erro };
}
