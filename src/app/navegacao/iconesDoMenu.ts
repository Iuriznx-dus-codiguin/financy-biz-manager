// Ícone de cada seção do menu (usado pela barra lateral, pelo menu do celular e pela barra inferior).
import type { ComponentType } from 'react';
import {
  ArrowLeftRight, Bot, Contact, CreditCard, FileSpreadsheet, HelpCircle, Layout, LifeBuoy, PieChart, PiggyBank,
  Receipt, Settings, Target, TrendingUp, Wallet,
} from 'lucide-react';

export const ICONES_DO_MENU: Record<string, ComponentType<{ className?: string }>> = {
  'painel': Layout, 'lancamentos': ArrowLeftRight,
  'contas': Wallet, 'orcamento': PiggyBank, 'fluxo-caixa': TrendingUp, 'dre': FileSpreadsheet,
  'impostos': Receipt, 'cadastros': Contact, 'metas': Target, 'relatorios': PieChart,
  'agentes-ia': Bot, 'assinatura': CreditCard, 'configuracoes': Settings,
  'ajuda': HelpCircle, 'suporte': LifeBuoy,
};
