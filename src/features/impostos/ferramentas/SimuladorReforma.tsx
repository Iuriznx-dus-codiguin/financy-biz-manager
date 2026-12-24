// CBS e IBS ano a ano e, no regime normal, a simulação sobre os últimos 12 meses.
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatarPercentual } from '@/features/dre/apresentacao';
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import { SeletorDeMes } from '@/features/orcamento/SeletorDeMes';
import { formatarDataBR, inicioDoMes } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import {
  baseDaReforma, linhaDoTempoReforma, parametroDaReformaNoAno, simularReforma, type PerfilFiscal,
} from '@/shared/lib/fiscal';
import { PARAMETRO_INDISPONIVEL } from '../apresentacao';
import { SeloEstimativa } from '../SeloEstimativa';
import type { ResumoFiscal } from '../useResumoFiscal';
import { CartaoFerramenta, Indisponivel, Numero } from './CartaoFerramenta';

const ANOS = Array.from({ length: 8 }, (_, i) => 2026 + i);

export function SimuladorReforma({ resumo, perfil }: { resumo: ResumoFiscal; perfil: PerfilFiscal }) {
  const { parametros, lancamentos, personalizadas, hoje } = resumo;
  const [ano, setAno] = useState(() => Math.min(Math.max(Number(hoje.slice(0, 4)), ANOS[0]), ANOS[ANOS.length - 1]));
  const [mes, setMes] = useState(() => inicioDoMes(hoje));
  const linha = linhaDoTempoReforma(parametros);
  // A linha do tempo e a simulação saem do mesmo parâmetro: se a linha recusou o ano, não há simulação.
  const doAno = linha.find((l) => l.ano === ano);
  const parametro = doAno ? parametroDaReformaNoAno(parametros, ano) : null;
  const comNumeros = perfil.regime === 'presumido' || perfil.regime === 'real';
  const base = comNumeros ? baseDaReforma(lancamentos, mes, personalizadas) : null;
  const simulacao = doAno && base ? simularReforma(doAno, base) : null;

  return (
    <CartaoFerramenta titulo="Reforma tributária (CBS e IBS)" descricao="O que muda em cada ano da transição.">
      <div className="space-y-2 sm:w-40">
        <Label htmlFor="reforma-ano">Ano</Label>
        <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
          <SelectTrigger id="reforma-ano" className="h-11 sm:h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            {ANOS.map((a) => <SelectItem key={a} value={String(a)} className="h-11 sm:h-9">{a}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <ol className="divide-y rounded-lg border" aria-label="Linha do tempo da reforma">
        {ANOS.map((a) => {
          const marco = linha.find((l) => l.ano === a);
          const usado = parametroDaReformaNoAno(parametros, a);
          return (
            <li key={a} aria-current={a === ano ? 'true' : undefined} className={`space-y-1 p-3 text-sm ${a === ano ? 'bg-muted/60' : ''}`}>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold tabular-nums">{a}</span>
                {marco && <span className="tabular-nums">CBS {formatarPercentual(marco.cbs)} · IBS {formatarPercentual(marco.ibs)}</span>}
                {marco?.provisorio && <Badge variant="outline">Provisório</Badge>}
              </p>
              {marco && usado ? (
                <>
                  <p>{marco.marco}</p>
                  {/* O ano escolhido traz o selo completo abaixo. */}
                  {a !== ano && (
                    <p className="text-xs text-muted-foreground">
                      Fonte: {marco.fonte.replace(/\.+\s*$/, '')}. Vigente desde {formatarDataBR(usado.vigencia_inicio)}.
                    </p>
                  )}
                </>
              ) : <p className="font-medium">{PARAMETRO_INDISPONIVEL}</p>}
            </li>
          );
        })}
      </ol>

      {comNumeros ? (
        <div className="space-y-3">
          <h3 className="font-semibold">Simulação de {ano}</h3>
          <p className="text-sm text-muted-foreground">
            Vendas e compras pagas com crédito nos 12 meses até {nomeDoMes(mes)}.
          </p>
          <div className="sm:flex sm:justify-start"><SeletorDeMes mes={mes} aoMudar={setMes} /></div>
          {!simulacao || !base ? <Indisponivel /> : (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-live="polite">
              <Numero rotulo="Vendas">{formatarBRL(base.vendas)}</Numero>
              <Numero rotulo="Compras com crédito">{formatarBRL(base.compras)}</Numero>
              <Numero rotulo={`Débito (${formatarPercentual(simulacao.aliquota)})`}>{formatarBRL(simulacao.debito)}</Numero>
              <Numero rotulo="Crédito">{formatarBRL(simulacao.credito)}</Numero>
              <Numero rotulo={simulacao.devido < 0 ? 'Saldo credor' : 'A pagar'}>{formatarBRL(Math.abs(simulacao.devido))}</Numero>
            </dl>
          )}
        </div>
      ) : (
        <div className="space-y-2 text-sm">
          <p>
            No Simples Nacional há dois caminhos: no regime normal, a CBS e o IBS ficam dentro do DAS; no híbrido, são
            recolhidos por fora, com débito e crédito.
          </p>
          <p>
            Isso pesa nas vendas para empresas: o cliente que é empresa aproveita mais crédito no híbrido; no regime
            normal, o crédito dele se limita ao que foi recolhido no DAS.
          </p>
          <p>Converse com seu contador sobre o que vale para {perfil.regime === 'mei' ? 'o MEI' : 'a sua empresa'}.</p>
        </div>
      )}

      {parametro && (
        <SeloEstimativa usado={{ fonte: parametro.fonte, vigencia_inicio: parametro.vigencia_inicio, provisorio: parametro.provisorio }} />
      )}
    </CartaoFerramenta>
  );
}
