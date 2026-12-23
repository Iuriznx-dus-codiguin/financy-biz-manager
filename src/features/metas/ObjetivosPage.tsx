// Objetivos (no modo empresarial, "Metas"): quanto já foi guardado, sugestão mensal, aportes, resgates e histórico.
import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { ValorComSinal } from '@/features/contas/ValorComSinal';
import { useContas } from '@/features/contas/useContas';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { SectionTourTrigger } from '@/features/onboarding/tour/SectionTourTrigger';
import { dataLocal, formatarDataBR, hojeISO, type DataISO } from '@/shared/lib/datas';
import { formatarBRL, paraCentavos } from '@/shared/lib/dinheiro';
import { progressoDoObjetivo, situacaoDoObjetivo, sugestaoMensal, type SituacaoObjetivo } from '@/shared/lib/objetivos';
import type { AporteObjetivo } from '@/shared/lib/tabelasNovas';
import { AporteDialog } from './AporteDialog';
import { ObjetivoDialog } from './ObjetivoDialog';
import { useAportes, useExcluirAporte, useExcluirObjetivo, useObjetivos, type Objetivo } from './useObjetivos';

const ACAO = 'h-11 sm:h-9';
const PERIGO = 'text-red-600 dark:text-red-400';

const ORDEM: Record<SituacaoObjetivo, number> = { em_andamento: 0, atrasado: 1, concluido: 2 };

// A cor nunca é o único sinal: o selo e o percentual são texto.
const COR_DO_SELO: Record<SituacaoObjetivo, string> = {
  em_andamento: 'text-foreground',
  atrasado: PERIGO,
  concluido: 'text-green-700 dark:text-green-400',
};

const mesEAno = (data: DataISO) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(dataLocal(data));

type Dialogo =
  | { tipo: 'novo' }
  | { tipo: 'editar' | 'guardar' | 'resgatar'; id: string }
  | null;

type Exclusao =
  | { tipo: 'objetivo'; id: string }
  | { tipo: 'aporte'; id: string }
  | null;

