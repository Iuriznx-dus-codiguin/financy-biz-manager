import React, { useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import financyLogoLight from '@/assets/financy-logo-light.png';
import iconLogoLight from '@/assets/financy-icon-light.png';
import financyLogoDark from '@/assets/financy-logo-new-dark.png';
import iconLogoDark from '@/assets/financy-icon-dark.png';
import { Moon, Sun } from 'lucide-react';
import { getRouteForSection, getSectionForRoute, isSectionAllowedWhenBlocked, itensDaConta, itensDoMenu, rotuloDoMenu, type MenuItem } from '@/app/rotas';
import { ICONES_DO_MENU } from './iconesDoMenu';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useTheme } from '@/features/configuracoes/useTheme';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarHeader, SidebarFooter, useSidebar,
} from '@/components/ui/sidebar';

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

  const menuItems = itensDoMenu(currentDashboard?.type);
  const itensConta = itensDaConta();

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

  const renderItem = (item: MenuItem) => {
    const Icon = ICONES_DO_MENU[item.id] || ICONES_DO_MENU.painel;
    const route = getRouteForSection(item.id);
    const isActive = currentSection === item.id;
    const isAllowed = !disabled || isSectionAllowedWhenBlocked(item.id);
    const rotulo = rotuloDoMenu(item, currentDashboard?.type);

    return (
      <SidebarMenuItem key={item.id} data-tutorial={`nav-${item.id}`}>
        <SidebarMenuButton
          onClick={() => {
            if (isAllowed) {
              navigate(route);
              setActiveSection(item.id);
            }
          }}
          tooltip={isCollapsed ? rotulo : undefined}
          isActive={isActive}
          aria-current={isActive ? 'page' : undefined}
          disabled={!isAllowed}
          className={!isAllowed ? 'opacity-50 cursor-not-allowed' : ''}
        >
          <Icon className="h-4 w-4" />
          <span>{rotulo}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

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
        {[{ titulo: 'Menu Principal', itens: menuItems }, { titulo: 'Conta', itens: itensConta }].map((grupo) => (
          <SidebarGroup key={grupo.titulo}>
            <SidebarGroupLabel className="overflow-hidden whitespace-nowrap font-display text-[11px] uppercase tracking-wider text-muted-foreground/70">{grupo.titulo}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {grupo.itens.map((item) => renderItem(item))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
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
