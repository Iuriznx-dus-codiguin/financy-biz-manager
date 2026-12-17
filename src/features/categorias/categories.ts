// Categorias predefinidas do sistema
import { categoriasDo, type TipoLancamento, type TipoPerfil } from '@/shared/lib/categorias';

export interface CategoryOption {
  value: string;
  label: string;
  icon?: string;
}

const opcoes = (perfil: TipoPerfil, tipo: TipoLancamento): CategoryOption[] =>
  categoriasDo(perfil, tipo).map((c) => ({ value: c.slug, label: c.nome, icon: c.icone }));

// Derivadas do catálogo único (supabase/functions/_shared/categorias.ts)
export const BUSINESS_REVENUE_CATEGORIES: CategoryOption[] = opcoes('business', 'receita');
export const BUSINESS_EXPENSE_CATEGORIES: CategoryOption[] = opcoes('business', 'despesa');
export const PERSONAL_REVENUE_CATEGORIES: CategoryOption[] = opcoes('personal', 'receita');
export const PERSONAL_EXPENSE_CATEGORIES: CategoryOption[] = opcoes('personal', 'despesa');

/**
 * Retorna as categorias predefinidas baseadas no tipo de dashboard e tipo de transação
 */
export const getPredefinedCategories = (
  dashboardType: 'pessoal' | 'empresarial' | null,
  transactionType: 'receita' | 'despesa'
): CategoryOption[] => {
  if (!dashboardType) {
    // Se não houver dashboard definido, retorna categorias empresariais por padrão
    if (transactionType === 'receita') {
      return BUSINESS_REVENUE_CATEGORIES;
    }
    return BUSINESS_EXPENSE_CATEGORIES;
  }

  if (dashboardType === 'empresarial') {
    return transactionType === 'receita' 
      ? BUSINESS_REVENUE_CATEGORIES 
      : BUSINESS_EXPENSE_CATEGORIES;
  }

  return transactionType === 'receita'
    ? PERSONAL_REVENUE_CATEGORIES
    : PERSONAL_EXPENSE_CATEGORIES;
};
