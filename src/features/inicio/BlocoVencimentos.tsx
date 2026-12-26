// "Vencimentos" no Início empresarial: atrasados e o que há para pagar e receber nos próximos 7 dias.
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { formatarBRL } from '@/shared/lib/dinheiro';
import type { LancamentoRegra } from '@/shared/lib/financeiro';
import { resumoDeVencimentos } from './empresarial';

const LINK = 'inline-flex min-h-11 items-center font-medium text-green-700 underline-offset-4 hover:underline dark:text-green-400 sm:min-h-0';

export function BlocoVencimentos({ regras, hoje }: { regras: LancamentoRegra[]; hoje: string }) {
  const { atrasados, pagar7, receber7 } = resumoDeVencimentos(regras.filter((l) => l.status === 'pendente'), hoje);

  return (
    <Card>
      <CardHeader className="pb-3">
        <h2 className="font-display text-lg font-semibold leading-none tracking-tight">Vencimentos</h2>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm">
          <span className={atrasados.quantidade > 0 ? 'font-medium text-red-600 dark:text-red-400' : ''}>
            {atrasados.quantidade} {atrasados.quantidade === 1 ? 'atrasado' : 'atrasados'} ({formatarBRL(atrasados.valor)})
          </span>
          {' · '}próximos 7 dias: pagar {formatarBRL(pagar7)} · receber {formatarBRL(receber7)}
        </p>
        <ul className="flex flex-wrap gap-x-4 text-sm">
          {atrasados.quantidade > 0 && (
            <li><Link to="/lancamentos?situacao=vencida&periodo=todos" className={LINK}>Ver atrasados</Link></li>
          )}
          <li><Link to="/lancamentos?tipo=despesa&situacao=pendente&periodo=todos" className={LINK}>Ver a pagar</Link></li>
          <li><Link to="/lancamentos?tipo=receita&situacao=pendente&periodo=todos" className={LINK}>Ver a receber</Link></li>
        </ul>
      </CardContent>
    </Card>
  );
}
