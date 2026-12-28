// Custo mensal da folha para a IA. Os membros salvos pela folha geram despesas (despesas.equipe_membro_id), que já
// entram no total de despesas: só quem não tem despesa ligada ainda precisa ser subtraído do resultado.
import { formatarBRL, somarReais } from './dinheiro.ts';

export interface MembroDaFolha {
  id?: string | null;
  salario?: number | string | null;
  status?: string | null;
  periodicidade?: string | null;
}

export interface CustoDaFolha {
  /** Todos os membros ativos, por mês (semanal ×4, quinzenal ×2). */
  total: number;
  /** A parte de quem não tem despesa ligada. */
  foraDasDespesas: number;
  ativos: number;
}

function porMes(m: MembroDaFolha): number {
  const salario = Number(m.salario ?? 0);
  return m.periodicidade === 'semanal' ? salario * 4 : m.periodicidade === 'quinzenal' ? salario * 2 : salario;
}

/**
 * `despesas`: as do perfil ligadas a algum membro. Sem a coluna (migração não aplicada) não há ligação, e a conta
 * fica como antes.
 */
export function custoMensalDaFolha(membros: MembroDaFolha[], despesas: readonly object[]): CustoDaFolha {
  const ligados = new Set(despesas.map((d) => (d as { equipe_membro_id?: unknown }).equipe_membro_id).filter(Boolean));
  const ativos = membros.filter((m) => m.status === 'ativo');
  return {
    total: somarReais(ativos.map(porMes)),
    foraDasDespesas: somarReais(ativos.filter((m) => !ligados.has(m.id)).map(porMes)),
    ativos: ativos.length,
  };
}

/** Linha da folha no prompt do assistente: diz o que já está nas despesas, para o modelo não subtrair de novo. */
export function linhaDaFolha({ total, foraDasDespesas, ativos }: CustoDaFolha): string {
  if (total <= 0) return '';
  const membros = `(${ativos} membros ativos)`;
  if (foraDasDespesas <= 0) {
    return `- Folha da equipe (mensal, já incluída nas despesas): ${formatarBRL(total)} ${membros}`;
  }
  const incluida = somarReais([total, -foraDasDespesas]);
  const ressalva = incluida > 0 ? `; ${formatarBRL(incluida)} já incluídos nas despesas, não subtraia de novo` : '';
  return `- Folha da equipe (mensal): ${formatarBRL(total)} ${membros}${ressalva}`;
}
