// Regras dos objetivos (metas): situação, progresso e sugestão de aporte mensal. Pura e testada em
// objetivos.test.ts; o front a reexporta em src/shared/lib/objetivos.ts.
// Todo cálculo em centavos inteiros; o retorno é em reais.
import { deCentavos, paraCentavos, somarCampo } from './dinheiro.ts';
import { type DataISO, inicioDoMes } from './datas.ts';

export type SituacaoObjetivo = 'em_andamento' | 'concluido' | 'atrasado';

export interface ObjetivoRegra {
  valor_meta: number;
  /** Soma dos aportes (`metas.valor_atual`). */
  valor_atual: number;
  prazo: string;
}

/** Concluído vale mesmo com o prazo vencido; o prazo só atrasa a partir do dia seguinte. */
export function situacaoDoObjetivo(o: ObjetivoRegra, hoje: DataISO): SituacaoObjetivo {
  if (paraCentavos(o.valor_atual) >= paraCentavos(o.valor_meta)) return 'concluido';
  return o.prazo < hoje ? 'atrasado' : 'em_andamento';
}

/** Inteiro de 0 a 100, arredondado para baixo. */
export function progressoDoObjetivo(o: ObjetivoRegra): number {
  const meta = paraCentavos(o.valor_meta);
  if (meta <= 0) return 0;
  const progresso = Math.floor((paraCentavos(o.valor_atual) * 100) / meta);
  return Math.min(100, Math.max(0, progresso));
}

/** Meses do mês de hoje ao mês do prazo, no mínimo 1; 0 quando o prazo já venceu. */
export function mesesAtePrazo(hoje: DataISO, prazo: DataISO): number {
  if (prazo < hoje) return 0;
  const [anoHoje, mesHoje] = inicioDoMes(hoje).split('-').map(Number);
  const [anoPrazo, mesPrazo] = inicioDoMes(prazo).split('-').map(Number);
  return Math.max(1, (anoPrazo - anoHoje) * 12 + (mesPrazo - mesHoje));
}

/** Quanto guardar por mês para chegar à meta no prazo: 0 se concluído, null se atrasado. */
export function sugestaoMensal(o: ObjetivoRegra, hoje: DataISO): number | null {
  const situacao = situacaoDoObjetivo(o, hoje);
  if (situacao === 'concluido') return 0;
  if (situacao === 'atrasado') return null;
  const falta = paraCentavos(o.valor_meta) - paraCentavos(o.valor_atual);
  return deCentavos(Math.ceil(falta / mesesAtePrazo(hoje, o.prazo)));
}

/** Resgates entram com valor negativo. */
export function somaDosAportes(aportes: { valor: number }[]): number {
  return somarCampo(aportes, (a) => a.valor);
}
