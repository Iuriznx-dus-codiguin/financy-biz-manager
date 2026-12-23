// Início (spec §7 e §8.1): lançamento rápido, indicadores, próximas contas, cartões e alertas. O modo pessoal mostra
// 3 números e os blocos de orçamento e objetivos. A fase 3 acrescenta fluxo projetado, impostos e DRE (o "lucro" do
// empresarial passa a vir da DRE por competência).
import { useMemo } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { ValorComSinal } from '@/features/contas/ValorComSinal';
import { CompactDashboardSelector } from '@/features/dashboards/CompactDashboardSelector';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { faturasAbertas } from '@/features/financeiro/resumo';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { LancamentoRapido } from '@/features/lancamentos/LancamentoRapido';
import { useOnboarding } from '@/features/onboarding/useOnboarding';
import { SectionTourTrigger } from '@/features/onboarding/tour/SectionTourTrigger';
import { dataLocal, fimDoMes, inicioDoMes } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { aPagarAReceber, resultadoDoPeriodo } from '@/shared/lib/financeiro';
import { BlocoObjetivos } from './BlocoObjetivos';
import { BlocoOrcamento } from './BlocoOrcamento';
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

export default function InicioPage() {
  const { user } = useAuth();
  const { onboardingData } = useOnboarding();
  const { currentDashboard } = useDashboard();
  const resumo = useResumoFinanceiro();
  const { hoje, contas, lancamentos, regras, resumos, carregando, erro } = resumo;
  const empresarial = currentDashboard?.type === 'business';
  const nome = onboardingData?.nome_preferido || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Usuário';
  const mes = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(dataLocal(hoje));

  const indicadores = useMemo(() => {
    const doMes = resultadoDoPeriodo(regras, inicioDoMes(hoje), fimDoMes(hoje));
    const { receber, pagar } = aPagarAReceber(regras, hoje);
    return { doMes, receber, pagar, faturas: faturasAbertas(contas, resumos) };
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
            {Array.from({ length: empresarial ? 5 : 3 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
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

      {!carregando && !erro && (
        <>
          <section aria-label="Indicadores" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-tutorial="metric-cards">
            <Indicador titulo="Saldo em contas" nota="Soma das contas ativas, sem cartões.">
              <ValorComSinal valor={resumo.disponivel} />
            </Indicador>
            <Indicador titulo="Faturas abertas" nota="Fatura fechada mais a atual de cada cartão.">
              {formatarBRL(indicadores.faturas)}
            </Indicador>
            <Indicador
              titulo={empresarial ? 'Resultado do mês' : 'Sobrou no mês'}
              nota={`Entradas pagas menos gastos pagos em ${mes}.`}
            >
              <ValorComSinal valor={indicadores.doMes.resultado} rotuloNegativo="Resultado negativo: " />
            </Indicador>
            {empresarial && (
              <>
                <Indicador
                  titulo="A receber 30 dias"
                  nota={indicadores.receber.vencidos > 0 ? `Mais ${formatarBRL(indicadores.receber.vencidos)} já vencidos.` : 'Pendentes com vencimento nos próximos 30 dias.'}
                >
                  {formatarBRL(indicadores.receber.proximos30)}
                </Indicador>
                <Indicador
                  titulo="A pagar 30 dias"
                  nota={indicadores.pagar.vencidos > 0 ? `Mais ${formatarBRL(indicadores.pagar.vencidos)} já vencidos.` : 'Pendentes com vencimento nos próximos 30 dias.'}
                >
                  {formatarBRL(indicadores.pagar.proximos30)}
                </Indicador>
              </>
            )}
          </section>

          {/* No celular a ordem é a das colunas: orçamento, próximas contas, cartões, objetivos e alertas. */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="min-w-0 space-y-4">
              {!empresarial && <BlocoOrcamento lancamentos={lancamentos} hoje={hoje} />}
              <ProximasContas pendentes={pendentes} contas={contas} hoje={hoje} />
            </div>
            <div className="min-w-0 space-y-4">
              {empresarial ? (
                <>
                  {cartaoDeAlertas}
                  <ResumoCartoes contas={contas} resumos={resumos} />
                </>
              ) : (
                <>
                  <ResumoCartoes contas={contas} resumos={resumos} />
                  <BlocoObjetivos hoje={hoje} />
                  {cartaoDeAlertas}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
