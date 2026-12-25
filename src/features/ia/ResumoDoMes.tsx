// Cartão "Resumo do mês" no fim do Início, nos dois modos. Só chama a IA com um clique (conta no limite diário) e, sem
// o recurso `ia_avancada`, mostra os planos que o incluem.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, Info, Lightbulb, Sparkles, TrendingUp, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { listaEmPortugues } from '@/features/assinatura/regras';
import { useAssinatura } from '@/features/assinatura/useAssinatura';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { hojeISO } from '@/shared/lib/datas';
import { erroDaFunction } from '@/shared/lib/erros';
import { type Insight, mesDoResumo, type OpcaoDeMes, planosComRecurso, situacaoDoErro } from './resumoDoMes';

const TIPOS: Record<Insight['tipo'], { rotulo: string; Icone: LucideIcon; cor: string }> = {
  alerta: { rotulo: 'Atenção', Icone: AlertTriangle, cor: 'text-red-600 dark:text-red-400' },
  sucesso: { rotulo: 'Positivo', Icone: TrendingUp, cor: 'text-green-700 dark:text-green-400' },
  dica: { rotulo: 'Dica', Icone: Lightbulb, cor: 'text-amber-700 dark:text-amber-400' },
  info: { rotulo: 'Informação', Icone: Info, cor: 'text-muted-foreground' },
};

interface Falha {
  situacao: 'bloqueado' | 'limite' | 'erro';
  mensagem: string;
}

function SemRecurso() {
  const { plano } = useAssinatura();
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        O resumo do mês com IA faz parte dos planos {listaEmPortugues(planosComRecurso('ia_avancada', plano?.tipo))}.
      </p>
      <Button asChild variant="outline" className="h-11 sm:h-10">
        <Link to="/assinatura">Ver planos</Link>
      </Button>
    </div>
  );
}

function ItemDoResumo({ insight }: { insight: Insight }) {
  const { rotulo, Icone, cor } = TIPOS[insight.tipo] ?? TIPOS.info;
  return (
    <li className="flex items-start gap-3 rounded-lg border p-3">
      <Icone aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${cor}`} />
      <div className="min-w-0 space-y-1">
        <p className={`text-xs font-semibold uppercase tracking-wide ${cor}`}>{rotulo}</p>
        <h3 className="break-words font-medium">{insight.titulo}</h3>
        <p className="break-words text-sm text-muted-foreground">{insight.descricao}</p>
        {insight.acao && <p className="break-words text-sm"><span className="font-medium">O que fazer:</span> {insight.acao}</p>}
      </div>
    </li>
  );
}

function Gerador({ dashboardId, dashboardType }: { dashboardId: string; dashboardType: string }) {
  const [opcao, setOpcao] = useState<OpcaoDeMes>('atual');
  const resumo = useMutation<Insight[], Falha, boolean>({
    mutationFn: async (forceRefresh) => {
      const { data, error } = await supabase.functions.invoke('ai-financial-insights', {
        body: {
          dashboardId,
          dashboardType,
          timeFilter: opcao === 'anterior' ? 'mes-passado' : 'este-mes',
          mes: mesDoResumo(opcao, hojeISO()),
          forceRefresh,
        },
      });
      if (error) {
        const { mensagem, codigo } = await erroDaFunction(error, 'Não foi possível gerar o resumo. Tente novamente.');
        throw { situacao: situacaoDoErro(codigo ?? undefined), mensagem } satisfies Falha;
      }
      return (data?.insights ?? []).slice(0, 6) as Insight[];
    },
  });

  const { data: insights, error: falha, isPending: gerando } = resumo;
  if (falha?.situacao === 'bloqueado') return <SemRecurso />;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Select
          value={opcao}
          disabled={gerando}
          onValueChange={(valor) => {
            setOpcao(valor as OpcaoDeMes);
            resumo.reset();
          }}
        >
          <SelectTrigger aria-label="Mês do resumo" className="h-11 sm:h-10 sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="atual" className="min-h-11 sm:min-h-0">Este mês</SelectItem>
            <SelectItem value="anterior" className="min-h-11 sm:min-h-0">Mês passado</SelectItem>
          </SelectContent>
        </Select>
        {/* aria-disabled em vez de disabled: o foco continua no botão enquanto a IA responde. */}
        <Button
          variant={insights ? 'outline' : 'default'}
          className="h-11 aria-disabled:opacity-60 sm:h-10"
          aria-busy={gerando}
          aria-disabled={gerando}
          onClick={() => {
            if (!gerando) resumo.mutate(!!insights);
          }}
        >
          {gerando ? 'Gerando o resumo…' : insights ? 'Gerar de novo' : 'Gerar resumo'}
        </Button>
      </div>

      <div aria-live="polite" className="space-y-3">
        {gerando && <Skeleton aria-hidden="true" className="h-20 rounded-lg" />}
        {falha && (
          <p className="text-sm text-red-600 dark:text-red-400">
            {falha.situacao === 'limite' ? 'Você já gerou muitos resumos hoje. Tente de novo amanhã.' : falha.mensagem}
          </p>
        )}
        {insights && (
          <>
            <ul className="space-y-3">
              {insights.map((insight, i) => <ItemDoResumo key={i} insight={insight} />)}
            </ul>
            <p className="text-xs text-muted-foreground">Feito por IA com os números do app. Confira antes de decidir.</p>
          </>
        )}
      </div>
    </div>
  );
}

export function ResumoDoMes() {
  const { temRecurso, carregando } = useAssinatura();
  const { currentDashboard } = useDashboard();

  return (
    <Card>
      <CardHeader className="pb-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold leading-none tracking-tight">
          <Sparkles aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
          Resumo do mês
        </h2>
      </CardHeader>
      <CardContent>
        {carregando || !currentDashboard ? (
          <div aria-busy="true">
            <span className="sr-only">Carregando o resumo do mês...</span>
            <Skeleton className="h-11 rounded-lg" />
          </div>
        ) : !temRecurso('ia_avancada') ? (
          <SemRecurso />
        ) : (
          // A chave descarta o resumo ao trocar de perfil.
          <Gerador key={currentDashboard.id} dashboardId={currentDashboard.id} dashboardType={currentDashboard.type} />
        )}
      </CardContent>
    </Card>
  );
}
