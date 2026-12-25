// Fluxo de caixa do perfil empresarial: realizado e previsto por dia ou mês e projeção de 30, 60 e 90 dias.
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ehCartao } from '@/features/contas/tipos';
import { ValorComSinal } from '@/features/contas/ValorComSinal';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { SectionTourTrigger } from '@/features/onboarding/tour/SectionTourTrigger';
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import { SeletorDeMes } from '@/features/orcamento/SeletorDeMes';
import { useToast } from '@/hooks/use-toast';
import { fimDoMes, formatarDataBR, inicioDoMes } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { mensagemDeErro } from '@/shared/lib/erros';
import { exportarTabelasPdf, type SecaoPdf } from '@/shared/lib/exportarPdf';
import { downloadXlsx, type SheetSpec } from '@/shared/lib/spreadsheetIO';
import {
  CABECALHO_FLUXO, CABECALHO_PROJECAO, linhasComMovimento, montarAbaProjecao, montarAbasFluxo, resumoDaProjecao,
  rotuloDoPeriodo, semanasDaProjecao,
} from './apresentacao';
import { GraficoProjecao } from './GraficoProjecao';
import { TabelaFluxo, TabelaSemanal } from './TabelaFluxo';
import { useFluxoRealizado, useProjecao } from './useFluxoDeCaixa';

type Aba = 'diario' | 'mensal' | 'projecao';
const PRAZOS = [30, 60, 90] as const;
const TODAS = 'todas';

interface Exportacao {
  /** Nome do arquivo, sem a extensão. */
  arquivo: string;
  abas: SheetSpec[];
  subtitulo: string;
  secoes: SecaoPdf[];
}

