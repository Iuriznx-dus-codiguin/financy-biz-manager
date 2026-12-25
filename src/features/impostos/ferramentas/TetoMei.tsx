// Faturamento do ano contra o teto do MEI.
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { formatarPercentual } from '@/features/dre/apresentacao';
import { formatarTolerancia } from '@/shared/lib/alertas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { valorDoParametro, type FaixaTetoMei } from '@/shared/lib/fiscal';
import { SeloEstimativa } from '../SeloEstimativa';
import type { ResumoFiscal } from '../useResumoFiscal';
import { CartaoFerramenta, Indisponivel, Numero } from './CartaoFerramenta';

export function TetoMei({ resumo }: { resumo: ResumoFiscal }) {
  const { teto, parametros, hoje } = resumo;
  const ano = hoje.slice(0, 4);
  const tolerancia = valorDoParametro(parametros, 'mei_teto', hoje)?.valor.tolerancia ?? 0;
  const textos: Record<FaixaTetoMei, string> = {
    ok: 'Dentro do teto.',
    atencao: 'Atenção: perto do teto',
    excedido: 'Passou do teto: o desenquadramento vale a partir de janeiro',
    retroativo: `Passou mais de ${formatarTolerancia(tolerancia)}: o desenquadramento é retroativo ao início do ano`,
  };
  const passou = teto?.faixa === 'excedido' || teto?.faixa === 'retroativo';
  const Icone = teto?.faixa === 'ok' ? CheckCircle2 : AlertTriangle;

  return (
    <CartaoFerramenta titulo="Teto do MEI" descricao={`Receitas brutas recebidas em ${ano}.`}>
      {!teto ? <Indisponivel /> : (
        <>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Numero rotulo={`Faturamento de ${ano}`}>{formatarBRL(teto.faturamento)}</Numero>
            <Numero rotulo={`Limite de ${ano}`}>{formatarBRL(teto.limite)}</Numero>
          </dl>
          <div className="space-y-2">
            <Progress
              className="h-3 motion-reduce:[&>*]:transition-none"
              value={Math.min(100, teto.percentual * 100)}
              aria-label="Uso do teto do MEI"
              aria-valuenow={Math.round(Math.min(100, teto.percentual * 100))}
              aria-valuetext={`${formatarPercentual(teto.percentual)} do teto`}
            />
            <p className="text-sm tabular-nums">{formatarPercentual(teto.percentual)} do teto</p>
          </div>
          <p role="status" className={`flex items-start gap-2 text-sm font-medium ${passou ? 'text-red-600 dark:text-red-400' : ''}`}>
            <Icone aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            {textos[teto.faixa]}
          </p>
          <SeloEstimativa usado={teto.usado} />
        </>
      )}
    </CartaoFerramenta>
  );
}
