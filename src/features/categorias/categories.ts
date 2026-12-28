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
