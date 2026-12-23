import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Menu, Sun, Moon, X, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { useTheme } from '@/features/configuracoes/useTheme';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useAssinatura } from '@/features/assinatura/useAssinatura';
import { useAuth } from '@/features/auth/useAuth';
import { MENU_CONTA, MENU_ITEMS, getRouteForSection, getSectionForRoute, isSectionAllowedWhenBlocked, itensDoMenu, rotuloDoMenu } from '@/app/rotas';
import { ICONES_DO_MENU } from './iconesDoMenu';
import { SinoDeAlertas } from './SinoDeAlertas';

import financyLogoLight from '@/assets/financy-logo-light.png';
import financyLogoDark from '@/assets/financy-logo-new-dark.png';

// Agrupamento semântico
const MENU_GROUPS = [
  { label: 'Principal', ids: ['painel'] },
  { label: 'Financeiro', ids: ['lancamentos', 'contas', 'orcamento', 'impostos'] },
  { label: 'Gestão', ids: ['equipe', 'metas', 'relatorios', 'fechamento'] },
  { label: 'Ferramentas', ids: ['agentes-ia'] },
  { label: 'Conta', ids: MENU_CONTA },
];

interface MobileSidebarProps {
  activeSection: string;
  setActiveSection: (section: string) => void;
  disabled?: boolean;
  /** Controle de fora (o "Mais" da barra inferior abre o mesmo menu). Sem eles, o menu cuida do próprio estado. */
  aberto?: boolean;
  onAbertoChange?: (aberto: boolean) => void;
  /** Chamado quando o menu termina de fechar; permite devolver o foco a quem o abriu. */
  onCloseAutoFocus?: (evento: Event) => void;
}

export const MobileSidebar: React.FC<MobileSidebarProps> = ({ activeSection, setActiveSection, disabled = false, aberto, onAbertoChange, onCloseAutoFocus }) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { currentDashboard } = useDashboard();
  const { nomePlano, ativa } = useAssinatura();
  const { user, signOut } = useAuth();
  const [abertoInterno, setAbertoInterno] = React.useState(false);
  const open = aberto ?? abertoInterno;
  const setOpen = onAbertoChange ?? setAbertoInterno;
  const navigate = useNavigate();
  const location = useLocation();
  
  const isDarkTheme = resolvedTheme === 'dark';
  const financyLogo = isDarkTheme ? financyLogoDark : financyLogoLight;
  const currentSection = getSectionForRoute(location.pathname);

  const visibleIds = new Set([...itensDoMenu(currentDashboard?.type).map(item => item.id), ...MENU_CONTA]);

  const handleThemeToggle = () => toggleTheme();

  const handleMenuClick = (section: string) => {
    if (disabled && !isSectionAllowedWhenBlocked(section)) return;
    navigate(getRouteForSection(section));
    setActiveSection(section);
    setOpen(false);
  };

  const userEmail = user?.email || '';
  const userName = user?.user_metadata?.full_name || userEmail.split('@')[0] || 'Usuário';

  return (
    <div className="lg:hidden flex items-center justify-between py-2 px-3 bg-background border-b">
      <div className="flex items-center max-w-[180px]">
        <img src={financyLogo} alt="Financy" className="h-14 w-full object-contain object-left" />
      </div>
      
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" onClick={handleThemeToggle} className="h-11 w-11" data-tutorial="mobile-theme-toggle" aria-label={isDarkTheme ? 'Mudar para o modo claro' : 'Mudar para o modo escuro'}>
          {isDarkTheme ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </Button>

        {/* Sem assinatura, os alertas levariam a telas bloqueadas. */}
        {!disabled && <SinoDeAlertas />}
        
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-11 w-11" data-tutorial="mobile-menu-trigger" aria-label="Abrir menu">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[300px] sm:w-[340px] flex flex-col p-0 gap-0 [&>button]:hidden" onCloseAutoFocus={onCloseAutoFocus}>
            <SheetTitle className="sr-only">Menu</SheetTitle>
            {/* Header com perfil */}
            <div className="px-4 pt-5 pb-3 space-y-3">
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-sm font-semibold text-foreground truncate tracking-tight">{userName}</p>
                  <p className="text-xs text-muted-foreground truncate">{userEmail}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5 shrink-0">
                    {ativa ? nomePlano ?? 'Assinante' : 'Sem plano'}
                  </Badge>
                  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" onClick={() => setOpen(false)} aria-label="Fechar menu">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {/* Dashboard type indicator */}
              {currentDashboard && (
                <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-muted/50">
                  <span className="text-[11px] text-muted-foreground">Dashboard:</span>
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                    {currentDashboard.type === 'personal' ? '👤 Pessoal' : '🏢 Empresarial'}
                  </Badge>
                  <span className="text-[11px] text-foreground truncate flex-1">{currentDashboard.name}</span>
                </div>
              )}
            </div>

            <Separator />

            {/* Menu agrupado */}
            <div className="flex-1 overflow-y-auto py-2">
              {MENU_GROUPS.map((group) => {
                const groupItems = MENU_ITEMS.filter(item => group.ids.includes(item.id) && visibleIds.has(item.id));
                if (groupItems.length === 0) return null;

                return (
                  <div key={group.label} className="px-3 mb-1">
                    <p className="font-display text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70 px-3 py-2">
                      {group.label}
                    </p>
                    {groupItems.map((item) => {
                      const Icon = ICONES_DO_MENU[item.id] || ICONES_DO_MENU.painel;
                      const isActive = currentSection === item.id;
                      const isAllowed = !disabled || isSectionAllowedWhenBlocked(item.id);
                      return (
                        <button
                          key={item.id}
                          onClick={() => handleMenuClick(item.id)}
                          disabled={!isAllowed}
                          aria-current={isActive ? 'page' : undefined}
                          className={`
                            w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium
                            transition-all duration-150 active:scale-[0.98]
                            ${isActive
                              ? 'bg-primary/10 text-primary'
                              : 'text-foreground hover:bg-accent'
                            }
                            ${!isAllowed ? 'opacity-30 pointer-events-none' : ''}
                          `}
                        >
                          <div className={`
                            flex items-center justify-center h-8 w-8 rounded-md shrink-0
                            ${isActive ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}
                          `}>
                            <Icon className="h-4 w-4" />
                          </div>
                          <span>{rotuloDoMenu(item, currentDashboard?.type)}</span>
                          {isActive && (
                            <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Footer com tema e logout */}
            <Separator />
            <div className="px-3 py-3 space-y-1">
              <button
                onClick={handleThemeToggle}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:bg-accent transition-colors"
              >
                <div className="flex items-center justify-center h-8 w-8 rounded-md bg-muted">
                  {isDarkTheme ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </div>
                <span>{isDarkTheme ? 'Modo Claro' : 'Modo Escuro'}</span>
              </button>
              <button
                onClick={() => { setOpen(false); signOut(); }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-destructive hover:bg-destructive/10 transition-colors"
              >
                <div className="flex items-center justify-center h-8 w-8 rounded-md bg-destructive/10">
                  <LogOut className="h-4 w-4" />
                </div>
                <span>Sair</span>
              </button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  );
};
