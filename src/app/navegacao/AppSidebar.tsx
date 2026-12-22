import React, { useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import financyLogoLight from '@/assets/financy-logo-light.png';
import iconLogoLight from '@/assets/financy-icon-light.png';
import financyLogoDark from '@/assets/financy-logo-new-dark.png';
import iconLogoDark from '@/assets/financy-icon-dark.png';
import {
  Layout, Receipt, PieChart, Settings, HelpCircle,
  CreditCard, Calculator, Users, Sun, Moon, Target, Bot, Folder, Wallet,
  ArrowLeftRight, LifeBuoy,
} from 'lucide-react';
import { MENU_ITEMS, getRouteForSection, getSectionForRoute, isSectionAllowedWhenBlocked, rotuloDoMenu } from '@/app/rotas';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useTheme } from '@/features/configuracoes/useTheme';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarHeader, SidebarFooter, useSidebar,
} from '@/components/ui/sidebar';

// Icon mapping - mantém associação id → ícone sem duplicar labels
const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  'painel': Layout, 'lancamentos': ArrowLeftRight,
  'contas': Wallet, 'categorias': Folder, 'impostos': Receipt, 'equipe': Users,
  'metas': Target, 'relatorios': PieChart, 'fechamento': Calculator,
  'agentes-ia': Bot, 'assinatura': CreditCard, 'configuracoes': Settings,
  'ajuda': HelpCircle, 'suporte': LifeBuoy,
};

interface AppSidebarProps {
  activeSection: string;
  setActiveSection: (section: string) => void;
  disabled?: boolean;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({ activeSection, setActiveSection, disabled = false }) => {
  const { state, setOpen } = useSidebar();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { currentDashboard } = useDashboard();
  const navigate = useNavigate();
  const location = useLocation();
  const fecharEm = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A largura vem só do estado (recolhida = ícones, expandida = completa): antes, o passar do mouse forçava a
  // largura sem trocar o estado, e rótulos apareciam numa barra ainda estreita (texto vazando e grupo cortado).
  const isCollapsed = state === 'collapsed';

  const currentSection = getSectionForRoute(location.pathname);
  const isDarkTheme = resolvedTheme === 'dark';
  const financyLogo = isDarkTheme ? financyLogoDark : financyLogoLight;
  const iconLogo = isDarkTheme ? iconLogoDark : iconLogoLight;
  const currentLogo = isCollapsed ? iconLogo : financyLogo;

  const menuItems = MENU_ITEMS.filter(item => {
    if (!currentDashboard) return true;
    if (item.businessOnly && currentDashboard.type === 'personal') return false;
    return true;
  });

  const handleThemeToggle = () => toggleTheme();
  const cancelarFechamento = () => {
    if (fecharEm.current) clearTimeout(fecharEm.current);
    fecharEm.current = null;
  };
  // Entrar de novo antes do atraso cancela o fechamento pendente (senão a barra recolhia com o mouse em cima).
  const handleMouseEnter = () => { cancelarFechamento(); setOpen(true); };
  const handleMouseLeave = () => { cancelarFechamento(); fecharEm.current = setTimeout(() => setOpen(false), 100); };
  useEffect(() => cancelarFechamento, []);
  const rotuloTema = isDarkTheme ? 'Modo Claro' : 'Modo Escuro';
  const IconeTema = isDarkTheme ? Sun : Moon;

  return (
    <Sidebar 
      collapsible="icon"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="lg:flex hidden"
    >
      <SidebarHeader>
        <div className="flex items-center justify-center py-2 transition-all duration-300">
          <div className="flex items-center justify-center w-full">
            <img 
              src={currentLogo}
              alt="Financy" 
              className={`object-contain ${isCollapsed ? 'h-14 w-14' : 'h-24 w-full px-2'}`}
            />
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="overflow-hidden whitespace-nowrap font-display text-[11px] uppercase tracking-wider text-muted-foreground/70">Menu Principal</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {menuItems.map((item) => {
                const Icon = ICON_MAP[item.id] || Layout;
                const route = getRouteForSection(item.id);
                const isActive = currentSection === item.id;
                const isAllowed = !disabled || isSectionAllowedWhenBlocked(item.id);
                
                return (
                  <SidebarMenuItem key={item.id} data-tutorial={`nav-${item.id}`}>
                    <SidebarMenuButton
                      onClick={() => {
                        if (isAllowed) {
                          navigate(route);
                          setActiveSection(item.id);
                        }
                      }}
                      tooltip={isCollapsed ? rotuloDoMenu(item, currentDashboard?.type) : undefined}
                      isActive={isActive}
                      disabled={!isAllowed}
                      className={!isAllowed ? 'opacity-50 cursor-not-allowed' : ''}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{rotuloDoMenu(item, currentDashboard?.type)}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        {isCollapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="icon" onClick={handleThemeToggle} aria-label={rotuloTema} className="mx-auto h-8 w-8">
                <IconeTema className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">{rotuloTema}</TooltipContent>
          </Tooltip>
        ) : (
          <Button variant="outline" onClick={handleThemeToggle} className="w-full justify-center gap-2 overflow-hidden">
            <IconeTema className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{rotuloTema}</span>
          </Button>
        )}
      </SidebarFooter>
    </Sidebar>
  );
};
