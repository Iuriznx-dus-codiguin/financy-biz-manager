// Regras do cartão "Resumo do mês" (ResumoDoMes.tsx). Testado em resumoDoMes.test.ts.
import { familiasComRecurso, listaEmPortugues, type Recurso, type TipoPlano } from '@/features/assinatura/regras';
import { inicioDoMes, somarMeses } from '@/shared/lib/datas';

export type OpcaoDeMes = 'atual' | 'anterior';

export interface Insight {
  tipo: 'alerta' | 'sucesso' | 'dica' | 'info';
  titulo: string;
  descricao: string;
  acao: string;
}

/** Dia 1 (AAAA-MM-01) do mês atual ou do anterior. */
export function mesDoResumo(opcao: OpcaoDeMes, hoje: string): string {
  const atual = inicioDoMes(hoje);
  return opcao === 'anterior' ? somarMeses(atual, -1) : atual;
}

/** O que o cartão mostra para o `code` devolvido pela function. */
export function situacaoDoErro(codigo: string | undefined): 'bloqueado' | 'limite' | 'erro' {
  if (codigo === 'RECURSO_DO_PLANO') return 'bloqueado';
  return codigo === 'LIMITE_ATINGIDO' ? 'limite' : 'erro';
}

/** Nomes das famílias de plano que incluem o recurso, conforme o tipo da assinatura atual. */
export function planosComRecurso(recurso: Recurso, tipo?: TipoPlano): string[] {
  return familiasComRecurso(recurso, tipo);
}

/** "do plano X" ou "dos planos X e Y", para completar "faz parte …". */
export function planosQueIncluem(recurso: Recurso, tipo?: TipoPlano): string {
  const nomes = planosComRecurso(recurso, tipo);
  return `${nomes.length === 1 ? 'do plano' : 'dos planos'} ${listaEmPortugues(nomes)}`;
}
