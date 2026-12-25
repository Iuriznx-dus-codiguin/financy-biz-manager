// Alertas do perfil atual: os básicos (contas e faturas), os de orçamento (estourado antes de atenção) e, no
// empresarial, os de saldo projetado, teto do MEI e Fator R. A mesma lista alimenta o Início e o sino.
import { useMemo } from 'react';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { paraRegraCategorizada } from '@/features/financeiro/modelo';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { useProjecao } from '@/features/fluxo/useFluxoDeCaixa';
import { useResumoFiscal } from '@/features/impostos/useResumoFiscal';
import { ehCartao } from '@/features/contas/tipos';
import { useOrcamentos } from '@/features/orcamento/useOrcamentos';
import { alertasBasicos, alertasDeOrcamento, alertasEmpresariais } from '@/shared/lib/alertas';
import { nomeDaCategoria } from '@/shared/lib/categorias';
import { inicioDoMes } from '@/shared/lib/datas';
import { resumoDoOrcamento } from '@/shared/lib/orcamento';
import { contextoEmpresarial, fiscalParaAlertas } from './empresarial';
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

  const empresarial = perfil === 'business';
  const { projecao } = useProjecao(30);
  const { teto, fatorR, erro: erroFiscal, carregando: carregandoFiscal } = useResumoFiscal(empresarial);
  const empresariais = useMemo(() => {
    if (!empresarial) return [];
    const fiscal = fiscalParaAlertas({ teto, fatorR, erro: erroFiscal, carregando: carregandoFiscal });
    return alertasEmpresariais(contextoEmpresarial(projecao, fiscal));
  }, [empresarial, projecao, erroFiscal, carregandoFiscal, teto, fatorR]);

  const estado = estadoDosAlertas({ basicos, orcamento: doOrcamento, erroResumo: erro, erroOrcamento: orcamentosQ.error });
  const alertas = [...estado.alertas, ...empresariais];
  return {
    ...estado,
    alertas,
    // Os alertas já conhecidos aparecem sem esperar o fiscal; só sem nenhum é que ainda não dá para dizer "nenhum".
    carregando: carregando || orcamentosQ.isLoading || (empresarial && carregandoFiscal && alertas.length === 0),
  };
}
