// "Fluxo projetado 90 dias" no Início empresarial: aviso de saldo negativo e o gráfico compacto, com link para o fluxo.
import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useProjecao } from '@/features/fluxo/useFluxoDeCaixa';
import { formatarDataBR } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';

const DIAS = 90;
const ALTURA = 180;

// O recharts só baixa quando este bloco aparece. O gráfico é apoio visual: se o pedaço não carregar, o texto basta.
const Grafico = lazy(() => import('@/features/fluxo/GraficoProjecao')
  .then((m) => ({ default: m.GraficoProjecao }))
  .catch(() => ({ default: () => null })));

export function BlocoFluxoProjetado() {
  const { projecao } = useProjecao(DIAS);
  if (!projecao) return null;
  const { primeiroNegativo, menorSaldo, dias } = projecao;
  const Icone = primeiroNegativo ? AlertTriangle : CheckCircle2;

  return (
    <Card>
      <CardHeader className="pb-3">
        <h2 className="font-display text-lg font-semibold leading-none tracking-tight">Fluxo projetado {DIAS} dias</h2>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className={`flex items-start gap-2 text-sm font-medium ${primeiroNegativo ? 'text-red-600 dark:text-red-400' : ''}`}>
          <Icone aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${primeiroNegativo ? '' : 'text-green-700 dark:text-green-400'}`} />
          {primeiroNegativo ? `O caixa fica negativo em ${formatarDataBR(primeiroNegativo)}.` : 'Sem saldo negativo previsto.'}
        </p>
        <p className="text-sm text-muted-foreground">
          Menor saldo previsto: {formatarBRL(menorSaldo.valor)} em {formatarDataBR(menorSaldo.data)}. Ao fim dos {DIAS} dias:{' '}
          {formatarBRL(dias[dias.length - 1].saldo)}.
        </p>
        <Suspense fallback={<Skeleton style={{ height: ALTURA }} />}>
          <Grafico dias={dias} altura={ALTURA} />
        </Suspense>
        <p className="text-sm">
          <Link to="/fluxo-caixa" className="inline-flex min-h-11 items-center font-medium text-green-700 underline-offset-4 hover:underline dark:text-green-400 sm:min-h-0">
            Ver fluxo de caixa
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
