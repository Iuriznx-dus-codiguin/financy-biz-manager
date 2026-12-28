// Tabela da DRE e o bloco "abaixo da linha". No celular vira lista.
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ValorComSinal } from '@/features/contas/ValorComSinal';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';
import type { DreMes } from '@/shared/lib/dre';
import {
  colunasDeValor, formatarPercentual, formatarVariacao, linhasAbaixoDaLinha, ROTULO_ABAIXO, type LinhaTabelaDre,
} from './apresentacao';
import type { LinhaAberta } from './DetalheDaLinha';

interface TabelaDreProps {
  linhas: LinhaTabelaDre[];
  meses: DreMes[];
  /** Quantos meses (os últimos) aparecem. */
  colunas: number;
  legenda: string;
  aoAbrir: (linha: LinhaAberta) => void;
}

const Valor = ({ valor }: { valor: number }) => <ValorComSinal valor={valor} rotuloNegativo="Valor negativo: " />;

const Par = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="text-muted-foreground">{rotulo}</dt>
    <dd className="text-right tabular-nums">{children}</dd>
  </div>
);

/** Linha com lançamentos abre o detalhe; as calculadas são só texto. */
function Rotulo({ texto, abrir }: { texto: string; abrir?: () => void }) {
  if (!abrir) return <span className="inline-block py-2">{texto}</span>;
  return (
    <Button variant="link" className="h-auto min-h-11 justify-start whitespace-normal p-0 text-left text-foreground underline decoration-dotted underline-offset-4 sm:min-h-9" onClick={abrir}>
      {texto}
      <span className="sr-only">: ver lançamentos</span>
    </Button>
  );
}

export function TabelaDre({ linhas, meses, colunas, legenda, aoAbrir }: TabelaDreProps) {
  const celular = useIsMobile();
  const titulos = colunasDeValor(meses, colunas);
  const abaixo = linhasAbaixoDaLinha(meses, colunas);
  const escolhido = meses[meses.length - 1];
  const abrirLinha = (l: LinhaTabelaDre) => (l.grupo ? () => aoAbrir({ rotulo: l.rotulo, grupo: l.grupo! }) : undefined);
  const reclassificar = (l: LinhaTabelaDre) => l.linha === 'nao_classificado' && (
    <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={abrirLinha(l)}>Reclassificar</Button>
  );
  const abaixoAbrir = (l: (typeof abaixo)[number]) => () => aoAbrir({ rotulo: l.rotulo, grupo: 'abaixo_da_linha', tipo: l.tipo });

  if (celular) {
    return (
      <div className="space-y-4">
        <ul className="divide-y rounded-lg border" aria-label={legenda}>
          {linhas.map((l) => (
            <li key={l.linha} className={cn('space-y-1 p-3 text-sm', l.destaque && 'bg-muted/50 font-semibold')}>
              <h3 className="font-medium"><Rotulo texto={l.rotulo} abrir={abrirLinha(l)} /></h3>
              <dl className="space-y-1">
                {titulos.map((t, i) => <Par key={t} rotulo={t}><Valor valor={l.valores[i]} /></Par>)}
                <Par rotulo="% da receita">{formatarPercentual(l.percentual)}</Par>
                <Par rotulo="Variação vs. mês anterior">{formatarVariacao(l.variacao)}</Par>
              </dl>
              {reclassificar(l)}
            </li>
          ))}
        </ul>
        <section className="rounded-lg border">
          <h3 className="border-b p-3 text-sm font-semibold">{ROTULO_ABAIXO}</h3>
          <ul className="divide-y">
            {abaixo.map((l) => (
              <li key={l.tipo} className="space-y-1 p-3 text-sm">
                <h4 className="font-medium"><Rotulo texto={l.rotulo} abrir={abaixoAbrir(l)} /></h4>
                <dl className="space-y-1">
                  {titulos.map((t, i) => <Par key={t} rotulo={t}><Valor valor={l.valores[i]} /></Par>)}
                </dl>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  const fixa = 'sticky left-0 z-10 px-3 py-1 text-left';
  return (
    // Com muitos meses a tabela rola de lado; a região recebe foco para rolar pelo teclado.
    <div className="overflow-x-auto rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" tabIndex={0} role="region" aria-label={legenda}>
      <table className="w-full text-sm">
        <caption className="sr-only">{legenda}</caption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className={cn(fixa, 'bg-card')}>Linha</TableHead>
            {[...titulos, '% da receita', 'Variação vs. mês anterior'].map((t) => (
              <TableHead key={t} scope="col" className="px-3 text-right">{t}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {linhas.map((l) => (
            <TableRow key={l.linha} className={cn(l.destaque && 'bg-muted font-semibold hover:bg-muted')}>
              <th scope="row" className={cn(fixa, 'font-medium', l.destaque ? 'bg-muted font-semibold' : 'bg-card')}>
                <span className="flex flex-wrap items-center gap-x-3">
                  <Rotulo texto={l.rotulo} abrir={abrirLinha(l)} />
                  {reclassificar(l)}
                </span>
              </th>
              {l.valores.map((v, i) => <TableCell key={titulos[i]} className="px-3 py-1 text-right"><Valor valor={v} /></TableCell>)}
              <TableCell className="px-3 py-1 text-right tabular-nums">{formatarPercentual(l.percentual)}</TableCell>
              <TableCell className="px-3 py-1 text-right tabular-nums">{formatarVariacao(l.variacao)}</TableCell>
            </TableRow>
          ))}
          <TableRow className="hover:bg-transparent">
            <th scope="colgroup" colSpan={titulos.length + 3} className="px-3 pb-1 pt-6 text-left font-semibold">
              <span className="sticky left-3">{ROTULO_ABAIXO}</span>
            </th>
          </TableRow>
          {abaixo.map((l) => (
            <TableRow key={l.tipo}>
              <th scope="row" className={cn(fixa, 'bg-card font-medium')}>
                <Rotulo texto={l.tipo === 'receita' ? 'Entradas' : 'Saídas'} abrir={abaixoAbrir(l)} />
                <span className="block text-xs font-normal text-muted-foreground">{l.rotulo.slice(l.rotulo.indexOf('('))}</span>
              </th>
              {l.valores.map((v, i) => <TableCell key={titulos[i]} className="px-3 py-1 text-right"><Valor valor={v} /></TableCell>)}
              <TableCell />
              <TableCell />
            </TableRow>
          ))}
        </TableBody>
      </table>
      <p className="sr-only">Os percentuais e a variação são do mês de {escolhido.competencia.slice(5, 7)}/{escolhido.competencia.slice(0, 4)}.</p>
    </div>
  );
}
