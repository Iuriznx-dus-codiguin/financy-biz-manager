// Cartão de crédito: fatura atual, fatura fechada a pagar e uso do limite.
import { CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { formatarBRL, percentual } from '@/shared/lib/dinheiro';
import { formatarDataBR } from '@/shared/lib/datas';
import type { ResumoCartao } from '@/shared/lib/cartao';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';

const ACAO = 'h-11 sm:h-9';

interface Props {
  conta: ContaFinanceira;
  /** Ausente quando o cartão ainda não tem fechamento/vencimento configurados. */
  resumo: ResumoCartao | null;
  temMovimento: boolean;
  aoEditar: () => void;
  aoPagar: () => void;
  aoArquivar: () => void;
  aoExcluir: () => void;
}

export function CartaoCard({ conta, resumo, temMovimento, aoEditar, aoPagar, aoArquivar, aoExcluir }: Props) {
  // Estornos podem deixar a fatura negativa; o cartão mostra no mínimo zero.
  const atual = Math.max(0, resumo?.atual.valor ?? 0);
  const fechada = Math.max(0, resumo?.fechada.valor ?? 0);
  const usado = Math.max(0, resumo?.limiteUsado ?? 0);
  const uso = conta.limite && conta.limite > 0 ? Math.min(100, Math.max(0, percentual(usado, conta.limite))) : 0;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <CreditCard aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
          <span className="min-w-0 truncate">{conta.nome}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {resumo ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border p-3">
              <p className="text-sm text-muted-foreground">Fatura atual</p>
              <p className="text-xl font-bold font-display tabular-nums">{formatarBRL(atual)}</p>
              <p className="text-xs text-muted-foreground">
                Fecha em {formatarDataBR(resumo.atual.fechamento)} · vence em {formatarDataBR(resumo.atual.vencimento)}
              </p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-sm text-muted-foreground">Fatura fechada</p>
              {fechada > 0 ? (
                <>
                  <p className="text-xl font-bold font-display tabular-nums text-red-600 dark:text-red-400">
                    <span className="sr-only">A pagar: </span>{formatarBRL(fechada)}
                  </p>
                  <p className="text-xs text-muted-foreground">A pagar até {formatarDataBR(resumo.fechada.vencimento)}</p>
                </>
              ) : (
                <>
                  <p className="text-xl font-bold font-display tabular-nums">{formatarBRL(0)}</p>
                  <p className="text-xs text-muted-foreground">Nada a pagar</p>
                </>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Informe o dia de fechamento e de vencimento em "Editar" para ver as faturas.</p>
        )}

        <div className="space-y-1.5">
          {conta.limite != null && conta.limite > 0 ? (
            <>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="text-muted-foreground">Limite usado</span>
                <span className="font-medium tabular-nums">{formatarBRL(usado)} de {formatarBRL(conta.limite)}</span>
              </div>
              <Progress
                value={uso}
                aria-label={`Limite usado do cartão ${conta.nome}: ${Math.round(uso)}%`}
                className={uso >= 90 ? 'h-2 [&>div]:bg-destructive' : 'h-2'}
              />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Limite não informado.</p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button className={ACAO} onClick={aoPagar} disabled={fechada <= 0}>Pagar fatura</Button>
          <Button variant="outline" className={ACAO} onClick={aoEditar}>Editar</Button>
          {temMovimento
            ? <Button variant="outline" className={ACAO} onClick={aoArquivar}>Arquivar</Button>
            : <Button variant="outline" className={`${ACAO} text-red-600 dark:text-red-400`} onClick={aoExcluir}>Excluir</Button>}
        </div>
      </CardContent>
    </Card>
  );
}