export default function FluxoDeCaixaPage() {
  const { toast } = useToast();
  const { currentDashboard } = useDashboard();
  const { contas, hoje, carregando, erro, tentarNovamente } = useResumoFinanceiro();
  const [aba, setAba] = useState<Aba>('diario');
  const [mes, setMes] = useState(inicioDoMes(hoje));
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)));
  const [conta, setConta] = useState(TODAS);
  const [prazo, setPrazo] = useState<(typeof PRAZOS)[number]>(30);
  const [exportando, setExportando] = useState(false);

  const contasDoFluxo = contas.filter((c) => !c.arquivada && !ehCartao(c));
  // A conta escolhida num outro perfil não vale neste.
  const contaEscolhida = contasDoFluxo.find((c) => c.id === conta) ?? null;
  const contaId = contaEscolhida?.id ?? null;
  const nomeDaConta = contaEscolhida?.nome ?? 'Todas as contas';

  const diario = useFluxoRealizado({ inicio: mes, fim: fimDoMes(mes) }, 'dia', contaId);
  const mensal = useFluxoRealizado({ inicio: `${ano}-01-01`, fim: `${ano}-12-31` }, 'mes', contaId);
  const { projecao } = useProjecao(prazo);
  const dias = linhasComMovimento(diario.linhas);
  const mesesComMovimento = linhasComMovimento(mensal.linhas).length > 0;
  const saldoInicialDoMes = diario.linhas[0]?.saldoInicial ?? 0;
  const saldoFinalDoMes = diario.linhas[diario.linhas.length - 1]?.saldoFinal ?? 0;

  const titulo = (
    <div className="flex items-center gap-1">
      <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Fluxo de caixa</h1>
      <SectionTourTrigger tourId="fluxo-caixa" />
    </div>
  );

  if (carregando) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <span className="sr-only">Carregando o fluxo de caixa...</span>
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-10 w-72" />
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
            <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar o fluxo de caixa.</p>
            <p className="text-sm text-muted-foreground">{erro.message}</p>
            <Button className="h-11 sm:h-10" onClick={tentarNovamente}>Tentar novamente</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const perfil = `Perfil: ${currentDashboard?.name ?? ''}`;
  const linhasDoPdf = (linhas: typeof dias, granularidade: 'dia' | 'mes') => linhas.map((l) => [
    rotuloDoPeriodo(l.inicio, granularidade),
    ...[l.saldoInicial, l.entradas, l.saidas, l.saldoFinal, l.entradasPrevistas, l.saidasPrevistas].map(formatarBRL),
  ]);

  // O que a aba aberta exporta; nulo quando não há o que exportar.
  const exportacao = (): Exportacao | null => {
    if (aba === 'diario') {
      if (!dias.length) return null;
      const periodo = nomeDoMes(mes);
      return {
        arquivo: `fluxo-de-caixa-${mes.slice(0, 7)}`,
        abas: montarAbasFluxo(`${nomeDaConta} · ${periodo}`, dias, 'dia'),
        subtitulo: `${perfil}\nConta: ${nomeDaConta}\nMês: ${periodo}\nSaldo inicial: ${formatarBRL(saldoInicialDoMes)} · Saldo final: ${formatarBRL(saldoFinalDoMes)}`,
        secoes: [{ cabecalho: ['Dia', ...CABECALHO_FLUXO.slice(1)], linhas: linhasDoPdf(dias, 'dia') }],
      };
    }
    if (aba === 'mensal') {
      if (!mesesComMovimento) return null;
      return {
        arquivo: `fluxo-de-caixa-${ano}`,
        abas: montarAbasFluxo(`${nomeDaConta} · ${ano}`, mensal.linhas, 'mes'),
        subtitulo: `${perfil}\nConta: ${nomeDaConta}\nAno: ${ano}`,
        secoes: [{ cabecalho: ['Mês', ...CABECALHO_FLUXO.slice(1)], linhas: linhasDoPdf(mensal.linhas, 'mes') }],
      };
    }
    if (!projecao) return null;
    return {
      arquivo: `projecao-${hoje}`,
      abas: montarAbaProjecao(projecao),
      subtitulo: `${perfil}\nProjeção de ${prazo} dias a partir de ${formatarDataBR(hoje)}\n${resumoDaProjecao(projecao, prazo)}`,
      secoes: [{
        cabecalho: CABECALHO_PROJECAO,
        linhas: projecao.dias.map((d) => [formatarDataBR(d.data), formatarBRL(d.entradas), formatarBRL(d.saidas), formatarBRL(d.saldo)]),
      }],
    };
  };
  const paraExportar = exportacao();

  const exportar = async (formato: 'pdf' | 'xlsx') => {
    if (!paraExportar) return;
    const { arquivo, abas, subtitulo, secoes } = paraExportar;
    setExportando(true);
    try {
      await (formato === 'pdf'
        ? exportarTabelasPdf(`${arquivo}.pdf`, 'Fluxo de caixa - Financy', subtitulo, secoes)
        : downloadXlsx(`${arquivo}.xlsx`, abas));
    } catch (e) {
      toast({ title: 'Não foi possível exportar', description: mensagemDeErro(e), variant: 'destructive' });
    } finally {
      setExportando(false);
    }
  };

  const seletorDeConta = (
    <Select value={contaId ?? TODAS} onValueChange={setConta}>
      <SelectTrigger className="h-11 w-full sm:h-10 sm:w-56" aria-label="Conta">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODAS}>Todas as contas</SelectItem>
        {contasDoFluxo.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
      </SelectContent>
    </Select>
  );

  const semMovimento = <p className="font-medium">Nenhum movimento neste período.</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          {titulo}
          <p className="mt-1 text-sm text-muted-foreground">O que entrou, o que saiu e o que vem pela frente.</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-11 sm:h-10" disabled={exportando || !paraExportar} data-tutorial="fluxo-exportar">
              <Download aria-hidden="true" className="mr-2 h-4 w-4" />{exportando ? 'Exportando...' : 'Exportar'}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem className="h-11 sm:h-9" onSelect={() => void exportar('pdf')}>
              <FileText aria-hidden="true" className="mr-2 h-4 w-4" />PDF
            </DropdownMenuItem>
            <DropdownMenuItem className="h-11 sm:h-9" onSelect={() => void exportar('xlsx')}>
              <FileSpreadsheet aria-hidden="true" className="mr-2 h-4 w-4" />Planilha
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Tabs value={aba} onValueChange={(v) => setAba(v as Aba)} className="space-y-4">
        <TabsList className="grid h-auto w-full grid-cols-3 sm:inline-grid sm:w-auto" data-tutorial="fluxo-abas">
          <TabsTrigger value="diario" className="h-11 sm:h-8">Diário</TabsTrigger>
          <TabsTrigger value="mensal" className="h-11 sm:h-8">Mensal</TabsTrigger>
          <TabsTrigger value="projecao" className="h-11 sm:h-8">Projeção</TabsTrigger>
        </TabsList>

        <TabsContent value="diario" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SeletorDeMes mes={mes} aoMudar={setMes} />
            {seletorDeConta}
          </div>
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-6">
              <h2 className="sr-only">Fluxo diário de {nomeDoMes(mes)}</h2>
              <dl className="grid grid-cols-2 gap-4">
                <div>
                  <dt className="text-sm text-muted-foreground">Saldo inicial do mês</dt>
                  <dd className="font-display text-xl font-bold tracking-tight sm:text-2xl"><ValorComSinal valor={saldoInicialDoMes} /></dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Saldo final do mês</dt>
                  <dd className="font-display text-xl font-bold tracking-tight sm:text-2xl"><ValorComSinal valor={saldoFinalDoMes} /></dd>
                </div>
              </dl>
              {dias.length
                ? <TabelaFluxo linhas={dias} granularidade="dia" legenda={`Fluxo de caixa por dia em ${nomeDoMes(mes)}`} />
                : semMovimento}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="mensal" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Ano anterior" onClick={() => setAno(ano - 1)}>
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </Button>
              <p className="min-w-24 text-center font-medium" aria-live="polite">{ano}</p>
              <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Próximo ano" onClick={() => setAno(ano + 1)}>
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
            {seletorDeConta}
          </div>
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-6">
              <h2 className="sr-only">Fluxo mensal de {ano}</h2>
              {mesesComMovimento
                ? <TabelaFluxo linhas={mensal.linhas} granularidade="mes" legenda={`Fluxo de caixa por mês em ${ano}`} />
                : semMovimento}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="projecao" className="space-y-4">
          <div className="flex gap-2" role="group" aria-label="Prazo da projeção">
            {PRAZOS.map((n) => (
              <Button key={n} variant={prazo === n ? 'secondary' : 'outline'} className={`h-11 flex-1 sm:h-10 sm:flex-none ${prazo === n ? 'font-semibold ring-1 ring-foreground' : ''}`} aria-pressed={prazo === n} onClick={() => setPrazo(n)}>
                {n} dias
              </Button>
            ))}
          </div>
          {projecao && (
            <Card>
              <CardContent className="space-y-4 p-4 sm:p-6">
                <div>
                  <h2 className="font-display text-lg font-semibold">Saldo previsto</h2>
                  <p className="text-sm text-muted-foreground">
                    Parte do saldo disponível de hoje ({formatarBRL(projecao.saldoInicial)}) e soma pendências, faturas de cartão e recorrências.
                  </p>
                </div>
                <p role="status" className={`font-medium ${projecao.primeiroNegativo ? 'text-red-600 dark:text-red-400' : ''}`}>
                  {resumoDaProjecao(projecao, prazo)}
                </p>
                <GraficoProjecao dias={projecao.dias} />
                <TabelaSemanal semanas={semanasDaProjecao(projecao)} />
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
