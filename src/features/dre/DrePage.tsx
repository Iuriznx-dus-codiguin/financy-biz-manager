// DRE gerencial do perfil empresarial: resultado por competência, comparação de meses e análise vertical.
import { useState, type ReactNode } from 'react';
import { Download, FileSpreadsheet, FileText, Package } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useAssinatura } from '@/features/assinatura/useAssinatura';
import { useContatos } from '@/features/cadastros/useContatos';
import { ValorComSinal } from '@/features/contas/ValorComSinal';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { usePerfilFiscal } from '@/features/impostos/usePerfilFiscal';
import { SectionTourTrigger } from '@/features/onboarding/tour/SectionTourTrigger';
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import { SeletorDeMes } from '@/features/orcamento/SeletorDeMes';
import { useToast } from '@/hooks/use-toast';
import { hojeISO, inicioDoMes } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { percentualDaReceita, pontoDeEquilibrio } from '@/shared/lib/dre';
import { mensagemDeErro } from '@/shared/lib/erros';
import { downloadXlsx } from '@/shared/lib/spreadsheetIO';
import { exportarDrePdf, formatarPercentual, linhasDaTabela, montarAbasDre } from './apresentacao';
import { DetalheDaLinha, type LinhaAberta } from './DetalheDaLinha';
import { exportarPacoteContador } from './pacoteContador';
import { TabelaDre } from './TabelaDre';
import { useDre } from './useDre';

const COMPARACOES = [
  { colunas: 1, rotulo: 'Só o mês' },
  { colunas: 3, rotulo: '3 meses' },
  { colunas: 6, rotulo: '6 meses' },
  { colunas: 12, rotulo: '12 meses' },
] as const;

function Cartao({ titulo, children, detalhe }: { titulo: string; children: ReactNode; detalhe: string }) {
  return (
    <Card>
      <CardContent className="space-y-1 p-4 sm:p-6">
        <h2 className="text-sm text-muted-foreground">{titulo}</h2>
        <p className="font-display text-xl font-bold tracking-tight sm:text-2xl">{children}</p>
        <p className="text-sm text-muted-foreground">{detalhe}</p>
      </CardContent>
    </Card>
  );
}

