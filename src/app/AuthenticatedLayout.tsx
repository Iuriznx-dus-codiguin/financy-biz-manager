import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/useAuth';
import { useOnboarding } from '@/features/onboarding/useOnboarding';
import { useAssinatura } from '@/features/assinatura/useAssinatura';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useIsMobile } from '@/hooks/use-mobile';
import { usePaymentSuccess } from '@/features/assinatura/usePaymentSuccess';
import { AppSidebar } from '@/app/navegacao/AppSidebar';
import { MobileSidebar } from '@/app/navegacao/MobileSidebar';
import { BarraInferior } from '@/app/navegacao/BarraInferior';
import { SinoDeAlertas } from '@/app/navegacao/SinoDeAlertas';
import { SidebarProvider } from '@/components/ui/sidebar';
import Footer from '@/app/Footer';
import { SubscriptionBanners } from '@/features/assinatura/SubscriptionBanners';
import { OnboardingFlow } from '@/features/onboarding/OnboardingFlow';
import { ProductTour } from '@/features/onboarding/tour/ProductTour';
import { FloatingSupportButton } from '@/features/suporte/FloatingSupportButton';
import { celebrate } from '@/shared/lib/celebration';
import { CarregandoPagina } from '@/app/CarregandoPagina';
import {
  isSectionAllowedWhenBlocked,
  isBusinessOnlySection,
  getRouteForSection,
  getSectionForRoute,
} from '@/app/rotas';

// O lançamento rápido (formulário, IA, foto) só baixa depois que o shell abre.
const LancamentoRapido = lazy(() => import('@/features/lancamentos/LancamentoRapido').then((m) => ({ default: m.LancamentoRapido })));

const CELEBRATE_FLAG = 'financy-onboarding-celebrate';

