// Início comum aos dois modos (spec §7 e §8.1): lançamento rápido, indicadores, próximas contas, cartões e alertas.
// A fase 2 acrescenta orçamento e objetivos; a fase 3, fluxo projetado, impostos e DRE (o "lucro" do empresarial
// passa a vir da DRE por competência).
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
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
import { alertasBasicos } from '@/shared/lib/alertas';
import { dataLocal, fimDoMes, inicioDoMes } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { aPagarAReceber, resultadoDoPeriodo } from '@/shared/lib/financeiro';
import { ehCartao } from '@/features/contas/tipos';
import { ProximasContas } from './ProximasContas';
import { ResumoCartoes } from './ResumoCartoes';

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
  const alertas = useMemo(() => alertasBasicos({
    hoje,
    pendentes: regras.filter((l) => l.status === 'pendente'),
    cartoes: contas
      .filter((c) => ehCartao(c) && !c.arquivada && c.dia_fechamento != null && c.dia_vencimento != null)
      .map((c) => ({ nome: c.nome, dia_fechamento: c.dia_fechamento as number, dia_vencimento: c.dia_vencimento as number })),
  }), [hoje, regras, contas]);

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
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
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
              titulo={empresarial ? 'Resultado do mês (caixa)' : 'Sobrou no mês'}
              nota={`Entradas pagas menos gastos pagos em ${mes}.`}
            >
              <ValorComSinal valor={indicadores.doMes.resultado} rotuloNegativo="Resultado negativo: " />
            </Indicador>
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
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ProximasContas pendentes={pendentes} contas={contas} hoje={hoje} />
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <h2 className="font-display text-lg font-semibold leading-none tracking-tight">Alertas</h2>
                </CardHeader>
                <CardContent>
                  {alertas.length === 0 ? (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                      <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-green-700 dark:text-green-400" />
                      Nenhum alerta por enquanto.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {alertas.map((a) => (
                        <li key={a.tipo}>
                          <Link
                            to={a.rota}
                            className="flex min-h-11 items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                            <span className="min-w-0">
                              <span className="block font-medium">{a.titulo}</span>
                              <span className="block text-sm text-muted-foreground">{a.detalhe}</span>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
              <ResumoCartoes contas={contas} resumos={resumos} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
