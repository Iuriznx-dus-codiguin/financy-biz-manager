// Obrigações dos próximos 12 meses. "Lançar" abre o formulário preenchido para virar conta a pagar.
import { useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { NovoLancamento } from '@/features/financeiro/modelo';
import { LancamentoForm } from '@/features/lancamentos/LancamentoForm';
import { formatarDataBR } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { calendarioFiscal, descricaoDaObrigacao, valorDoParametro, type ParametroUsado, type PerfilFiscal } from '@/shared/lib/fiscal';
import { dasEstimado, obrigacoesComSituacao } from '../apresentacao';
import { SeloEstimativa } from '../SeloEstimativa';
import type { ResumoFiscal } from '../useResumoFiscal';
import { CartaoFerramenta, Indisponivel } from './CartaoFerramenta';

export function CalendarioFiscal({ resumo, perfil }: { resumo: ResumoFiscal; perfil: PerfilFiscal }) {
  const [inicial, setInicial] = useState<Partial<NovoLancamento> | null>(null);
  // O diálogo não tem gatilho do Radix: o foco volta à mão para o botão que o abriu.
  const quemAbriu = useRef<HTMLButtonElement | null>(null);
  const { parametros, lancamentos, hoje } = resumo;
  const calendario = valorDoParametro(parametros, 'calendario_fiscal', hoje);
  const semGuia = perfil.regime === 'presumido' || perfil.regime === 'real';
  const itens = calendario
    ? obrigacoesComSituacao(
      calendarioFiscal(calendario.valor, perfil.regime, hoje),
      lancamentos.filter((l) => l.tipo === 'despesa'),
    ).map((o) => ({
      ...o,
      descricao: descricaoDaObrigacao(o),
      estimativa: o.pagamento && o.competencia
        ? dasEstimado({ ...resumo, perfil }, o.competencia)
        : { valor: null, usado: null },
    }))
    : [];
  // Um selo por parâmetro usado nos valores (o DAS-MEI muda de vigência na virada do ano).
  const selos = new Map<string, ParametroUsado>(
    itens.flatMap((i) => (i.estimativa.usado ? [[i.estimativa.usado.vigencia_inicio, i.estimativa.usado]] : [])),
  );

  const lancar = (item: (typeof itens)[number]) => setInicial({
    tipo: 'despesa',
    status: 'pendente',
    categoria: 'impostos',
    descricao: item.descricao,
    data: item.vencimento,
    ...(item.estimativa.valor !== null && { valor: item.estimativa.valor }),
  });

  const fechar = () => {
    setInicial(null);
    setTimeout(() => { if (quemAbriu.current?.isConnected) quemAbriu.current.focus(); }, 50);
  };

  return (
    <CartaoFerramenta titulo="Calendário fiscal" descricao="Vencimentos dos próximos 12 meses, sem ajuste de feriados.">
      {!calendario ? <Indisponivel /> : (
        <>
          {semGuia && (
            <p className="text-sm">Cadastre os vencimentos que seu contador informar como contas a pagar em Lançamentos.</p>
          )}
          {!semGuia && itens.length === 0 && <p className="text-sm">Nenhuma obrigação nos próximos 12 meses.</p>}
          {itens.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {itens.map((item) => (
                <li key={`${item.chave}-${item.vencimento}`} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium">{item.descricao}</p>
                    <p className="text-sm text-muted-foreground">
                      Vence em {formatarDataBR(item.vencimento)}{!item.pagamento && ' · declaração (lembrete)'}
                    </p>
                  </div>
                  {item.pagamento && (
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <span className="text-sm tabular-nums">
                        <span className="sr-only">Valor estimado: </span>
                        {item.estimativa.valor === null ? '—' : formatarBRL(item.estimativa.valor)}
                      </span>
                      {item.lancada ? (
                        <span className="inline-flex h-11 w-28 items-center justify-center gap-2 text-sm font-medium sm:h-10">
                          <Check aria-hidden="true" className="h-4 w-4" />Lançado
                        </span>
                      ) : (
                        <Button
                          variant="outline"
                          className="h-11 w-28 sm:h-10"
                          aria-label={`Lançar ${item.descricao}`}
                          onClick={(e) => { quemAbriu.current = e.currentTarget; lancar(item); }}
                        >
                          <Plus aria-hidden="true" className="mr-2 h-4 w-4" />Lançar
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {perfil.regime === 'mei' && !perfil.atividade_mei && (
            <p className="text-sm">Informe a atividade no perfil fiscal para estimar o valor do DAS-MEI.</p>
          )}
          <SeloEstimativa usado={calendario.usado} />
          {[...selos].map(([vigencia, usado]) => <SeloEstimativa key={vigencia} usado={usado} />)}
        </>
      )}
      {inicial && <LancamentoForm key={inicial.descricao} aberto aoFechar={fechar} inicial={inicial} />}
    </CartaoFerramenta>
  );
}
