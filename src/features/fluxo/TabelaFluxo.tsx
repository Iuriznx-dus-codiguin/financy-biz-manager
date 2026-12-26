// Tabelas do Fluxo de caixa: o realizado por dia ou mês e a projeção por semana. No celular viram listas.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ValorComSinal } from '@/features/contas/ValorComSinal';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatarData } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import type { DiaProjecao, Granularidade, LinhaFluxo } from '@/shared/lib/fluxoCaixa';
import { rotuloDoPeriodo } from './apresentacao';

/** Entrada com "+" em verde e saída com "−" em vermelho; zero fica neutro. */
function Movimento({ valor, tipo }: { valor: number; tipo: 'entrada' | 'saida' }) {
  const cor = valor === 0 ? 'text-muted-foreground'
    : tipo === 'entrada' ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400';
  return (
    <span className={`whitespace-nowrap tabular-nums ${cor}`}>
      {valor !== 0 && (tipo === 'entrada' ? '+' : '−')}{formatarBRL(valor)}
    </span>
  );
}

function Previsto({ linha }: { linha: LinhaFluxo }) {
  if (!linha.entradasPrevistas && !linha.saidasPrevistas) return <span className="text-muted-foreground">—</span>;
  return (
    <>
      {linha.entradasPrevistas !== 0 && <span className="block"><span className="sr-only">Entradas previstas: </span><Movimento valor={linha.entradasPrevistas} tipo="entrada" /></span>}
      {linha.saidasPrevistas !== 0 && <span className="block"><span className="sr-only">Saídas previstas: </span><Movimento valor={linha.saidasPrevistas} tipo="saida" /></span>}
    </>
  );
}

const Par = ({ rotulo, children }: { rotulo: string; children: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="text-muted-foreground">{rotulo}</dt>
    <dd className="text-right">{children}</dd>
  </div>
);

export function TabelaFluxo({ linhas, granularidade, legenda }: { linhas: LinhaFluxo[]; granularidade: Granularidade; legenda: string }) {
  const celular = useIsMobile();
  const periodo = granularidade === 'dia' ? 'Dia' : 'Mês';

  if (celular) {
    return (
      <ul className="divide-y rounded-lg border" aria-label={legenda}>
        {linhas.map((l) => (
          <li key={l.inicio} className="space-y-1 p-3 text-sm">
            <h3 className="font-medium">{rotuloDoPeriodo(l.inicio, granularidade)}</h3>
            <dl className="space-y-1">
              <Par rotulo="Saldo inicial"><ValorComSinal valor={l.saldoInicial} /></Par>
              <Par rotulo="Entradas"><Movimento valor={l.entradas} tipo="entrada" /></Par>
              <Par rotulo="Saídas"><Movimento valor={l.saidas} tipo="saida" /></Par>
              <Par rotulo="Saldo final"><ValorComSinal valor={l.saldoFinal} className="font-semibold" /></Par>
              <Par rotulo="Previsto"><Previsto linha={l} /></Par>
            </dl>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Table>
      <caption className="sr-only">{legenda}</caption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{periodo}</TableHead>
          {['Saldo inicial', 'Entradas', 'Saídas', 'Saldo final', 'Previsto'].map((c) => (
            <TableHead key={c} scope="col" className="text-right">{c}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {linhas.map((l) => (
          <TableRow key={l.inicio}>
            <th scope="row" className="p-4 text-left font-medium">{rotuloDoPeriodo(l.inicio, granularidade)}</th>
            <TableCell className="text-right"><ValorComSinal valor={l.saldoInicial} /></TableCell>
            <TableCell className="text-right"><Movimento valor={l.entradas} tipo="entrada" /></TableCell>
            <TableCell className="text-right"><Movimento valor={l.saidas} tipo="saida" /></TableCell>
            <TableCell className="text-right"><ValorComSinal valor={l.saldoFinal} className="font-semibold" /></TableCell>
            <TableCell className="text-right"><Previsto linha={l} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Alternativa em texto ao gráfico da projeção: o saldo ao fim de cada semana. */
export function TabelaSemanal({ semanas }: { semanas: DiaProjecao[] }) {
  // No celular o ano fica só para o leitor de tela: sem isso a coluna do saldo sai da tela.
  const celular = useIsMobile();
  return (
    <Table className="text-xs sm:text-sm">
      <caption className="sr-only">Saldo previsto ao fim de cada semana</caption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col" className="px-1 sm:px-4">Semana até</TableHead>
          {['Entradas', 'Saídas', 'Saldo'].map((c) => (
            <TableHead key={c} scope="col" className="px-1 text-right sm:px-4">{c}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {semanas.map((s) => (
          <TableRow key={s.data}>
            <th scope="row" className="px-1 py-2 text-left font-medium sm:px-4">
              {celular ? <>{formatarData(s.data).slice(0, 5)}<span className="sr-only">{formatarData(s.data).slice(5)}</span></> : formatarData(s.data)}
            </th>
            <TableCell className="px-1 py-2 text-right sm:px-4"><Movimento valor={s.entradas} tipo="entrada" /></TableCell>
            <TableCell className="px-1 py-2 text-right sm:px-4"><Movimento valor={s.saidas} tipo="saida" /></TableCell>
            <TableCell className="px-1 py-2 text-right sm:px-4"><ValorComSinal valor={s.saldo} className="font-semibold" /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
