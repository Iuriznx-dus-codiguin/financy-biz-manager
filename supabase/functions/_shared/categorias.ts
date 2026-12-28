// Catálogo único de categorias por perfil, com o grupo da DRE gerencial (spec §8.4).
// Mesma implementação usada pelo front (reexportada em src/shared/lib/categorias.ts) e pelas edge functions.

export type TipoPerfil = 'personal' | 'business';
export type TipoLancamento = 'receita' | 'despesa';
export type GrupoDre =
  | 'receita_bruta' | 'impostos_vendas' | 'custos_variaveis' | 'pessoal' | 'pro_labore'
  | 'ocupacao' | 'administrativas' | 'marketing' | 'financeiro' | 'irpj_csll' | 'abaixo_da_linha'
  | 'nao_classificado';

export interface CategoriaCatalogo {
  slug: string;
  nome: string;
  tipo: TipoLancamento;
  perfil: TipoPerfil;
  /** null no perfil pessoal (a DRE é só empresarial). */
  grupoDre: GrupoDre | null;
  /** Nome do ícone do lucide em kebab-case (ver src/shared/ui/iconesCategoria.ts). */
  icone: string;
}

export interface CategoriaPersonalizada {
  nome: string;
  /** 'ambos': a mesma categoria vale para receitas e despesas. */
  tipo: TipoLancamento | 'ambos';
  grupo_dre?: GrupoDre | null;
}

export const ROTULO_GRUPO_DRE: Record<GrupoDre, string> = {
  receita_bruta: 'Receita bruta',
  impostos_vendas: 'Impostos sobre vendas',
  custos_variaveis: 'Custos variáveis',
  pessoal: 'Pessoal',
  pro_labore: 'Pró-labore',
  ocupacao: 'Ocupação',
  administrativas: 'Administrativas',
  marketing: 'Marketing',
  financeiro: 'Resultado financeiro',
  irpj_csll: 'IRPJ/CSLL',
  abaixo_da_linha: 'Abaixo da linha',
  nao_classificado: 'Não classificado',
};

const emp = (
  tipo: TipoLancamento, slug: string, nome: string, grupoDre: GrupoDre, icone: string,
): CategoriaCatalogo => ({ slug, nome, tipo, perfil: 'business', grupoDre, icone });

const pes = (tipo: TipoLancamento, slug: string, nome: string, icone: string): CategoriaCatalogo => (
  { slug, nome, tipo, perfil: 'personal', grupoDre: null, icone }
);

