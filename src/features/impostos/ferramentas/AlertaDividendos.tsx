// Distribuição de lucros do mês por pessoa, com aviso para quem passou do limite da retenção.
import { AlertTriangle } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatarPercentual } from '@/features/dre/apresentacao';
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import { useIsMobile } from '@/hooks/use-mobile';
import { inicioDoMes } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { distribuicoesNoMes, valorDoParametro } from '@/shared/lib/fiscal';
import { SeloEstimativa } from '../SeloEstimativa';
import type { ResumoFiscal } from '../useResumoFiscal';
import { CartaoFerramenta, Indisponivel } from './CartaoFerramenta';

export function AlertaDividendos({ resumo }: { resumo: ResumoFiscal }) {
  const celular = useIsMobile();
  const { parametros, lancamentos, hoje } = resumo;
  const mes = inicioDoMes(hoje);
  const regra = valorDoParametro(parametros, 'dividendos_retencao', hoje);
  const pessoas = regra ? distribuicoesNoMes(lancamentos, mes, regra.valor) : [];
  const acima = pessoas.filter((p) => p.acimaDoLimite);

  return (
    <CartaoFerramenta titulo="Distribuição de lucros" descricao={`Lucros distribuídos em ${nomeDoMes(mes)}, por pessoa.`}>
      {!regra ? <Indisponivel /> : (
        <>
          {pessoas.length === 0 ? <p className="text-sm">Nenhuma distribuição de lucros neste mês.</p>
            : celular ? (
              <ul className="divide-y rounded-lg border">
                {pessoas.map((p) => (
                  <li key={p.pessoa} className="flex items-baseline justify-between gap-3 p-3 text-sm">
                    <span className="min-w-0 break-words font-medium">{p.pessoa}</span>
                    <span className="whitespace-nowrap tabular-nums">{formatarBRL(p.total)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead scope="col">Pessoa</TableHead><TableHead scope="col" className="text-right">Total no mês</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {pessoas.map((p) => (
                    <TableRow key={p.pessoa}>
                      <TableCell className="font-medium">{p.pessoa}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatarBRL(p.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          {acima.length > 0 && (
            <ul className="space-y-2" role="status">
              {acima.map((p) => (
                <li key={p.pessoa} className="flex items-start gap-2 rounded-md border border-destructive/50 p-3 text-sm">
                  <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span className="min-w-0 break-words">
                    <strong>{p.pessoa}</strong> passou de {formatarBRL(regra.valor.limite_mensal)} no mês. Retenção estimada
                    de {formatarPercentual(regra.valor.aliquota)}: {formatarBRL(p.retencaoEstimada)}.
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-muted-foreground">
            No Simples Nacional a aplicação dessa retenção ainda é discutida; confirme com seu contador.
          </p>
          <SeloEstimativa usado={regra.usado} />
        </>
      )}
    </CartaoFerramenta>
  );
}