export default function DrePage() {
  const { toast } = useToast();
  const { currentDashboard } = useDashboard();
  const [mes, setMes] = useState(() => inicioDoMes(hojeISO()));
  const [colunas, setColunas] = useState<number>(1);
  const [aberta, setAberta] = useState<LinhaAberta | null>(null);
  const [exportando, setExportando] = useState(false);
  // "Só o mês" calcula também o anterior, para a variação.
  const {
    meses, lancamentos, personalizadas, contas, transferencias, hoje, carregando, erro, tentarNovamente, atualizarCategorias,
  } = useDre(mes, Math.max(colunas, 2));
  const assinatura = useAssinatura();
  const contatos = useContatos();
  const perfilFiscal = usePerfilFiscal();
  const regime = perfilFiscal.data?.regime ?? null;

  const titulo = (
    <div className="flex items-center gap-1">
      <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">DRE gerencial</h1>
      <SectionTourTrigger tourId="dre" />
    </div>
  );

  if (carregando) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <span className="sr-only">Carregando a DRE...</span>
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
            <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar a DRE.</p>
            <p className="text-sm text-muted-foreground">{erro.message}</p>
            <Button className="h-11 sm:h-10" onClick={tentarNovamente}>Tentar novamente</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const atual = meses[meses.length - 1];
  const linhas = linhasDaTabela(meses, regime, colunas);
  const vazio = meses.slice(-colunas).every((m) => m.quantidade === 0);
  const { receita_bruta: receita, margem_contribuicao: margem, lucro_liquido: lucro } = atual.valores;
  const equilibrio = pontoDeEquilibrio(atual);
  const daReceita = (valor: number) => `${formatarPercentual(percentualDaReceita(valor, receita))} da receita bruta`;
  const nomeDoPerfil = currentDashboard?.name ?? '';

  const exportar = async (formato: 'pdf' | 'xlsx') => {
    setExportando(true);
    try {
      if (formato === 'xlsx') {
        await downloadXlsx(`dre-${mes.slice(0, 7)}.xlsx`, montarAbasDre(nomeDoPerfil, meses, regime, colunas));
      } else {
        await exportarDrePdf(nomeDoPerfil, meses, regime, colunas);
      }
    } catch (e) {
      toast({ title: 'Não foi possível exportar', description: mensagemDeErro(e), variant: 'destructive' });
    } finally {
      setExportando(false);
    }
  };

  // Enquanto a assinatura carrega, o botão só fica desativado: o aviso do plano não pisca para quem o tem.
  const temPacote = assinatura.temRecurso('exportacao_contador');
  const semPacote = !assinatura.carregando && !temPacote;

  const baixarPacote = async () => {
    setExportando(true);
    try {
      // Sem os contatos, a aba sairia vazia como se não houvesse nenhum.
      if (contatos.error) {
        void contatos.refetch();
        throw contatos.error;
      }
      await exportarPacoteContador({
        perfil: nomeDoPerfil, competencia: mes, lancamentos, contas, transferencias,
        contatos: contatos.data ?? [], personalizadas, regime, hoje,
      });
    } catch (e) {
      toast({ title: 'Não foi possível baixar o pacote', description: mensagemDeErro(e), variant: 'destructive' });
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {titulo}
          <p className="mt-1 text-sm text-muted-foreground">O resultado do mês por competência, com o que está pago e o que está pendente.</p>
        </div>
        <div className="flex flex-col gap-1 sm:shrink-0 sm:items-end">
          {/* O pacote vem por último para o aviso do plano ficar logo abaixo dele. */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="h-11 sm:h-10" disabled={exportando || vazio}>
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
            <Button
              variant="outline"
              className="h-11 sm:h-10"
              disabled={!temPacote || exportando || contatos.isLoading || perfilFiscal.isLoading}
              aria-describedby={semPacote ? 'dre-pacote-plano' : undefined}
              data-tutorial="dre-pacote"
              onClick={() => void baixarPacote()}
            >
              <Package aria-hidden="true" className="mr-2 h-4 w-4" />Pacote do contador
            </Button>
          </div>
          {semPacote && (
            <p id="dre-pacote-plano" className="text-sm text-muted-foreground">
              Disponível no plano Empresa Pro.{' '}
              <Link to="/assinatura" className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 sm:min-h-0">
                Ver planos
              </Link>
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SeletorDeMes mes={mes} aoMudar={setMes} />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center" role="group" aria-labelledby="dre-comparar" data-tutorial="dre-comparar">
          <span id="dre-comparar" className="text-sm font-medium">Comparar</span>
          <div className="grid grid-cols-4 gap-2 sm:flex">
            {COMPARACOES.map((c) => (
              <Button key={c.colunas} variant={colunas === c.colunas ? 'secondary' : 'outline'} className={`h-11 px-2 sm:h-10 sm:px-4 ${colunas === c.colunas ? 'font-semibold ring-1 ring-foreground' : ''}`} aria-pressed={colunas === c.colunas} onClick={() => setColunas(c.colunas)}>
                {c.rotulo}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Cartao titulo="Margem de contribuição" detalhe={daReceita(margem)}>
          <ValorComSinal valor={margem} rotuloNegativo="Valor negativo: " />
        </Cartao>
        <Cartao titulo="Lucro líquido" detalhe={daReceita(lucro)}>
          <ValorComSinal valor={lucro} rotuloNegativo="Prejuízo: " />
        </Cartao>
        <Cartao titulo="Ponto de equilíbrio" detalhe={equilibrio === null ? 'Sem margem positiva neste mês.' : 'de receita por mês para empatar'}>
          {equilibrio === null ? '—' : formatarBRL(equilibrio)}
        </Cartao>
      </div>

      <Card data-tutorial="dre-tabela">
        <CardContent className="space-y-4 p-4 sm:p-6">
          <h2 className="sr-only">Demonstração do resultado de {nomeDoMes(mes)}</h2>
          {vazio ? (
            <p className="font-medium">Nenhum lançamento neste período.</p>
          ) : (
            <TabelaDre linhas={linhas} meses={meses} colunas={colunas} legenda={`DRE de ${nomeDoMes(mes)}`} aoAbrir={setAberta} />
          )}
        </CardContent>
      </Card>

      <DetalheDaLinha
        linha={aberta}
        competencia={mes}
        lancamentos={lancamentos}
        personalizadas={personalizadas}
        aoFechar={() => setAberta(null)}
        aoEditar={atualizarCategorias}
      />
    </div>
  );
}