// A ordem é a de exibição nos formulários: primeiro os slugs que já existiam, depois os novos.
export const CATEGORIAS: readonly CategoriaCatalogo[] = [
  // Empresarial — receitas
  emp('receita', 'vendas', 'Vendas', 'receita_bruta', 'shopping-cart'),
  emp('receita', 'servicos', 'Serviços', 'receita_bruta', 'briefcase'),
  emp('receita', 'juros-rendimentos', 'Juros e rendimentos', 'financeiro', 'trending-up'),
  emp('receita', 'emprestimos-recebidos', 'Empréstimos recebidos', 'abaixo_da_linha', 'banknote'),
  emp('receita', 'aportes-socios', 'Aportes de sócios', 'abaixo_da_linha', 'coins'),
  emp('receita', 'outros', 'Outros', 'receita_bruta', 'folder'),
  // Empresarial — despesas
  emp('despesa', 'fornecedores', 'Fornecedores / Compras', 'custos_variaveis', 'shopping-cart'),
  emp('despesa', 'mercadorias-insumos', 'Mercadorias e insumos', 'custos_variaveis', 'shopping-bag'),
  emp('despesa', 'comissoes', 'Comissões', 'custos_variaveis', 'users'),
  emp('despesa', 'taxas-cartao-plataformas', 'Taxas de cartão e plataformas', 'custos_variaveis', 'credit-card'),
  emp('despesa', 'frete', 'Frete', 'custos_variaveis', 'car'),
  emp('despesa', 'marketing', 'Marketing / Publicidade', 'marketing', 'megaphone'),
  emp('despesa', 'tecnologia', 'Tecnologia / Software', 'administrativas', 'laptop'),
  emp('despesa', 'impostos', 'Impostos / Taxas', 'impostos_vendas', 'file-text'),
  emp('despesa', 'salarios', 'Salários / RH', 'pessoal', 'users'),
  emp('despesa', 'encargos-beneficios', 'Encargos e benefícios', 'pessoal', 'users'),
  emp('despesa', 'pro-labore', 'Pró-labore', 'pro_labore', 'banknote'),
  emp('despesa', 'aluguel', 'Aluguel / Estrutura', 'ocupacao', 'building'),
  emp('despesa', 'energia-agua-internet', 'Energia, água e internet', 'ocupacao', 'home'),
  emp('despesa', 'contabilidade', 'Contabilidade', 'administrativas', 'file-text'),
  emp('despesa', 'taxas-licencas', 'Taxas e licenças', 'administrativas', 'file-text'),
  emp('despesa', 'tarifas-bancarias', 'Tarifas bancárias', 'financeiro', 'credit-card'),
  emp('despesa', 'juros-multas', 'Juros e multas', 'financeiro', 'trending-up'),
  emp('despesa', 'irpj-csll', 'IRPJ e CSLL', 'irpj_csll', 'file-text'),
  emp('despesa', 'distribuicao-lucros', 'Distribuição de lucros', 'abaixo_da_linha', 'coins'),
  emp('despesa', 'investimentos', 'Investimentos', 'abaixo_da_linha', 'trending-up'),
  emp('despesa', 'emprestimos-pagos', 'Empréstimos pagos', 'abaixo_da_linha', 'banknote'),
  emp('despesa', 'outros', 'Outros gastos operacionais', 'administrativas', 'folder'),
  // Pessoal — entradas
  pes('receita', 'salario', 'Salário', 'banknote'),
  pes('receita', 'renda-extra', 'Renda extra', 'coins'),
  pes('receita', 'vendas-pessoais', 'Vendas pessoais', 'shopping-bag'),
  pes('receita', 'pro-labore-lucros', 'Pró-labore e lucros', 'briefcase'),
  pes('receita', 'rendimentos', 'Rendimentos', 'trending-up'),
  pes('receita', 'reembolsos', 'Reembolsos', 'banknote'),
  pes('receita', 'outros', 'Outros', 'folder'),
  // Pessoal — gastos
  pes('despesa', 'alimentacao', 'Alimentação', 'utensils'),
  pes('despesa', 'moradia', 'Moradia', 'home'),
  pes('despesa', 'transporte', 'Transporte', 'car'),
  pes('despesa', 'educacao', 'Educação', 'graduation-cap'),
  pes('despesa', 'saude', 'Saúde', 'heart-pulse'),
  pes('despesa', 'lazer', 'Lazer', 'gamepad-2'),
  pes('despesa', 'contas-da-casa', 'Contas da casa', 'building'),
  pes('despesa', 'assinaturas', 'Assinaturas', 'smartphone'),
  pes('despesa', 'compras', 'Compras', 'shopping-bag'),
  pes('despesa', 'cuidados-pessoais', 'Cuidados pessoais', 'heart'),
  pes('despesa', 'impostos-taxas', 'Impostos e taxas', 'file-text'),
  pes('despesa', 'dividas', 'Dívidas', 'credit-card'),
  pes('despesa', 'viagens', 'Viagens', 'plane'),
  pes('despesa', 'outros', 'Outros', 'folder'),
];

export function categoriasDo(perfil: TipoPerfil, tipo: TipoLancamento): CategoriaCatalogo[] {
  return CATEGORIAS.filter((c) => c.perfil === perfil && c.tipo === tipo);
}

export function categoriaDoCatalogo(
  perfil: TipoPerfil, tipo: TipoLancamento, slug: string,
): CategoriaCatalogo | null {
  return CATEGORIAS.find((c) => c.perfil === perfil && c.tipo === tipo && c.slug === slug) ?? null;
}

const GRUPOS_DE_RECEITA: readonly GrupoDre[] = ['receita_bruta', 'financeiro', 'abaixo_da_linha'];
const GRUPOS_DE_DESPESA: readonly GrupoDre[] = [
  'impostos_vendas', 'custos_variaveis', 'pessoal', 'pro_labore', 'ocupacao', 'administrativas', 'marketing',
  'financeiro', 'irpj_csll', 'abaixo_da_linha',
];

/** Grupos da DRE que uma categoria personalizada do tipo pode ter. */
export function gruposPermitidos(tipo: TipoLancamento | 'ambos'): GrupoDre[] {
  return [...(tipo === 'receita' ? GRUPOS_DE_RECEITA : GRUPOS_DE_DESPESA)];
}