export default function ObjetivosPage() {
  const { toast } = useToast();
  const { currentDashboardType } = useUserContext();
  const empresarial = currentDashboardType === 'business';
  const objetivosQ = useObjetivos();
  const aportesQ = useAportes();
  const contasQ = useContas();
  const excluirObjetivo = useExcluirObjetivo();
  const excluirAporte = useExcluirAporte();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [exclusao, setExclusao] = useState<Exclusao>(null);
  const [historico, setHistorico] = useState<string | null>(null);
  const botaoNovo = useRef<HTMLButtonElement>(null);
  const origemDoFoco = useRef<HTMLElement | null>(null);

  const hoje = hojeISO();
  const objetivos = [...(objetivosQ.data ?? [])].sort(
    (a, b) => ORDEM[situacaoDoObjetivo(a, hoje)] - ORDEM[situacaoDoObjetivo(b, hoje)] || a.prazo.localeCompare(b.prazo),
  );

  // O botão que abriu o diálogo pode sumir ou ficar desabilitado: nesse caso o foco vai para o de criar.
  const guardarFoco = () => { origemDoFoco.current = document.activeElement as HTMLElement | null; };
  const devolverFoco = (evento: Event) => {
    evento.preventDefault();
    const origem = origemDoFoco.current;
    (origem?.isConnected && !origem.matches(':disabled') ? origem : botaoNovo.current)?.focus();
  };
  const abrir = (novo: Dialogo) => { guardarFoco(); setDialogo(novo); };
  const pedirExclusao = (nova: Exclusao) => { guardarFoco(); setExclusao(nova); };
  const fechar = () => setDialogo(null);

  const confirmarExclusao = () => {
    if (!exclusao) return;
    const mutacao = exclusao.tipo === 'objetivo' ? excluirObjetivo : excluirAporte;
    const titulo = exclusao.tipo === 'aporte' ? 'Registro excluído' : empresarial ? 'Meta excluída' : 'Objetivo excluído';
    mutacao.mutate(exclusao.id, {
      onSuccess: () => toast({ title: titulo }),
      onError: (e) => toast({ title: 'Não foi possível excluir', description: e.message, variant: 'destructive' }),
      onSettled: () => setExclusao(null),
    });
  };

  const titulo = (
    <div className="flex items-center gap-1">
      <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{empresarial ? 'Metas' : 'Objetivos'}</h1>
      <SectionTourTrigger tourId="metas" />
    </div>
  );

  if (objetivosQ.isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <span className="sr-only">{empresarial ? 'Carregando as metas...' : 'Carregando os objetivos...'}</span>
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (objetivosQ.error) {
    return (
      <div className="space-y-4">
        {titulo}
        <Card>
          <CardContent className="space-y-3 p-6" role="alert">
            <p className={cn('font-medium', PERIGO)}>
              {empresarial ? 'Não foi possível carregar as metas.' : 'Não foi possível carregar os objetivos.'}
            </p>
            <p className="text-sm text-muted-foreground">{objetivosQ.error.message}</p>
            <Button className="h-11 sm:h-10" onClick={() => void objetivosQ.refetch()}>Tentar novamente</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const emDialogo = dialogo && dialogo.tipo !== 'novo' ? objetivos.find((o) => o.id === dialogo.id) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          {titulo}
          <p className="mt-1 text-sm text-muted-foreground">Junte dinheiro para o que importa, com prazo.</p>
        </div>
        <Button ref={botaoNovo} data-tutorial="add-meta-btn" className="h-11 sm:h-10" onClick={() => abrir({ tipo: 'novo' })}>
          <Plus aria-hidden="true" className="mr-2 h-4 w-4" />{empresarial ? 'Nova meta' : 'Novo objetivo'}
        </Button>
      </div>

      {objetivos.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 p-6">
            <h2 className="font-medium">{empresarial ? 'Crie sua primeira meta' : 'Crie seu primeiro objetivo'}</h2>
            <p className="text-sm text-muted-foreground">
              Defina quanto quer juntar e até quando. A cada valor guardado, o progresso avança.
            </p>
            <Button className="h-11 sm:h-10" onClick={() => abrir({ tipo: 'novo' })}>
              {empresarial ? 'Criar meta' : 'Criar objetivo'}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          {objetivos.map((o) => (
            <li key={o.id} className="min-w-0">
              <CartaoObjetivo
                objetivo={o}
                hoje={hoje}
                empresarial={empresarial}
                historicoAberto={historico === o.id}
                aoAlternarHistorico={() => setHistorico(historico === o.id ? null : o.id)}
                aportes={aportesQ.data?.filter((a) => a.meta_id === o.id)}
                erroDoHistorico={aportesQ.error?.message}
                aoAbrir={(tipo) => abrir({ tipo, id: o.id })}
                aoExcluir={() => pedirExclusao({ tipo: 'objetivo', id: o.id })}
                aoExcluirAporte={(id) => pedirExclusao({ tipo: 'aporte', id })}
              />
            </li>
          ))}
        </ul>
      )}

      {(dialogo?.tipo === 'novo' || (dialogo?.tipo === 'editar' && emDialogo)) && (
        <ObjetivoDialog
          objetivo={emDialogo}
          contas={contasQ.data ?? []}
          empresarial={empresarial}
          aoFechar={fechar}
          aoDevolverFoco={devolverFoco}
        />
      )}
      {(dialogo?.tipo === 'guardar' || dialogo?.tipo === 'resgatar') && emDialogo && (
        <AporteDialog objetivo={emDialogo} tipo={dialogo.tipo} aoFechar={fechar} aoDevolverFoco={devolverFoco} />
      )}

      <AlertDialog open={!!exclusao} onOpenChange={(aberto) => { if (!aberto) setExclusao(null); }}>
        <AlertDialogContent onCloseAutoFocus={devolverFoco}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {exclusao?.tipo === 'aporte' ? 'Excluir este registro?' : empresarial ? 'Excluir a meta?' : 'Excluir o objetivo?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {exclusao?.tipo === 'aporte'
                ? 'O valor guardado é recalculado. Se houver transferência vinculada, ela também é excluída.'
                : 'O histórico é apagado. As transferências entre contas continuam registradas.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 sm:h-10">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="h-11 sm:h-10"
              disabled={excluirObjetivo.isPending || excluirAporte.isPending}
              onClick={(e) => { e.preventDefault(); confirmarExclusao(); }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

interface CartaoProps {
  objetivo: Objetivo;
  hoje: DataISO;
  empresarial: boolean;
  historicoAberto: boolean;
  aoAlternarHistorico: () => void;
  /** undefined = ainda carregando. */
  aportes?: AporteObjetivo[];
  erroDoHistorico?: string;
  aoAbrir: (tipo: 'editar' | 'guardar' | 'resgatar') => void;
  aoExcluir: () => void;
  aoExcluirAporte: (id: string) => void;
}

function CartaoObjetivo({
  objetivo: o, hoje, empresarial, historicoAberto, aoAlternarHistorico, aportes, erroDoHistorico, aoAbrir, aoExcluir, aoExcluirAporte,
}: CartaoProps) {
  const situacao = situacaoDoObjetivo(o, hoje);
  const progresso = progressoDoObjetivo(o);
  const sugestao = sugestaoMensal(o, hoje);
  const guardado = `${formatarBRL(o.valor_atual)} guardado de ${formatarBRL(o.valor_meta)}`;
  const rotulo: Record<SituacaoObjetivo, string> = {
    em_andamento: 'Em andamento',
    atrasado: empresarial ? 'Atrasada' : 'Atrasado',
    concluido: empresarial ? 'Concluída' : 'Concluído',
  };
  const idHistorico = `historico-${o.id}`;

  return (
    <Card>
      <CardContent className="space-y-4 p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-words font-display text-lg font-semibold">{o.titulo}</h2>
            <p className="text-sm text-muted-foreground">Prazo: {formatarDataBR(o.prazo)}</p>
          </div>
          <Badge variant="outline" className={cn('shrink-0', COR_DO_SELO[situacao])}>{rotulo[situacao]}</Badge>
        </div>

        <div className="space-y-2">
          <Progress
            value={progresso}
            aria-label={o.titulo}
            aria-valuenow={progresso}
            aria-valuetext={`${progresso}%, ${guardado}`}
            className="h-2.5 motion-reduce:[&>div]:transition-none dark:[&>div]:bg-green-500"
          />
          <p className="text-sm font-medium">{progresso}% · {guardado}</p>
          {sugestao !== null && sugestao > 0 && (
            <p className="text-sm text-muted-foreground">Guarde {formatarBRL(sugestao)} por mês até {mesEAno(o.prazo)}.</p>
          )}
        </div>

        {/* Colunas arbitrárias: o index.css transforma "grid-cols-2" em uma coluna no celular. */}
        <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 sm:flex sm:flex-wrap">
          <Button className={ACAO} aria-label={`Guardar em ${o.titulo}`} onClick={() => aoAbrir('guardar')}>Guardar</Button>
          <Button variant="outline" className={ACAO} aria-label={`Resgatar de ${o.titulo}`} disabled={o.valor_atual <= 0} onClick={() => aoAbrir('resgatar')}>
            Resgatar
          </Button>
          <Button variant="outline" className={ACAO} aria-label={`Editar ${o.titulo}`} onClick={() => aoAbrir('editar')}>Editar</Button>
          <Button variant="outline" className={cn(ACAO, PERIGO)} aria-label={`Excluir ${o.titulo}`} onClick={aoExcluir}>Excluir</Button>
          <Button
            variant="ghost"
            className={cn(ACAO, 'col-span-2')}
            aria-label={`Histórico de ${o.titulo}`}
            aria-expanded={historicoAberto}
            aria-controls={idHistorico}
            onClick={aoAlternarHistorico}
          >
            Histórico
          </Button>
        </div>

        <div id={idHistorico} hidden={!historicoAberto} className="border-t pt-2" aria-live="polite">
          {erroDoHistorico ? (
            <p role="alert" className={cn('text-sm font-medium', PERIGO)}>{erroDoHistorico}</p>
          ) : !aportes ? (
            <p className="text-sm text-muted-foreground">Carregando o histórico...</p>
          ) : aportes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nada guardado ainda.</p>
          ) : (
            <ul className="divide-y">
              {aportes.map((a) => {
                // Excluir um aporte já resgatado deixaria o guardado negativo.
                const bloqueado = paraCentavos(o.valor_atual) - paraCentavos(a.valor) < 0;
                const tipo = a.valor > 0 ? 'Aporte' : 'Resgate';
                return (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0 text-sm">
                      <p className="flex flex-wrap items-baseline gap-x-2">
                        <span>{formatarDataBR(a.data)} · {tipo}{a.transferencia_id ? ' via transferência' : ''}</span>
                        <ValorComSinal valor={a.valor} />
                      </p>
                      {bloqueado && (
                        <p id={`bloqueio-${a.id}`} className="text-muted-foreground">
                          Não dá para excluir: parte deste valor já foi resgatada. Exclua o resgate antes.
                        </p>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      className={cn(ACAO, PERIGO, 'shrink-0')}
                      aria-label={`Excluir ${tipo.toLowerCase()} de ${formatarBRL(Math.abs(a.valor))} em ${formatarDataBR(a.data)}`}
                      aria-describedby={bloqueado ? `bloqueio-${a.id}` : undefined}
                      disabled={bloqueado}
                      onClick={() => aoExcluirAporte(a.id)}
                    >
                      Excluir
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
