// Relatórios do modo pessoal: gastos por categoria, entradas x gastos e orçado x realizado, com exportação.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useIsMobile } from '@/hooks/use-mobile';
import { useToast } from '@/hooks/use-toast';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { paraRegraCategorizada } from '@/features/financeiro/modelo';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { SectionTourTrigger } from '@/features/onboarding/tour/SectionTourTrigger';
import { falhaDoOrcamento, nomeDoMes, textoDoSaldo } from '@/features/orcamento/apresentacao';
import { BarraDoOrcamento } from '@/features/orcamento/BarraDoOrcamento';
import { SeletorDeMes } from '@/features/orcamento/SeletorDeMes';
import { useOrcamentos } from '@/features/orcamento/useOrcamentos';
import { nomeDaCategoria } from '@/shared/lib/categorias';
import { fimDoMes, inicioDoMes } from '@/shared/lib/datas';
import { formatarBRL, somarReais } from '@/shared/lib/dinheiro';
import { mensagemDeErro } from '@/shared/lib/erros';
import { nivelDoOrcamento, resumoDoOrcamento } from '@/shared/lib/orcamento';
import { evolucaoMensal, gastosPorCategoria } from '@/shared/lib/relatorios';
import { exportarRelatorioPdf, exportarRelatorioPlanilha, type DadosRelatorio } from './exportarRelatorio';
import { GraficoDeEvolucao, GraficoDeGastos } from './GraficosPessoais';

const PERIODOS = [6, 12] as const;

