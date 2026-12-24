// Fluxo realizado e projeção de saldo do perfil atual, sobre o mesmo cache de Início e Contas.
import { useMemo } from 'react';
import { ehCartao } from '@/features/contas/tipos';
import { paraLancamentoCartao, paraRegra, type Lancamento } from '@/features/financeiro/modelo';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { somarDias } from '@/shared/lib/datas';
import {
  faturasAVencer, fluxoRealizado, projetarSaldo,
  type Granularidade, type LinhaFluxo, type Projecao, type RecorrenciaProjecao,
} from '@/shared/lib/fluxoCaixa';

const recorrenciaDe = (l: Lancamento): RecorrenciaProjecao | null =>
  l.recorrente && l.proximaData && l.tipoRecorrencia
    ? { tipo: l.tipo, valor: l.valor, proximaData: l.proximaData, tipoRecorrencia: l.tipoRecorrencia, diaAncora: l.diaAncora }
    : null;

/** Saldo dia a dia de hoje a `dias` adiante; `null` enquanto carrega ou quando a leitura falha. */
export function useProjecao(dias: number): { projecao: Projecao | null; carregando: boolean; erro: Error | null } {
  const { contas, lancamentos, transferencias, disponivel, hoje, carregando, erro } = useResumoFinanceiro();
  const projecao = useMemo(() => {
    if (carregando || erro) return null;
    // O que é do cartão entra só pelas faturas. Lançamento sem conta é da principal.
    const principalId = contas.find((c) => c.principal)?.id ?? null;
    const cartoes = new Set(contas.filter(ehCartao).map((c) => c.id));
    const foraDoCartao = lancamentos.filter((l) => !cartoes.has((l.contaId ?? principalId) ?? ''));
    const ate = somarDias(hoje, dias);
    const faturas = contas.flatMap((c) => {
      if (!ehCartao(c) || c.arquivada || c.dia_fechamento == null || c.dia_vencimento == null) return [];
      return faturasAVencer(
        { dia_fechamento: c.dia_fechamento, dia_vencimento: c.dia_vencimento },
        lancamentos.filter((l) => l.contaId === c.id).map(paraLancamentoCartao),
        transferencias.filter((t) => t.conta_destino_id === c.id),
        hoje,
        ate,
      );
    });
    return projetarSaldo({
      saldoInicial: disponivel,
      hoje,
      dias,
      pendentes: foraDoCartao.filter((l) => l.status === 'pendente').map(paraRegra),
      faturas,
      recorrencias: foraDoCartao.map(recorrenciaDe).filter((r): r is RecorrenciaProjecao => r !== null),
    });
  }, [carregando, erro, contas, lancamentos, transferencias, disponivel, hoje, dias]);
  return { projecao, carregando, erro };
}

/** Uma linha por dia ou mês do período; `contaId` nulo soma as contas ativas que não são cartão. */
export function useFluxoRealizado(
  periodo: { inicio: string; fim: string },
  granularidade: Granularidade,
  contaId: string | null,
): { linhas: LinhaFluxo[]; carregando: boolean; erro: Error | null } {
  const { contas, regras, transferencias, carregando, erro } = useResumoFinanceiro();
  const { inicio, fim } = periodo;
  const linhas = useMemo(
    () => (carregando || erro ? [] : fluxoRealizado(contas, regras, transferencias, { inicio, fim }, granularidade, contaId)),
    [carregando, erro, contas, regras, transferencias, inicio, fim, granularidade, contaId],
  );
  return { linhas, carregando, erro };
}
