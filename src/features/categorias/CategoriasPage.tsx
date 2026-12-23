import { Navigate } from 'react-router-dom';

/** As categorias ficam em Configurações; o endereço antigo continua valendo. */
export default function CategoriasPage() {
  return <Navigate to="/configuracoes#categorias" replace />;
}
