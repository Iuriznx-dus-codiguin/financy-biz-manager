// Decide o que o Início e o sino podem afirmar: se a leitura dos orçamentos falhou, ninguém diz que está tudo em dia.
import type { Alerta } from '@/shared/lib/alertas';
import { ehTabelaAusente } from '@/shared/lib/erros';

export interface EstadoDosAlertas {
  alertas: Alerta[];
  /** Falha ao ler contas ou lançamentos: não há alertas confiáveis. */
  erro: boolean;
  /** Falha ao ler os orçamentos (mensagem traduzida): os alertas básicos valem, o orçamento não foi verificado. */
  erroOrcamento: string | null;
}

interface Entrada {
  basicos: Alerta[];
  orcamento: Alerta[];
  erroResumo: Error | null;
  erroOrcamento: (Error & { causa?: unknown }) | null;
}

export function estadoDosAlertas({ basicos, orcamento, erroResumo, erroOrcamento }: Entrada): EstadoDosAlertas {
  // Tabela ausente = migração ainda não aplicada: o app segue só com os básicos.
  const falhou = !!erroOrcamento && !ehTabelaAusente(erroOrcamento.causa);
  return {
    alertas: [...basicos, ...orcamento],
    erro: !!erroResumo,
    erroOrcamento: falhou ? erroOrcamento.message : null,
  };
}

/** Nome acessível do sino. */
export function rotuloDosAlertas(total: number, erroOrcamento: string | null): string {
  const contagem = total === 0 ? 'Sem alertas' : `${total} ${total === 1 ? 'alerta' : 'alertas'}`;
  if (!erroOrcamento) return contagem;
  return `${total === 0 ? 'Alertas:' : `${contagem},`} não foi possível verificar o orçamento`;
}
