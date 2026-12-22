// Valor em reais com o sinal também em texto e ícone (a cor sozinha não basta — WCAG 1.4.1).
import { TrendingDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatarBRL } from '@/shared/lib/dinheiro';

export function ValorComSinal({ valor, className, rotuloNegativo = 'Saldo negativo: ' }: { valor: number; className?: string; rotuloNegativo?: string }) {
  const negativo = valor < 0;
  return (
    <span className={cn('whitespace-nowrap tabular-nums', negativo && 'text-red-600 dark:text-red-400', className)}>
      {negativo && (
        <>
          <TrendingDown aria-hidden="true" className="mr-1 inline h-4 w-4 align-[-2px]" />
          <span className="sr-only">{rotuloNegativo}</span>
        </>
      )}
      {formatarBRL(valor)}
    </span>
  );
}
