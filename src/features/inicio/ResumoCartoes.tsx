// "Cartões": fatura atual e fechamento de cada cartão ativo; leva para Contas e cartões.
import { Link } from 'react-router-dom';
import { CreditCard } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ehCartao } from '@/features/contas/tipos';
import { formatarDataBR } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import type { ResumoCartao } from '@/shared/lib/cartao';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';

interface Props {
  contas: ContaFinanceira[];
  resumos: Map<string, ResumoCartao | null>;
}

export function ResumoCartoes({ contas, resumos }: Props) {
  const cartoes = contas.filter((c) => ehCartao(c) && !c.arquivada);

  return (
    <Card>
      <CardHeader className="pb-3">
        <h2 className="font-display text-lg font-semibold leading-none tracking-tight">Cartões</h2>
      </CardHeader>
      <CardContent>
        {cartoes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Você ainda não tem cartões.{' '}
            <Link to="/contas" className="font-medium text-green-700 underline-offset-4 dark:text-green-400 hover:underline">Cadastre um em Contas e cartões</Link>.
          </p>
        ) : (
          <ul className="divide-y">
            {cartoes.map((c) => {
              const resumo = resumos.get(c.id) ?? null;
              return (
                <li key={c.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-start gap-3">
                    <CreditCard aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{c.nome}</p>
                      <p className="text-sm text-muted-foreground">
                        {resumo ? `Fecha em ${formatarDataBR(resumo.atual.fechamento)}` : 'Informe fechamento e vencimento'}
                      </p>
                    </div>
                  </div>
                  {resumo && (
                    <div className="shrink-0 text-right">
                      <p className="font-semibold tabular-nums">{formatarBRL(Math.max(0, resumo.atual.valor))}</p>
                      <p className="text-xs text-muted-foreground">fatura atual</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {cartoes.length > 0 && (
          <p className="mt-3 text-sm">
            <Link to="/contas" className="inline-flex min-h-11 items-center font-medium text-green-700 underline-offset-4 dark:text-green-400 hover:underline sm:min-h-0">
              Ver contas e cartões
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
