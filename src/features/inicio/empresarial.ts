// Início e sino do perfil empresarial: resumo dos vencimentos e o que os alertas empresariais precisam saber.
// Só converte dados já calculados; as regras ficam em financeiro.ts, fluxoCaixa.ts, fiscal.ts e alertas.ts.
import type { ResumoFiscal } from '@/features/impostos/useResumoFiscal';
import type { ContextoEmpresarial } from '@/shared/lib/alertas';
import { deCentavos, paraCentavos } from '@/shared/lib/dinheiro';
import { aPagarAReceber, type LancamentoRegra } from '@/shared/lib/financeiro';
import type { Projecao } from '@/shared/lib/fluxoCaixa';

export interface ResumoVencimentos {
  atrasados: { quantidade: number; valor: number };
  pagar7: number;
  receber7: number;
}

/** Atrasados são os pendentes (receitas e despesas) com data antes de hoje; os 7 dias incluem hoje. */
export function resumoDeVencimentos(pendentes: LancamentoRegra[], hoje: string): ResumoVencimentos {
  const { receber, pagar } = aPagarAReceber(pendentes, hoje);
  return {
    atrasados: {
      quantidade: pendentes.filter((l) => l.status === 'pendente' && l.data < hoje).length,
      valor: deCentavos(paraCentavos(receber.vencidos) + paraCentavos(pagar.vencidos)),
    },
    pagar7: pagar.proximos7,
    receber7: receber.proximos7,
  };
}

/**
 * Teto e Fator R só alertam com a leitura fiscal completa: enquanto carrega (as categorias podem não ter chegado)
 * ou depois de uma falha, sairiam de dados incompletos.
 */
export function fiscalParaAlertas(
  { teto, fatorR, erro, carregando }: Pick<ResumoFiscal, 'teto' | 'fatorR' | 'erro' | 'carregando'>,
): Pick<ResumoFiscal, 'teto' | 'fatorR'> {
  return erro || carregando ? { teto: null, fatorR: null } : { teto, fatorR };
}

/** Sem projeção, teto ou Fator R (dados ou parâmetros indisponíveis), o alerta correspondente não aparece. */
export function contextoEmpresarial(
  projecao30: Projecao | null, fiscal: Pick<ResumoFiscal, 'teto' | 'fatorR'>,
): ContextoEmpresarial {
  const { teto, fatorR } = fiscal;
  return {
    projecao30: projecao30
      && { primeiroNegativo: projecao30.primeiroNegativo, menorSaldo: projecao30.menorSaldo.valor },
    tetoMei: teto && { percentual: teto.percentual, faixa: teto.faixa, tolerancia: teto.tolerancia },
    fatorR: fatorR && { fator: fatorR.fator, meta: fatorR.meta, faltaPorMes: fatorR.faltaPorMes },
  };
}