export function grupoPadrao(tipo: TipoLancamento | 'ambos'): GrupoDre {
  return tipo === 'receita' ? 'receita_bruta' : 'administrativas';
}

/** A personalizada do próprio tipo vem antes de uma 'ambos' com o mesmo nome. */
function acharPersonalizada(
  tipo: TipoLancamento, nome: string, lista: CategoriaPersonalizada[],
): CategoriaPersonalizada | undefined {
  return lista.find((p) => p.tipo === tipo && p.nome === nome)
    ?? lista.find((p) => p.tipo === 'ambos' && p.nome === nome);
}

/**
 * Lançamentos antigos gravavam o nome da personalizada direto em `categoria`, sem `categoria_personalizada`.
 * Um slug do catálogo do perfil continua sendo o do catálogo.
 */
function acharPeloNomeAntigo(
  perfil: TipoPerfil, tipo: TipoLancamento, slug: string, personalizada?: string | null,
  lista?: CategoriaPersonalizada[],
): CategoriaPersonalizada | undefined {
  if (personalizada || !lista || categoriaDoCatalogo(perfil, tipo, slug)) return undefined;
  return acharPersonalizada(tipo, slug, lista);
}

/**
 * Grupo da DRE de um lançamento. A DRE é só empresarial: o slug é procurado apenas no catálogo empresarial,
 * então um slug pessoal ou texto livre (ex.: vindo do WhatsApp) cai em 'nao_classificado'.
 * Categoria personalizada sem `grupo_dre` usa o padrão do tipo. Na 'ambos', o `grupo_dre` é pensado para a
 * despesa: a receita só o aproveita quando é um grupo que receita pode ter.
 */
export function grupoDreDe(
  tipo: TipoLancamento,
  slug: string,
  personalizada?: string | null,
  personalizadas?: CategoriaPersonalizada[],
): GrupoDre {
  const achada = personalizada && personalizadas
    ? acharPersonalizada(tipo, personalizada, personalizadas)
    : acharPeloNomeAntigo('business', tipo, slug, personalizada, personalizadas);
  if (achada) {
    const grupo = achada.grupo_dre ?? grupoPadrao(tipo);
    if (achada.tipo === 'ambos' && tipo === 'receita' && !GRUPOS_DE_RECEITA.includes(grupo)) {
      return grupoPadrao(tipo);
    }
    return grupo;
  }
  return categoriaDoCatalogo('business', tipo, slug)?.grupoDre ?? 'nao_classificado';
}

/** Slug de quem entra sem categoria (importação de extrato); não existe no catálogo, então conta como não classificado. */
export const SLUG_NAO_CLASSIFICADO = 'nao-classificado';

/** Nome para exibir: a personalizada (quando houver), o nome do catálogo ou o próprio texto. */
export function nomeDaCategoria(
  perfil: TipoPerfil, tipo: TipoLancamento, slug: string, personalizada?: string | null,
): string {
  if (personalizada) return personalizada;
  if (slug === SLUG_NAO_CLASSIFICADO) return ROTULO_GRUPO_DRE.nao_classificado;
  // Slug de outro perfil (ex.: lançamento do WhatsApp ou antigo) mostra o nome do catálogo dele, não o slug cru.
  const outro: TipoPerfil = perfil === 'personal' ? 'business' : 'personal';
  return categoriaDoCatalogo(perfil, tipo, slug)?.nome ?? categoriaDoCatalogo(outro, tipo, slug)?.nome ?? slug;
}

/**
 * Categoria que o catálogo não reconhece. Uma personalizada informada conta como classificada quando consta
 * em `personalizadas` (ou quando a lista não foi informada); fora isso vale o slug no catálogo do perfil ou o
 * nome antigo de uma personalizada.
 */
export function ehNaoClassificada(
  perfil: TipoPerfil,
  tipo: TipoLancamento,
  slug: string,
  personalizada?: string | null,
  personalizadas?: CategoriaPersonalizada[],
): boolean {
  if (personalizada && (!personalizadas || acharPersonalizada(tipo, personalizada, personalizadas))) return false;
  if (acharPeloNomeAntigo(perfil, tipo, slug, personalizada, personalizadas)) return false;
  return categoriaDoCatalogo(perfil, tipo, slug) === null;
}
