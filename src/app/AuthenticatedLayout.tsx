import { Suspense, useEffect } from 'react';
import { Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/useAuth';
import { useOnboarding } from '@/features/onboarding/useOnboarding';
import { useAssinatura } from '@/features/assinatura/useAssinatura';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useIsMobile } from '@/hooks/use-mobile';
import { usePaymentSuccess } from '@/features/assinatura/usePaymentSuccess';
import { AppSidebar } from '@/app/navegacao/AppSidebar';
import { MobileSidebar } from '@/app/navegacao/MobileSidebar';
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

const CELEBRATE_FLAG = 'financy-onboarding-celebrate';

export const AuthenticatedLayout = () => {
  const { user, loading: authLoading } = useAuth();
  const { isOnboardingComplete, completeOnboarding, loading: onboardingLoading } = useOnboarding();
  const { bloqueada: isBlocked, carregando: subscriptionLoading } = useAssinatura();
  const { currentDashboard, reloadDashboards } = useDashboard();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();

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
          <div className="flex-1 flex flex-col min-w-0">
            <div className="lg:hidden">
              <MobileSidebar
                activeSection={activeSection}
                setActiveSection={handleSectionChange}
                disabled={isBlocked}
              />
            </div>
            {isBlocked && <SubscriptionBanners />}
            {activeSection === 'agentes-ia' ? (
              <main className="flex-1 overflow-hidden h-[calc(100dvh-3.5rem)] lg:h-screen">
                <Suspense fallback={<CarregandoPagina />}>
                  <Outlet />
                </Suspense>
              </main>
            ) : (
              <>
                <main className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6 xl:p-8 space-y-4 sm:space-y-6">
                  <Suspense fallback={<CarregandoPagina />}>
                    <Outlet />
                  </Suspense>
                </main>
                <Footer />
              </>
            )}
          </div>
        </div>
      </SidebarProvider>
      <ProductTour />
      {/* No celular o suporte fica no menu ("Suporte", grupo Conta): o botão flutuante cobriria o conteúdo e a barra inferior. */}
      {!isMobile && activeSection !== 'suporte' && <FloatingSupportButton />}
    </div>
  );
};
