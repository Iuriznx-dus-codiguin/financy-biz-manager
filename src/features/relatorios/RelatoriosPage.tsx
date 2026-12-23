import { lazy, Suspense } from 'react';
import { CarregandoPagina } from '@/app/CarregandoPagina';
import { useUserContext } from '@/features/dashboards/useUserContext';

// Cada modo carrega só o seu código: a tela empresarial (até a fase 3) traz o jsPDF junto.
const RelatoriosPessoais = lazy(() => import('@/features/relatorios/RelatoriosPessoais'));
const Relatorios = lazy(() => import('@/features/relatorios/Relatorios'));

export default function RelatoriosPage() {
  const { currentDashboardType, loading } = useUserContext();
  // Antes de o perfil chegar, o tipo é o padrão ("personal"): esperar evita abrir a tela do modo errado.
  if (loading) return <CarregandoPagina />;
  return (
    <Suspense fallback={<CarregandoPagina />}>
      {currentDashboardType === 'personal' ? <RelatoriosPessoais /> : <Relatorios />}
    </Suspense>
  );
}
