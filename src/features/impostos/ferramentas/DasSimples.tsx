// Alíquota efetiva do Simples e quanto guardar para o próximo DAS.
import { formatarPercentual } from '@/features/dre/apresentacao';
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import { formatarDataBR, inicioDoMes } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import type { PerfilFiscal } from '@/shared/lib/fiscal';
import { detalheDoSimples, proximaGuia } from '../apresentacao';
import { SeloEstimativa } from '../SeloEstimativa';
import type { ResumoFiscal } from '../useResumoFiscal';
import { CartaoFerramenta, Indisponivel, Numero } from './CartaoFerramenta';

export function DasSimples({ resumo, perfil }: { resumo: ResumoFiscal; perfil: PerfilFiscal }) {
  const contexto = { ...resumo, perfil };
  // Sem calendário, vale o mês corrente.
  const guia = proximaGuia(contexto);
  const competencia = guia?.competencia ?? inicioDoMes(resumo.hoje);
  const detalhe = detalheDoSimples(contexto, competencia);
  const mes = nomeDoMes(competencia);

  return (
    <CartaoFerramenta titulo="DAS do Simples" descricao={`Competência ${mes}.`}>
      {!perfil.anexo_simples ? <p className="text-sm">Informe o anexo no perfil fiscal para calcular o DAS.</p>
        : !detalhe ? <Indisponivel />
          : (
            <>
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Numero rotulo="Receita dos 12 meses anteriores">{formatarBRL(detalhe.rbt12)}</Numero>
                <Numero rotulo={`Faixa do Anexo ${perfil.anexo_simples}`}>
                  {detalhe.aliquota ? `${detalhe.aliquota.faixa}ª` : '—'}
                </Numero>
                <Numero rotulo="Alíquota efetiva">{formatarPercentual(detalhe.aliquota?.efetiva ?? null)}</Numero>
              </dl>
              {detalhe.provisao === null ? (
                <p role="status" className="font-medium text-red-600 dark:text-red-400">Receita acima do limite do Simples Nacional.</p>
              ) : (
                <div className="space-y-1">
                  <p role="status" className="font-medium">
                    Guarde {formatarBRL(detalhe.provisao)} para o DAS de {mes}
                    {guia ? `, que vence em ${formatarDataBR(guia.vencimento)}` : ''}.
                  </p>
                  <p className="text-sm text-muted-foreground">Sobre {formatarBRL(detalhe.receitaDoMes)} de receita no mês.</p>
                  {detalhe.rbt12 === 0 && (
                    <p className="text-sm text-muted-foreground">Sem receita nos 12 meses anteriores: vale a alíquota nominal da 1ª faixa.</p>
                  )}
                </div>
              )}
              <SeloEstimativa usado={detalhe.usado} />
            </>
          )}
    </CartaoFerramenta>
  );
}
