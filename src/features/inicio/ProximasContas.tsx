// "Próximas contas (7 dias)": pendentes de hoje até daqui a 7 dias, com "Marcar como pago/recebido" direto no Início.
// `pendentes` são todas as pendentes do perfil (o "Ver todas" as conta).
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, TrendingDown, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { Lancamento } from '@/features/financeiro/modelo';
import { MarcarComoPagoDialog } from '@/features/lancamentos/MarcarComoPagoDialog';
import { formatarDataBR, somarDias } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';

const JANELA_EM_DIAS = 7;
const LIMITE_NA_TELA = 5;

interface Props {
  pendentes: Lancamento[];
  contas: ContaFinanceira[];
  hoje: string;
}

export function ProximasContas({ pendentes, contas, hoje }: Props) {
  const [paraPagar, setParaPagar] = useState<Lancamento | null>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const limite = somarDias(hoje, JANELA_EM_DIAS);
  const proximas = pendentes
    .filter((l) => l.status === 'pendente' && l.data >= hoje && l.data <= limite)
    .sort((a, b) => (a.data === b.data ? a.id - b.id : a.data < b.data ? -1 : 1));
  const visiveis = proximas.slice(0, LIMITE_NA_TELA);
  // "Ver todas" abre Lançamentos com todas as pendentes, de qualquer data (vencidas e depois dos 7 dias também).
  const totalPendentes = pendentes.filter((l) => l.status === 'pendente').length;

  // A linha paga some da lista e leva o botão que tinha o foco: se o foco caiu no corpo, vai para o título do cartão.
  const aoFechar = () => {
    setParaPagar(null);
    window.setTimeout(() => {
      if (document.activeElement === document.body) tituloRef.current?.focus();
    }, 100);
  };

  return (
    <Card data-tutorial="proximas-contas">
      <CardHeader className="pb-3">
        <h2 ref={tituloRef} tabIndex={-1} className="font-display text-lg font-semibold leading-none tracking-tight outline-none">Próximas contas (7 dias)</h2>
      </CardHeader>
      <CardContent>
        {proximas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma conta a pagar ou receber nos próximos 7 dias.</p>
        ) : (
          <ul className="divide-y">
            {visiveis.map((l) => {
              const receita = l.tipo === 'receita';
              const Icone = receita ? TrendingUp : TrendingDown;
              return (
                <li key={`${l.tipo}-${l.id}`} className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <Icone aria-hidden="true" className={cn('mt-0.5 h-5 w-5 shrink-0', receita ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400')} />
                    <div className="min-w-0">
                      <p className="break-words font-medium">{l.descricao}</p>
                      <p className="text-sm text-muted-foreground">
                        {l.data === hoje ? 'Vence hoje' : `Vence em ${formatarDataBR(l.data)}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 pl-8 sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:pl-0">
                    <p className={cn('whitespace-nowrap font-semibold tabular-nums', receita ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400')}>
                      <span className="sr-only">{receita ? 'A receber: ' : 'A pagar: '}</span>
                      {receita ? '+' : '−'} {formatarBRL(l.valor)}
                    </p>
                    <Button variant="outline" className="h-11 w-full shrink-0 gap-1 sm:h-9 sm:w-auto" onClick={() => setParaPagar(l)}>
                      <Check aria-hidden="true" className="h-4 w-4" />
                      {receita ? 'Marcar como recebido' : 'Marcar como pago'}
                      <span className="sr-only">: {l.descricao}</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {totalPendentes > visiveis.length && (
          <p className="mt-3 text-sm">
            <Link to="/lancamentos?situacao=pendente&periodo=todos" className="inline-flex min-h-11 items-center font-medium text-green-700 underline-offset-4 dark:text-green-400 hover:underline sm:min-h-0">
              Ver todas as pendentes ({totalPendentes})
            </Link>
          </p>
        )}
      </CardContent>
      <MarcarComoPagoDialog lancamento={paraPagar} contas={contas} onFechar={aoFechar} />
    </Card>
  );
}
