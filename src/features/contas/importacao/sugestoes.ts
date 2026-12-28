// Sugestão de categoria e detecção de duplicados para a revisão (puras; as regras de texto vivem em _shared/ofx.ts).
import type { Lancamento } from '@/features/financeiro/modelo';
import { categoriasDo, SLUG_NAO_CLASSIFICADO, type TipoLancamento, type TipoPerfil } from '@/shared/lib/categorias';
import { paraCentavos } from '@/shared/lib/dinheiro';
import { possivelDuplicado, sugerirCategoria } from '@/shared/lib/ofx';

/** Slug de quem entra sem categoria escolhida; a lista de lançamentos o mostra como "Não classificado" para reclassificar. */
export const CATEGORIA_NAO_CLASSIFICADA = SLUG_NAO_CLASSIFICADO;

export const tipoDoValor = (valor: number): TipoLancamento => (valor > 0 ? 'receita' : 'despesa');

type Historico = Record<TipoLancamento, { descricao: string; categoria: string }[]>;

/** Histórico do perfil: só categorias do catálogo (e que dizem algo: nada de "Outros") e do mesmo tipo da transação. */
export function historicoDeCategorias(lancamentos: readonly Lancamento[], perfil: TipoPerfil): Historico {
  const validas = {
    receita: new Set(categoriasDo(perfil, 'receita').map((c) => c.slug)),
    despesa: new Set(categoriasDo(perfil, 'despesa').map((c) => c.slug)),
  };
  const historico: Historico = { receita: [], despesa: [] };
  for (const l of lancamentos) {
    if (l.categoriaPersonalizada || l.categoria === 'outros' || !validas[l.tipo].has(l.categoria)) continue;
    historico[l.tipo].push({ descricao: l.descricao, categoria: l.categoria });
  }
  return historico;
}

export function sugerirParaTransacao(descricao: string, valor: number, historico: Historico): string | null {
  return sugerirCategoria(descricao, historico[tipoDoValor(valor)]);
}

/** A categoria sugerida só vale se existir no catálogo do tipo da transação (o valor define receita ou despesa). */
export function sugestaoValida(slug: string | null, valor: number, perfil: TipoPerfil): string | null {
  return slug && categoriasDo(perfil, tipoDoValor(valor)).some((c) => c.slug === slug) ? slug : null;
}

/**
 * Ids das transações que parecem repetir um lançamento existente. Os lançamentos são indexados por tipo e valor para
 * a conta não ficar quadrática com milhares de lançamentos.
 */
export function idsPossiveisDuplicados(
  transacoes: readonly { id: string; data: string; valor: number; conta_id: string }[],
  lancamentos: readonly Lancamento[],
  contaPrincipalId: string,
): Set<string> {
  const indice = new Map<string, Lancamento[]>();
  for (const l of lancamentos) {
    const chave = `${l.tipo}|${Math.abs(paraCentavos(l.valor))}`;
    indice.set(chave, [...(indice.get(chave) ?? []), l]);
  }
  const duplicados = new Set<string>();
  for (const t of transacoes) {
    const candidatos = indice.get(`${tipoDoValor(t.valor)}|${Math.abs(paraCentavos(t.valor))}`);
    if (candidatos && possivelDuplicado({ data: t.data, valor: t.valor, contaId: t.conta_id }, candidatos, contaPrincipalId)) {
      duplicados.add(t.id);
    }
  }
  return duplicados;
}
