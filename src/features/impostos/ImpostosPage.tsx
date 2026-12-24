import { Navigate } from 'react-router-dom';
import { CarregandoPagina } from '@/app/CarregandoPagina';
import { useDashboard } from '@/features/dashboards/useDashboard';
import ImpostosEmpresariais from '@/features/impostos/ImpostosEmpresariais';

export default function ImpostosPage() {
  // Pelo perfil em si, e não pelo useUserContext: este assume "pessoal" enquanto os perfis carregam.
  const { currentDashboard, loading } = useDashboard();
  if (!currentDashboard && loading) return <CarregandoPagina />;
  // No pessoal, contas e compromissos viraram despesas: o endereço antigo abre a lista já filtrada.
  if (currentDashboard?.type === 'personal') {
    return <Navigate to="/lancamentos?categoria=impostos-taxas&periodo=todos" replace />;
  }
  return <ImpostosEmpresariais />;
}
