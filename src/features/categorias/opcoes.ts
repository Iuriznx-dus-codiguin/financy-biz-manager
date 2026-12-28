// O que o seletor de categoria oferece e o que o lançamento grava a partir da escolha.
import {
  categoriasDo, type CategoriaPersonalizada, type TipoLancamento, type TipoPerfil,
} from '@/shared/lib/categorias';

interface PersonalizadaDoSeletor extends CategoriaPersonalizada {
  id: string;
  cor: string;
  icone: string;
}

export interface OpcaoDeCategoria {
  /** Slug do catálogo ou nome da personalizada. */
  valor: string;
  rotulo: string;
  icone: string;
  /** Só nas personalizadas. */
  cor?: string;
}

/** Catálogo do perfil e, depois, as personalizadas do tipo. */
export function opcoesDeCategoria(
  perfil: TipoPerfil, tipo: TipoLancamento, personalizadas: PersonalizadaDoSeletor[],
): OpcaoDeCategoria[] {
  return [
    ...categoriasDo(perfil, tipo).map((c) => ({ valor: c.slug, rotulo: c.nome, icone: c.icone })),
    ...personalizadas
      .filter((p) => p.tipo === tipo || p.tipo === 'ambos')
      .map((p) => ({ valor: p.nome, rotulo: p.nome, icone: p.icone, cor: p.cor })),
  ];
}

interface CategoriaGravada {
  categoria: string;
  categoriaPersonalizada: string | null;
}

/**
 * Campos gravados para o valor do seletor. Na edição sem troca (`inicial`), os dois ficam como vieram, mesmo que
 * o valor seja antigo (de outro perfil, personalizada removida). Do catálogo grava o slug; personalizada grava
 * "outros" + o nome. Valor que não é nenhum dos dois devolve null: nunca vira categoria personalizada.
 */
export function categoriaParaGravar(
  valor: string,
  perfil: TipoPerfil,
  tipo: TipoLancamento,
  personalizadas: CategoriaPersonalizada[],
  inicial?: Partial<CategoriaGravada>,
): CategoriaGravada | null {
  if (inicial && valor === (inicial.categoriaPersonalizada || inicial.categoria)) {
    return { categoria: inicial.categoria ?? 'outros', categoriaPersonalizada: inicial.categoriaPersonalizada ?? null };
  }
  if (categoriasDo(perfil, tipo).some((c) => c.slug === valor)) return { categoria: valor, categoriaPersonalizada: null };
  if (personalizadas.some((p) => p.nome === valor && (p.tipo === tipo || p.tipo === 'ambos'))) {
    return { categoria: 'outros', categoriaPersonalizada: valor };
  }
  return null;
}
