// Ícone de cada seção do menu (usado pela barra lateral, pelo menu do celular e pela barra inferior).
import type { ComponentType } from 'react';
import {
  ArrowLeftRight, Bot, Calculator, CreditCard, Folder, HelpCircle, Layout, LifeBuoy, PieChart, PiggyBank, Receipt, Settings,
  Target, Users, Wallet,
} from 'lucide-react';

export const ICONES_DO_MENU: Record<string, ComponentType<{ className?: string }>> = {
  'painel': Layout, 'lancamentos': ArrowLeftRight,
  'contas': Wallet, 'orcamento': PiggyBank, 'categorias': Folder, 'impostos': Receipt, 'equipe': Users,
  'metas': Target, 'relatorios': PieChart, 'fechamento': Calculator,
  'agentes-ia': Bot, 'assinatura': CreditCard, 'configuracoes': Settings,
  'ajuda': HelpCircle, 'suporte': LifeBuoy,
};
