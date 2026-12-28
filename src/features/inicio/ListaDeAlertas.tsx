// Lista de alertas com link para onde resolver cada um; usada pelo cartão do Início e pelo painel do sino.
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import type { Alerta } from '@/shared/lib/alertas';

export function ListaDeAlertas({ alertas, aoEscolher }: { alertas: Alerta[]; aoEscolher?: () => void }) {
  return (
    <ul className="space-y-2">
      {alertas.map((a) => (
        <li key={a.tipo}>
          <Link
            to={a.rota}
            onClick={aoEscolher}
            className="flex min-h-11 items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <span className="min-w-0">
              <span className="block break-words font-medium">{a.titulo}</span>
              <span className="block break-words text-sm text-muted-foreground">{a.detalhe}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Aparece no lugar do "tudo em dia" (ou junto dos alertas) quando os orçamentos não puderam ser lidos. */
export function OrcamentoNaoVerificado() {
  return <p className="text-sm text-muted-foreground" role="status">Não foi possível verificar o orçamento.</p>;
}
