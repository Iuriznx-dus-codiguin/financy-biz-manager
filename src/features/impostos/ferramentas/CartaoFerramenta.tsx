// Moldura comum das ferramentas fiscais e o aviso de parâmetro ausente ou inválido.
import { useId, type ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { PARAMETRO_INDISPONIVEL } from '../apresentacao';

export function CartaoFerramenta({ titulo, descricao, children }: { titulo: string; descricao?: string; children: ReactNode }) {
  const id = useId();
  return (
    <Card role="region" aria-labelledby={id} className="min-w-0">
      <CardContent className="space-y-4 p-4 sm:p-6">
        <div>
          <h2 id={id} className="font-display text-lg font-semibold">{titulo}</h2>
          {descricao && <p className="text-sm text-muted-foreground">{descricao}</p>}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

export const Indisponivel = () => <p className="text-sm font-medium">{PARAMETRO_INDISPONIVEL}</p>;

export function Numero({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{rotulo}</dt>
      <dd className="font-display text-xl font-bold tabular-nums tracking-tight">{children}</dd>
    </div>
  );
}
