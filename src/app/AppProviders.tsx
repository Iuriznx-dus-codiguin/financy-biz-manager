import { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@/features/configuracoes/useTheme';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthProvider } from '@/features/auth/useAuth';
import { SettingsProvider } from '@/features/configuracoes/useSettings';
import { OnboardingProvider } from '@/features/onboarding/useOnboarding';
import { ProductTourProvider } from '@/features/onboarding/tour/useProductTour';
import { DashboardProvider } from '@/features/dashboards/useDashboard';
import { UserContextProvider } from '@/features/dashboards/useUserContext';
import { AppProvider } from '@/features/financeiro/AppContext';
import { queryClient } from './queryClient';

export const AppProviders = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <TooltipProvider>
        <AuthProvider>
          <SettingsProvider>
            <OnboardingProvider>
              <DashboardProvider>
                <ProductTourProvider>
                  <UserContextProvider>
                    <AppProvider>{children}</AppProvider>
                  </UserContextProvider>
                </ProductTourProvider>
              </DashboardProvider>
            </OnboardingProvider>
          </SettingsProvider>
        </AuthProvider>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);
