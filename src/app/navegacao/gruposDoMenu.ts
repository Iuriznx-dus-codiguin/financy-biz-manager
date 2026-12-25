// Grupos do menu do celular. Cada item dos menus aparece em um só grupo; a ordem dos ids é a ordem na tela
// e acompanha MENU_POR_MODO nos dois modos (o que não é do modo atual fica oculto).
import { MENU_CONTA } from '@/app/rotas';

export const GRUPOS_DO_MENU: { label: string; ids: string[] }[] = [
  { label: 'Principal', ids: ['painel'] },
  { label: 'Financeiro', ids: ['lancamentos', 'contas', 'fluxo-caixa', 'orcamento'] },
  { label: 'Gestão', ids: ['dre', 'impostos', 'cadastros', 'metas', 'relatorios'] },
  { label: 'Ferramentas', ids: ['agentes-ia'] },
  { label: 'Conta', ids: MENU_CONTA },
];
