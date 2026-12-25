/**
 * Centralized route configuration
 * Single source of truth for section ↔ route mappings
 */

export interface MenuItem {
  id: string;
  /** Rótulo em dashboards empresariais (e padrão). */
  label: string;
  /** Rótulo em dashboards pessoais, quando difere (vocabulário de shared/lib/nomenclature.ts). */
  labelPessoal?: string;
  icon?: string;
  businessOnly: boolean;
}

// Mapeamento de seção para rota
export const SECTION_TO_ROUTE: Record<string, string> = {
  'painel': '/dashboard',
  'lancamentos': '/lancamentos',
  'contas': '/contas',
  'orcamento': '/orcamento',
  'categorias': '/categorias',
  'impostos': '/impostos',
  'equipe': '/equipe',
  'metas': '/metas',
  'relatorios': '/relatorios',
  'fechamento': '/fechamento',
  'fluxo-caixa': '/fluxo-caixa',
  'dre': '/dre',
  'cadastros': '/cadastros',
  'agentes-ia': '/agentes-ia',
  'assinatura': '/assinatura',
  'configuracoes': '/configuracoes',
  'ajuda': '/ajuda',
  'suporte': '/suporte',
};

// Mapeamento de rota para seção (gerado automaticamente do inverso)
export const ROUTE_TO_SECTION: Record<string, string> = Object.fromEntries(
  Object.entries(SECTION_TO_ROUTE).map(([section, route]) => [route, section])
);

// Seções permitidas quando assinatura está bloqueada
export const ALLOWED_SECTIONS_WHEN_BLOCKED = ['assinatura', 'configuracoes', 'ajuda', 'suporte'] as const;

// Seções que requerem dashboard empresarial
export const BUSINESS_ONLY_SECTIONS = ['equipe', 'fechamento', 'fluxo-caixa', 'dre', 'cadastros'] as const;

// Menu items compartilhados entre AppSidebar e MobileSidebar
export const MENU_ITEMS: MenuItem[] = [
  { id: 'painel', label: 'Início', businessOnly: false },
  { id: 'lancamentos', label: 'Lançamentos', businessOnly: false },
  { id: 'contas', label: 'Contas e cartões', businessOnly: false },
  { id: 'orcamento', label: 'Orçamento', businessOnly: false },
  { id: 'impostos', label: 'Impostos e Taxas', businessOnly: false },
  { id: 'equipe', label: 'Equipe', businessOnly: true },
  { id: 'metas', label: 'Metas', labelPessoal: 'Objetivos', businessOnly: false },
  { id: 'relatorios', label: 'Relatórios', businessOnly: false },
  { id: 'fechamento', label: 'Fechamento de Caixa', businessOnly: true },
  { id: 'fluxo-caixa', label: 'Fluxo de caixa', businessOnly: true },
  { id: 'dre', label: 'DRE', businessOnly: true },
  { id: 'cadastros', label: 'Cadastros', businessOnly: true },
  { id: 'agentes-ia', label: 'Assistente de IA', businessOnly: false },
  { id: 'assinatura', label: 'Assinatura', businessOnly: false },
  { id: 'configuracoes', label: 'Configurações', businessOnly: false },
  // Uma entrada para atendimento (chat + humano) e outra para o conteúdo de ajuda.
  { id: 'ajuda', label: 'Central de Ajuda', businessOnly: false },
  { id: 'suporte', label: 'Suporte', businessOnly: false },
];

export type Modo = 'personal' | 'business';

/** Itens do menu principal de cada modo (ids de MENU_ITEMS, na ordem). O pessoal é a lista final do spec (§7); a fase 3 fecha a do empresarial. */
export const MENU_POR_MODO: Record<Modo, string[]> = {
  personal: ['painel', 'lancamentos', 'contas', 'orcamento', 'metas', 'relatorios', 'agentes-ia'],
  business: ['painel', 'lancamentos', 'contas', 'impostos', 'equipe', 'metas', 'relatorios', 'fechamento', 'agentes-ia'],
};

/** Grupo "Conta": igual nos dois modos e sempre liberado, mesmo sem assinatura. */
export const MENU_CONTA: string[] = ['assinatura', 'configuracoes', 'ajuda', 'suporte'];

/** Os 3 itens da barra inferior do celular, além de "+ Lançar" (entre o 2º e o 3º) e "Mais". */
export const BARRA_INFERIOR: Record<Modo, [string, string, string]> = {
  personal: ['painel', 'lancamentos', 'orcamento'],
  business: ['painel', 'lancamentos', 'contas'],
};

const porId = (ids: string[]): MenuItem[] =>
  ids.map((id) => MENU_ITEMS.find((item) => item.id === id)).filter((item): item is MenuItem => !!item);

/** Itens do menu principal do modo; sem perfil carregado ainda, o menu completo (empresarial). */
export const itensDoMenu = (modo: Modo | null | undefined): MenuItem[] => porId(MENU_POR_MODO[modo ?? 'business']);

/** Itens do grupo "Conta". */
export const itensDaConta = (): MenuItem[] => porId(MENU_CONTA);

/** Itens da barra inferior do modo (os 3 além de "+ Lançar" e "Mais"). */
export const itensDaBarra = (modo: Modo | null | undefined): MenuItem[] => porId(BARRA_INFERIOR[modo ?? 'business']);

/** Rótulo do item no contexto do dashboard atual (pessoal ou empresarial). */
export const rotuloDoMenu = (item: MenuItem, tipo: Modo | null | undefined): string =>
  tipo === 'personal' && item.labelPessoal ? item.labelPessoal : item.label;

/**
 * Helpers
 */
export const getRouteForSection = (section: string): string => 
  SECTION_TO_ROUTE[section] || '/dashboard';

export const getSectionForRoute = (pathname: string): string => 
  ROUTE_TO_SECTION[pathname] || 'painel';

export const isSectionAllowedWhenBlocked = (section: string): boolean =>
  (ALLOWED_SECTIONS_WHEN_BLOCKED as readonly string[]).includes(section);

export const isBusinessOnlySection = (section: string): boolean =>
  (BUSINESS_ONLY_SECTIONS as readonly string[]).includes(section);
