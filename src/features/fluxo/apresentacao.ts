// Textos e tabelas do Fluxo de caixa: o que a tela e as exportações mostram.
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import { diaDaSemana, formatarDataBR } from '@/shared/lib/datas';
import { somarCampo } from '@/shared/lib/dinheiro';
import type { DiaProjecao, Granularidade, LinhaFluxo, Projecao } from '@/shared/lib/fluxoCaixa';
import type { SheetSpec } from '@/shared/lib/spreadsheetIO';

export const CABECALHO_FLUXO = ['Período', 'Saldo inicial', 'Entradas', 'Saídas', 'Saldo final', 'Entradas previstas', 'Saídas previstas'];
export const CABECALHO_PROJECAO = ['Data', 'Entradas', 'Saídas', 'Saldo'];

/** Diário: só os dias com realizado ou previsto. */
export function linhasComMovimento(linhas: LinhaFluxo[]): LinhaFluxo[] {
  return linhas.filter((l) => [l.entradas, l.saidas, l.entradasPrevistas, l.saidasPrevistas].some((v) => v !== 0));
}

export const rotuloDoPeriodo = (inicio: string, granularidade: Granularidade) =>
  granularidade === 'dia' ? formatarDataBR(inicio) : nomeDoMes(inicio);

/** Uma linha por período recebido; o título (conta e período) fecha a aba. */
export function montarAbasFluxo(titulo: string, linhas: LinhaFluxo[], granularidade: Granularidade): SheetSpec[] {
  const corpo = linhas.map((l) => [
    rotuloDoPeriodo(l.inicio, granularidade),
    l.saldoInicial, l.entradas, l.saidas, l.saldoFinal, l.entradasPrevistas, l.saidasPrevistas,
  ]);
  return [{ name: 'Fluxo de caixa', aoa: [CABECALHO_FLUXO, ...corpo, [], [titulo]] }];
}

export function montarAbaProjecao(projecao: Projecao): SheetSpec[] {
  const corpo = projecao.dias.map((d) => [formatarDataBR(d.data), d.entradas, d.saidas, d.saldo]);
  return [{ name: 'Projeção', aoa: [CABECALHO_PROJECAO, ...corpo] }];
}

export function resumoDaProjecao(p: Projecao, dias: number): string {
  return p.primeiroNegativo
    ? `O caixa fica negativo em ${formatarDataBR(p.primeiroNegativo)}.`
    : `O saldo previsto fica positivo nos próximos ${dias} dias.`;
}

/** A projeção por semana (fechada no domingo ou no fim da janela): movimento somado e saldo do último dia. */
export function semanasDaProjecao(p: Projecao): DiaProjecao[] {
  const semanas: DiaProjecao[] = [];
  let dias: DiaProjecao[] = [];
  p.dias.forEach((d, i) => {
    dias.push(d);
    if (diaDaSemana(d.data) !== 0 && i < p.dias.length - 1) return;
    semanas.push({ data: d.data, entradas: somarCampo(dias, (x) => x.entradas), saidas: somarCampo(dias, (x) => x.saidas), saldo: d.saldo });
    dias = [];
  });
  return semanas;
}
