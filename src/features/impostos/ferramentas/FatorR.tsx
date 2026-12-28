// Folha e pró-labore sobre a receita dos 12 meses: a meta que leva do Anexo V para o III.
import { formatarPercentual } from '@/features/dre/apresentacao';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { SeloEstimativa } from '../SeloEstimativa';
import type { ResumoFiscal } from '../useResumoFiscal';
import { CartaoFerramenta, Indisponivel, Numero } from './CartaoFerramenta';

export function FatorR({ resumo }: { resumo: ResumoFiscal }) {
  const fator = resumo.fatorR;
  return (
    <CartaoFerramenta titulo="Fator R" descricao="Folha e pró-labore divididos pela receita, nos 12 meses anteriores a este.">
      {!fator ? <Indisponivel /> : (
        <>
          <dl className="grid grid-cols-2 gap-3">
            <Numero rotulo="Fator R atual">{formatarPercentual(fator.fator)}</Numero>
            <Numero rotulo="Meta">{formatarPercentual(fator.meta)}</Numero>
          </dl>
          <p role="status" className="font-medium">
            {fator.fator === null
              ? 'Sem receita nos 12 meses anteriores: ainda não há Fator R.'
              : fator.atingido
                ? 'Meta atingida: a empresa fica no Anexo III.'
                : `Faltam cerca de ${formatarBRL(fator.faltaPorMes)} por mês de pró-labore ou folha`}
          </p>
          <p className="text-sm text-muted-foreground">
            Folha e pró-labore: {formatarBRL(fator.folha12)} · Receita: {formatarBRL(fator.rbt12)}
          </p>
          <SeloEstimativa usado={fator.usado} />
        </>
      )}
    </CartaoFerramenta>
  );
}
