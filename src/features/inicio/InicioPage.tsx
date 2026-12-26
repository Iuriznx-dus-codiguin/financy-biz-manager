// Início (spec §7 e §8.1). Pessoal: lançamento rápido, 3 números, orçamento, próximas contas, cartões, objetivos e
// alertas. Empresarial: caixa, a receber e a pagar, lucro da DRE (competência), fluxo projetado, vencimentos,
// impostos, DRE do mês, alertas e cartões. Nos dois, o resumo do mês com IA fecha a tela.
import { useMemo } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { ValorComSinal } from '@/features/contas/ValorComSinal';
import { CompactDashboardSelector } from '@/features/dashboards/CompactDashboardSelector';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { formatarPercentual } from '@/features/dre/apresentacao';
import { useDre } from '@/features/dre/useDre';
import { faturasAbertas } from '@/features/financeiro/resumo';
import { useResumoFinanceiro, type UsoDoResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { ResumoDoMes } from '@/features/ia/ResumoDoMes';
import { LancamentoRapido } from '@/features/lancamentos/LancamentoRapido';
import { useOnboarding } from '@/features/onboarding/useOnboarding';
import { SectionTourTrigger } from '@/features/onboarding/tour/SectionTourTrigger';
import { dataLocal, fimDoMes, inicioDoMes } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { percentualDaReceita } from '@/shared/lib/dre';
import { aPagarAReceber, resultadoDoPeriodo } from '@/shared/lib/financeiro';
import { BlocoDre } from './BlocoDre';
import { BlocoFluxoProjetado } from './BlocoFluxoProjetado';
import { BlocoImpostos } from './BlocoImpostos';
import { BlocoObjetivos } from './BlocoObjetivos';
import { BlocoOrcamento } from './BlocoOrcamento';
import { BlocoVencimentos } from './BlocoVencimentos';
import { ListaDeAlertas, OrcamentoNaoVerificado } from './ListaDeAlertas';
import { ProximasContas } from './ProximasContas';
import { ResumoCartoes } from './ResumoCartoes';
import { useAlertas } from './useAlertas';

function Indicador({ titulo, nota, children }: { titulo: string; nota: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="space-y-1 p-4">
        <p className="text-sm font-medium text-muted-foreground">{titulo}</p>
        <p className="font-display text-2xl font-bold tracking-tight">{children}</p>
        <p className="text-xs text-muted-foreground">{nota}</p>
      </CardContent>
    </Card>
  );
}

const nomeDoMesDe = (data: string) => new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(dataLocal(data));

function InicioEmpresarial({ resumo, alertas }: { resumo: UsoDoResumoFinanceiro; alertas: React.ReactNode }) {
  const { hoje, contas, regras, resumos, disponivel } = resumo;
  const dre = useDre(inicioDoMes(hoje), 1);
  const doMes = dre.meses[0];
  const { receita_bruta: receita, lucro_liquido: lucro } = doMes.valores;
  const { receber, pagar } = useMemo(() => aPagarAReceber(regras, hoje), [regras, hoje]);
  const notaDoPrazo = (vencidos: number) => (vencidos > 0
    ? `Mais ${formatarBRL(vencidos)} já vencidos.`
    : 'Pendentes com vencimento nos próximos 30 dias.');

  return (
    <>
      <section aria-label="Indicadores" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-tutorial="metric-cards">
        <Indicador titulo="Saldo em caixa" nota="Soma das contas ativas, sem cartões.">
          <ValorComSinal valor={disponivel} />
        </Indicador>
        <Indicador titulo="A receber 30 dias" nota={notaDoPrazo(receber.vencidos)}>
          {formatarBRL(receber.proximos30)}
        </Indicador>
        <Indicador titulo="A pagar 30 dias" nota={notaDoPrazo(pagar.vencidos)}>
          {formatarBRL(pagar.proximos30)}
        </Indicador>
        <Indicador titulo={`Lucro de ${nomeDoMesDe(hoje)} (DRE)`} nota="Por competência, inclui pendentes.">
          {dre.carregando || dre.erro ? '—' : (
            <>
              <ValorComSinal valor={lucro} rotuloNegativo="Resultado negativo: " />
              <span className="block font-sans text-sm font-medium tracking-normal text-muted-foreground">
                {formatarPercentual(percentualDaReceita(lucro, receita))} da receita
              </span>
            </>
          )}
        </Indicador>
      </section>

      <div className="empty:hidden" data-tutorial="inicio-fluxo"><BlocoFluxoProjetado /></div>

      {/* No celular a ordem é a das colunas: vencimentos, impostos, DRE, alertas e cartões. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <div data-tutorial="inicio-vencimentos"><BlocoVencimentos regras={regras} hoje={hoje} /></div>
          <BlocoImpostos />
          <BlocoDre dre={doMes} carregando={dre.carregando} erro={dre.erro} tentarNovamente={dre.tentarNovamente} />
        </div>
        <div className="min-w-0 space-y-4">
          {alertas}
          <ResumoCartoes contas={contas} resumos={resumos} />
        </div>
      </div>
    </>
  );
}

export default function InicioPage() {
  const { user } = useAuth();
  const { onboardingData } = useOnboarding();
  const { currentDashboardType } = useUserContext();
  const resumo = useResumoFinanceiro();
  const { hoje, contas, lancamentos, regras, resumos, carregando, erro } = resumo;
  const empresarial = currentDashboardType === 'business';
  const nome = onboardingData?.nome_preferido || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Usuário';
  const mes = nomeDoMesDe(hoje);

  const indicadores = useMemo(() => {
    const doMes = resultadoDoPeriodo(regras, inicioDoMes(hoje), fimDoMes(hoje));
    return { doMes, faturas: faturasAbertas(contas, resumos) };
  }, [regras, hoje, contas, resumos]);

  const pendentes = useMemo(() => lancamentos.filter((l) => l.status === 'pendente'), [lancamentos]);
  const { alertas, carregando: carregandoAlertas, erroOrcamento } = useAlertas();

  const cartaoDeAlertas = (
    <Card>
      <CardHeader className="pb-3">
        <h2 className="font-display text-lg font-semibold leading-none tracking-tight">Alertas</h2>
      </CardHeader>
      <CardContent>
        {carregandoAlertas ? (
          <div aria-busy="true">
            <span className="sr-only">Carregando os alertas...</span>
            <Skeleton className="h-11 rounded-lg" />
          </div>
        ) : alertas.length === 0 && !erroOrcamento ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-green-700 dark:text-green-400" />
            Nenhum alerta por enquanto.
          </p>
        ) : (
          <div className="space-y-3">
            {alertas.length > 0 && <ListaDeAlertas alertas={alertas} />}
            {erroOrcamento && <OrcamentoNaoVerificado />}
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <h1 className="truncate font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Olá, {nome}</h1>
            <SectionTourTrigger tourId="dashboard" />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Seu resumo financeiro de hoje.</p>
        </div>
        <div className="shrink-0"><CompactDashboardSelector /></div>
      </div>

      <section aria-label="Lançamento rápido" data-tutorial="inicio-lancamento-rapido">
        <LancamentoRapido variante="barra" />
      </section>

      {carregando && (
        <div aria-busy="true" aria-live="polite" className="space-y-4">
          <span className="sr-only">Carregando o resumo...</span>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: empresarial ? 4 : 3 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
          </div>
          <Skeleton className="h-48 rounded-xl" />
        </div>
      )}

      {!carregando && erro && (
        <Card>
          <CardContent className="space-y-3 p-6" role="alert">
            <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar o resumo.</p>
            <p className="text-sm text-muted-foreground">{erro.message}</p>
            <Button className="h-11 sm:h-10" onClick={resumo.tentarNovamente}>Tentar novamente</Button>
          </CardContent>
        </Card>
      )}

      {!carregando && !erro && empresarial && <InicioEmpresarial resumo={resumo} alertas={cartaoDeAlertas} />}

      {!carregando && !erro && !empresarial && (
        <>
          <section aria-label="Indicadores" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-tutorial="metric-cards">
            <Indicador titulo="Saldo em contas" nota="Soma das contas ativas, sem cartões.">
              <ValorComSinal valor={resumo.disponivel} />
            </Indicador>
            <Indicador titulo="Faturas abertas" nota="Fatura fechada mais a atual de cada cartão.">
              {formatarBRL(indicadores.faturas)}
            </Indicador>
            <Indicador titulo="Sobrou no mês" nota={`Entradas pagas menos gastos pagos em ${mes}.`}>
              <ValorComSinal valor={indicadores.doMes.resultado} rotuloNegativo="Resultado negativo: " />
            </Indicador>
          </section>

          {/* No celular a ordem é a das colunas: orçamento, próximas contas, cartões, objetivos e alertas. */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="min-w-0 space-y-4">
              <BlocoOrcamento lancamentos={lancamentos} hoje={hoje} />
              <div data-tutorial="proximas-contas"><ProximasContas pendentes={pendentes} contas={contas} hoje={hoje} /></div>
            </div>
            <div className="min-w-0 space-y-4">
              <ResumoCartoes contas={contas} resumos={resumos} />
              <BlocoObjetivos hoje={hoje} />
              {cartaoDeAlertas}
            </div>
          </div>
        </>
      )}

      {!carregando && !erro && <ResumoDoMes />}
    </div>
  );
}