export const AuthenticatedLayout = () => {
  const { user, loading: authLoading } = useAuth();
  const { isOnboardingComplete, completeOnboarding, loading: onboardingLoading } = useOnboarding();
  const { bloqueada: isBlocked, carregando: subscriptionLoading } = useAssinatura();
  const { currentDashboard, reloadDashboards } = useDashboard();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const [menuAberto, setMenuAberto] = useState(false);
  const [lancarAberto, setLancarAberto] = useState(false);
  const refMais = useRef<HTMLButtonElement>(null);
  const refLancar = useRef<HTMLButtonElement>(null);
  // Se o menu foi aberto pela barra inferior, o foco volta para "Mais" (e não para o botão do cabeçalho).
  const menuAbertoPelaBarra = useRef(false);

  usePaymentSuccess(isBlocked);

  const activeSection = getSectionForRoute(location.pathname);

  // Bloquear navegação para seções empresariais se dashboard é pessoal
  useEffect(() => {
    if (currentDashboard?.type === 'personal' && isBusinessOnlySection(activeSection)) {
      navigate('/dashboard', { replace: true });
    }
  }, [currentDashboard, activeSection, navigate]);

  // Confetes pós-onboarding: a página já atualizou; agora soltamos o efeito
  // de forma equilibrada — duas rajadas laterais simétricas, dispara uma única vez.
  useEffect(() => {
    if (authLoading || onboardingLoading) return;
    if (!isOnboardingComplete) return;
    if (typeof window === 'undefined') return;
    if (sessionStorage.getItem(CELEBRATE_FLAG) !== '1') return;

    sessionStorage.removeItem(CELEBRATE_FLAG);
    celebrate({ dedupeKey: `onboarding:${user?.id ?? 'anon'}`, delay: 240 });
  }, [authLoading, onboardingLoading, isOnboardingComplete, user?.id]);

  const handleSectionChange = (section: string) => {
    if (isBlocked && !isSectionAllowedWhenBlocked(section)) return;
    if (currentDashboard?.type === 'personal' && isBusinessOnlySection(section)) {
      navigate('/dashboard', { replace: true });
      return;
    }
    navigate(getRouteForSection(section));
  };

  const abrirMenuPelaBarra = () => {
    menuAbertoPelaBarra.current = true;
    setMenuAberto(true);
  };
  const alterarMenu = (aberto: boolean) => {
    if (aberto) menuAbertoPelaBarra.current = false;
    setMenuAberto(aberto);
  };
  const devolverFocoAoMais = (evento: Event) => {
    if (!menuAbertoPelaBarra.current) return;
    menuAbertoPelaBarra.current = false;
    evento.preventDefault();
    refMais.current?.focus();
  };
  const devolverFocoAoLancar = (evento: Event) => {
    // Se a IA já abriu o formulário de confirmação, o foco é dele.
    if (!isMobile || document.querySelector('[role="dialog"]')) return;
    evento.preventDefault();
    refLancar.current?.focus();
  };
  const podeLancar = !isBlocked;
  // Sino do desktop (no celular ele fica na barra superior): no canto do conteúdo, sem criar uma barra nova.
  // Sem assinatura, os alertas levariam a telas bloqueadas.
  const sino = !isBlocked && <SinoDeAlertas className="hidden shrink-0 justify-end lg:flex" />;

  if (authLoading || onboardingLoading || subscriptionLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  if (user && !isOnboardingComplete) {
    return (
      <OnboardingFlow
        onComplete={async (dados) => {
          await completeOnboarding(dados);
          await reloadDashboards();
        }}
      />
    );
  }

  // Gating render-time: bloqueia o flash de UI antes do redirect via useEffect
  if (isBlocked && !isSectionAllowedWhenBlocked(activeSection)) {
    return <Navigate to="/assinatura" replace />;
  }

  return (
    <div className="min-h-screen bg-background">
      <SidebarProvider defaultOpen={false}>
        <div className="flex w-full">
          <AppSidebar
            activeSection={activeSection}
            setActiveSection={handleSectionChange}
            disabled={isBlocked}
          />
          {/* No Assistente, a coluna tem a altura da tela e a reserva da barra inferior (fixa, abaixo de md): o chat
              rola por dentro e o campo fica acima da barra, com ou sem aviso de assinatura no topo. */}
          <div
            className={
              activeSection === 'agentes-ia'
                ? 'flex h-dvh min-w-0 flex-1 flex-col overflow-hidden pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0'
                : 'flex-1 flex flex-col min-w-0'
            }
          >
            <div className="lg:hidden">
              <MobileSidebar
                activeSection={activeSection}
                setActiveSection={handleSectionChange}
                disabled={isBlocked}
                aberto={menuAberto}
                onAbertoChange={alterarMenu}
                onCloseAutoFocus={devolverFocoAoMais}
              />
            </div>
            {/* Sem acesso: avisos de bloqueio. Com acesso: renovação próxima, carência e cancelamento agendado. */}
            <SubscriptionBanners />
            {activeSection === 'agentes-ia' ? (
              <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {sino}
                <div className="min-h-0 flex-1">
                  <Suspense fallback={<CarregandoPagina />}>
                    <Outlet />
                  </Suspense>
                </div>
              </main>
            ) : (
              <>
                <main className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6 xl:p-8">
                  {/* Fora do space-y: escondido no celular, ele ainda somaria a margem ao conteúdo. */}
                  <div className="lg:-mt-2">{sino}</div>
                  <div className="space-y-4 sm:space-y-6">
                    <Suspense fallback={<CarregandoPagina />}>
                      <Outlet />
                    </Suspense>
                  </div>
                </main>
                <Footer />
                {/* Espaço para a barra inferior não cobrir o rodapé nem o último item (a barra só existe abaixo de md). */}
                <div aria-hidden="true" className="h-[calc(3.5rem+env(safe-area-inset-bottom))] shrink-0 md:hidden" />
              </>
            )}
          </div>
        </div>
      </SidebarProvider>
      <BarraInferior
        modo={currentDashboard?.type}
        disabled={isBlocked}
        setActiveSection={handleSectionChange}
        aoLancar={() => setLancarAberto(true)}
        aoAbrirMenu={abrirMenuPelaBarra}
        refLancar={refLancar}
        refMais={refMais}
      />
      {podeLancar && (
        <Suspense fallback={null}>
          <LancamentoRapido
            variante="flutuante"
            aberto={lancarAberto}
            onAbertoChange={setLancarAberto}
            gatilho={activeSection !== 'agentes-ia' && activeSection !== 'suporte'}
            onCloseAutoFocus={devolverFocoAoLancar}
          />
        </Suspense>
      )}
      <ProductTour />
      {/* No celular o suporte fica no menu ("Suporte", grupo Conta): o botão flutuante cobriria o conteúdo e a barra inferior. */}
      {!isMobile && activeSection !== 'suporte' && <FloatingSupportButton />}
    </div>
  );
};