export default function RelatoriosPessoais() {
  const { toast } = useToast();
  const celular = useIsMobile();
  const { currentDashboard } = useDashboard();
  const { lancamentos, hoje, carregando, erro, tentarNovamente } = useResumoFinanceiro();
  const orcamentosQ = useOrcamentos();
  const [mes, setMes] = useState(inicioDoMes(hoje));
  const [meses, setMeses] = useState<(typeof PERIODOS)[number]>(6);
  const [exportando, setExportando] = useState<'pdf' | 'planilha' | null>(null);

  const regras = useMemo(() => lancamentos.map(paraRegraCategorizada), [lancamentos]);
  const gastos = useMemo(() => gastosPorCategoria(regras, mes, fimDoMes(mes)), [regras, mes]);
  const evolucao = useMemo(() => evolucaoMensal(regras, mes, meses), [regras, mes, meses]);
  // Falha ao ler os orçamentos afeta só o cartão do orçado: os outros e a exportação seguem sem ele.
  const orcamentos = orcamentosQ.error ? undefined : orcamentosQ.data;
  const erroDoOrcado = falhaDoOrcamento(orcamentosQ.error);
  const orcado = useMemo(() => resumoDoOrcamento(orcamentos ?? [], regras, mes), [orcamentos, regras, mes]);
  const nomeDe = (c: { categoria: string; categoria_personalizada: string | null }) =>
    nomeDaCategoria('personal', 'despesa', c.categoria, c.categoria_personalizada);

  const titulo = (
    <div className="flex items-center gap-1">
      <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Relatórios</h1>
      <SectionTourTrigger tourId="relatorios" />
    </div>
  );

  if (carregando || orcamentosQ.isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <span className="sr-only">Carregando os relatórios...</span>
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (erro) {
    return (
      <div className="space-y-4">
        {titulo}
        <Card>
          <CardContent className="space-y-3 p-6" role="alert">
            <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar os relatórios.</p>
            <p className="text-sm text-muted-foreground">{erro.message}</p>
            <Button className="h-11 sm:h-10" onClick={() => { tentarNovamente(); void orcamentosQ.refetch(); }}>Tentar novamente</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const exportar = async (formato: 'pdf' | 'planilha') => {
    const dados: DadosRelatorio = { perfil: currentDashboard?.name ?? '', mes, gastos, evolucao, orcado };
    setExportando(formato);
    try {
      await (formato === 'pdf' ? exportarRelatorioPdf(dados) : exportarRelatorioPlanilha(dados));
    } catch (e) {
      toast({ title: 'Não foi possível exportar', description: mensagemDeErro(e), variant: 'destructive' });
    } finally {
      setExportando(null);
    }
  };

  const total = somarReais(gastos.map((g) => g.valor));
  const restante = orcado.orcado - orcado.gasto;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          {titulo}
          <p className="mt-1 text-sm text-muted-foreground">Para onde o dinheiro foi e quanto sobrou.</p>
        </div>
        <SeletorDeMes mes={mes} aoMudar={setMes} />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row" aria-live="polite">
        <Button variant="outline" className="h-11 sm:h-10" disabled={!!exportando} onClick={() => void exportar('pdf')}>
          <FileText aria-hidden="true" className="mr-2 h-4 w-4" />{exportando === 'pdf' ? 'Gerando PDF...' : 'Exportar PDF'}
        </Button>
        <Button variant="outline" className="h-11 sm:h-10" disabled={!!exportando} onClick={() => void exportar('planilha')}>
          <Download aria-hidden="true" className="mr-2 h-4 w-4" />{exportando === 'planilha' ? 'Gerando planilha...' : 'Exportar planilha'}
        </Button>
      </div>

      <Card>
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div>
            <h2 className="font-display text-lg font-semibold">Gastos por categoria</h2>
            <p className="text-sm text-muted-foreground">Despesas pagas em {nomeDoMes(mes)}.</p>
          </div>
          {gastos.length === 0 ? (
            <p className="font-medium">Sem gastos pagos em {nomeDoMes(mes)}</p>
          ) : (
            <>
              <p className="text-sm font-medium text-muted-foreground">
                Total do mês <span className="block font-display text-2xl font-bold tracking-tight text-foreground">{formatarBRL(total)}</span>
              </p>
              <div className="grid gap-6 lg:grid-cols-2">
                <ul className="space-y-3">
                  {gastos.map((g) => (
                    <li key={g.chave} className="space-y-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="min-w-0 break-words font-medium">{nomeDe(g)}</span>
                        <span className="text-sm text-muted-foreground">{formatarBRL(g.valor)} · {g.percentual.toLocaleString('pt-BR')}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
                        <div className="h-full rounded-full bg-red-700 dark:bg-red-600" style={{ width: `${g.percentual}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
                <GraficoDeGastos dados={gastos.map((g) => ({ nome: nomeDe(g), valor: g.valor }))} />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card data-tutorial="charts">
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold">Entradas × gastos</h2>
              <p className="text-sm text-muted-foreground">Lançamentos pagos nos {meses} meses até {nomeDoMes(mes)}.</p>
            </div>
            <div className="flex gap-2" role="group" aria-label="Período da evolução">
              {PERIODOS.map((n) => (
                <Button key={n} variant={meses === n ? 'secondary' : 'outline'} className={`h-11 flex-1 sm:h-9 sm:flex-none ${meses === n ? 'font-semibold ring-1 ring-foreground' : ''}`} aria-pressed={meses === n} onClick={() => setMeses(n)}>
                  {n} meses
                </Button>
              ))}
            </div>
          </div>
          <GraficoDeEvolucao dados={evolucao} />
          {/* No celular a tabela começa recolhida; no computador, aberta. */}
          <details open={!celular}>
            <summary className="cursor-pointer rounded-md py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:py-2">
              Ver os números por mês
            </summary>
            <Table className="text-xs sm:text-sm">
              <caption className="sr-only">Entradas, gastos e quanto sobrou por mês</caption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="px-1 sm:px-4">Mês</TableHead>
                  <TableHead scope="col" className="px-1 text-right sm:px-4">Entradas</TableHead>
                  <TableHead scope="col" className="px-1 text-right sm:px-4">Gastos</TableHead>
                  <TableHead scope="col" className="px-1 text-right sm:px-4">Sobrou</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {evolucao.map((m) => (
                  <TableRow key={m.mes}>
                    <th scope="row" className="px-1 py-2 text-left font-medium sm:px-4">{nomeDoMes(m.mes)}</th>
                    <TableCell className="px-1 py-2 text-right sm:px-4">{formatarBRL(m.receitas)}</TableCell>
                    <TableCell className="px-1 py-2 text-right sm:px-4">{formatarBRL(m.despesas)}</TableCell>
                    {/* O sinal de menos acompanha o vermelho: a cor não é o único indicador. */}
                    <TableCell className={`px-1 py-2 text-right font-medium sm:px-4 ${m.resultado < 0 ? 'text-red-600 dark:text-red-400' : ''}`}>{formatarBRL(m.resultado)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div>
            <h2 className="font-display text-lg font-semibold">Orçado × realizado</h2>
            <p className="text-sm text-muted-foreground">Limites atuais e despesas pagas e pendentes de {nomeDoMes(mes)}.</p>
          </div>
          {erroDoOrcado ? (
            <div className="space-y-3" role="alert">
              <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar o orçamento.</p>
              <p className="text-sm text-muted-foreground">{erroDoOrcado}</p>
              <Button variant="outline" className="h-11 sm:h-10" onClick={() => void orcamentosQ.refetch()}>Tentar novamente</Button>
            </div>
          ) : orcado.itens.length === 0 ? (
            <Button asChild variant="outline" className="h-11 sm:h-10">
              <Link to="/orcamento">Definir orçamento</Link>
            </Button>
          ) : (
            <>
              <p className="text-sm font-medium">
                Total: {formatarBRL(orcado.gasto)} de {formatarBRL(orcado.orcado)} · {textoDoSaldo(orcado.percentual, restante)}
              </p>
              <BarraDoOrcamento
                nome="Total do orçamento"
                percentual={orcado.percentual}
                nivel={nivelDoOrcamento(orcado.gasto, orcado.orcado)}
                texto={textoDoSaldo(orcado.percentual, restante)}
              />
              <ul className="divide-y rounded-lg border">
                {orcado.itens.map((item) => {
                  const nome = nomeDe(item);
                  const texto = textoDoSaldo(item.percentual, item.restante);
                  return (
                    <li key={item.chave} className="space-y-2 p-4">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                        <h3 className="break-words font-medium">{nome}</h3>
                        <p className="text-sm text-muted-foreground">{formatarBRL(item.gasto)} de {formatarBRL(item.orcado)}</p>
                      </div>
                      <BarraDoOrcamento nome={nome} percentual={item.percentual} nivel={item.nivel} texto={texto} />
                      <p className="text-sm font-medium">{texto}</p>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
