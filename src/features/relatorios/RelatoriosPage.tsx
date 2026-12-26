import { lazy, Suspense } from 'react';
import { Navigate } from 'react-router-dom';
import { CarregandoPagina } from '@/app/CarregandoPagina';
import { destinoDeRelatorios } from '@/app/rotas';
import { useUserContext } from '@/features/dashboards/useUserContext';

// Os gráficos só são baixados no perfil pessoal; no empresarial, o lugar dos relatórios é a DRE.
const RelatoriosPessoais = lazy(() => import('@/features/relatorios/RelatoriosPessoais'));

export default function RelatoriosPage() {
  const { currentDashboardType, loading } = useUserContext();
  // Antes de o perfil chegar, o tipo é o padrão ("personal"): esperar evita abrir a tela do modo errado.
  if (loading) return <CarregandoPagina />;
  const destino = destinoDeRelatorios(currentDashboardType);
  if (destino) return <Navigate to={destino} replace />;
  return (
    <Suspense fallback={<CarregandoPagina />}>
      <RelatoriosPessoais />
    </Suspense>
  );
}
