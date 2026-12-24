// Aviso que acompanha todo número fiscal: é estimativa, de onde veio o parâmetro e desde quando vale.
import { Info } from 'lucide-react';
import type { ParametroUsado } from '@/shared/lib/fiscal';
import { textoDoSelo } from './apresentacao';

export function SeloEstimativa({ usado }: { usado: ParametroUsado }) {
  return (
    <p className="flex items-start gap-2 rounded-md bg-muted/60 p-2 text-xs text-muted-foreground">
      <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 break-words">{textoDoSelo(usado)}</span>
    </p>
  );
}
