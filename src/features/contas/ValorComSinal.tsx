// Valor em reais com o sinal também em texto e ícone (a cor sozinha não basta — WCAG 1.4.1).
import { TrendingDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatarBRL } from '@/shared/lib/dinheiro';

export function ValorComSinal({ valor, className }: { valor: number; className?: string }) {
  const negativo = valor < 0;
  return (
    <span className={cn('tabular-nums', negativo && 'text-red-600 dark:text-red-400', className)}>
      {negativo && (
        <>
          <TrendingDown aria-hidden="true" className="mr-1 inline h-4 w-4 align-[-2px]" />
          <span className="sr-only">Saldo negativo: </span>
        </>
      )}
      {formatarBRL(valor)}
    </span>
  );
}
