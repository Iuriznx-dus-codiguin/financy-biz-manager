// Orçamento mensal por categoria (spec §10): limites, gasto do mês escolhido e sugestões a partir do histórico.
import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useCategoriasPersonalizadas } from '@/features/categorias/useCategoriasPersonalizadas';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { paraRegraCategorizada } from '@/features/financeiro/modelo';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { categoriasDo, nomeDaCategoria } from '@/shared/lib/categorias';
import { dataLocal, inicioDoMes, somarMeses } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import {
  chaveDaCategoria, gastosDoMesAnterior, gastosDoMesPorCategoria, nivelDoOrcamento, resumoDoOrcamento,
  sugestaoPelaMedia, type NivelOrcamento,
} from '@/shared/lib/orcamento';
import { OrcamentoDialog, type OpcaoDeCategoria } from './OrcamentoDialog';
import { SugestaoDialog } from './SugestaoDialog';
import { useExcluirOrcamento, useOrcamentos } from './useOrcamentos';

const ACAO = 'h-11 sm:h-9';

// A cor nunca é o único sinal: o texto ao lado da barra diz o percentual e quanto falta ou passou.
const COR_DA_BARRA: Record<NivelOrcamento, string> = {
  ok: '[&>div]:bg-primary dark:[&>div]:bg-green-500',
  atencao: '[&>div]:bg-amber-700 dark:[&>div]:bg-amber-400',
  estourado: '[&>div]:bg-red-600 dark:[&>div]:bg-red-400',
};

type Dialogo =
  | { tipo: 'definir'; chave?: string }
  | { tipo: 'editar'; chave: string }
  | { tipo: 'sugestao'; fonte: 'media' | 'anterior' }
  | null;

const nomeDoMes = (mes: string, comAno = true) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', ...(comAno && { year: 'numeric' }) }).format(dataLocal(mes));

function Barra({ nome, percentual, nivel, texto }: { nome: string; percentual: number; nivel: NivelOrcamento; texto: string }) {
  const preenchido = Math.min(percentual, 100);
  return (
    <Progress
      value={preenchido}
      aria-label={nome}
      aria-valuenow={preenchido}
      aria-valuetext={texto}
      className={cn('h-2.5 motion-reduce:[&>div]:transition-none', COR_DA_BARRA[nivel])}
    />
  );
}

const textoDoSaldo = (percentual: number, restante: number) =>
  `${percentual}% · ${restante < 0 ? `passou ${formatarBRL(-restante)}` : `faltam ${formatarBRL(restante)}`}`;

export default function OrcamentoPage() {
  const { toast } = useToast();
  const { currentDashboardType: perfil } = useUserContext();
  const { lancamentos, hoje, carregando, erro, tentarNovamente } = useResumoFinanceiro();
  const orcamentosQ = useOrcamentos();
  const { categorias: personalizadas } = useCategoriasPersonalizadas();
  const excluir = useExcluirOrcamento();
  const mesAtual = inicioDoMes(hoje);
  const [mes, setMes] = useState(mesAtual);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [paraRemover, setParaRemover] = useState<string | null>(null);
  const botaoDefinir = useRef<HTMLButtonElement>(null);
  const origemDoFoco = useRef<HTMLElement | null>(null);

  const orcamentos = useMemo(() => orcamentosQ.data ?? [], [orcamentosQ.data]);
  const regras = useMemo(() => lancamentos.map(paraRegraCategorizada), [lancamentos]);
  const resumo = useMemo(() => resumoDoOrcamento(orcamentos, regras, mes), [orcamentos, regras, mes]);
  const porChave = useMemo(
    () => new Map(orcamentos.map((o) => [chaveDaCategoria(o.categoria, o.categoria_personalizada), o])),
    [orcamentos],
  );
  const nomeDe = (categoria: string, personalizada?: string | null) =>
    nomeDaCategoria(perfil, 'despesa', categoria, personalizada);

  const semOrcamento = useMemo(() => {
    const categoriaPorChave = new Map(regras.map((l) => [chaveDaCategoria(l.categoria, l.categoria_personalizada), l]));
    return [...gastosDoMesPorCategoria(regras, mes)]
      .filter(([chave, gasto]) => gasto > 0 && !porChave.has(chave))
      .sort((a, b) => b[1] - a[1])
      .map(([chave, gasto]) => {
        const { categoria, categoria_personalizada } = categoriaPorChave.get(chave)!;
        return { chave, gasto, categoria, categoria_personalizada: categoria_personalizada || '' };
      });
  }, [regras, mes, porChave]);

  // Catálogo do perfil e personalizadas (gravadas como "outros" + nome), sem as que já têm limite.
  const opcoes = (): OpcaoDeCategoria[] => {
    const todas = [
      ...categoriasDo(perfil, 'despesa').map((c) => ({ categoria: c.slug, categoria_personalizada: '', nome: c.nome })),
      ...personalizadas
        .filter((c) => c.tipo === 'despesa' || c.tipo === 'ambos')
        .map((c) => ({ categoria: 'outros', categoria_personalizada: c.nome, nome: c.nome })),
      // Quem tem gasto mas não está em nenhuma das listas (ex.: veio do WhatsApp) também pode ganhar limite.
      ...semOrcamento.map((s) => ({
        categoria: s.categoria_personalizada ? 'outros' : s.categoria,
        categoria_personalizada: s.categoria_personalizada,
        nome: nomeDe(s.categoria, s.categoria_personalizada),
      })),
    ].map((o) => ({ ...o, chave: chaveDaCategoria(o.categoria, o.categoria_personalizada) }));
    return [...new Map(todas.map((o) => [o.chave, o])).values()].filter((o) => !porChave.has(o.chave));
  };

  // As sugestões olham para o mês corrente, não para o mês que está na tela: o limite vale daqui para a frente.
  const linhasSugeridas = (fonte: 'media' | 'anterior') =>
    (fonte === 'media' ? sugestaoPelaMedia(regras, mesAtual) : gastosDoMesAnterior(regras, mesAtual)).map((s) => {
      const chave = chaveDaCategoria(s.categoria, s.categoria_personalizada);
      return { ...s, chave, nome: nomeDe(s.categoria, s.categoria_personalizada), atual: porChave.get(chave)?.valor_mensal ?? null };
    });

  // Os diálogos não têm gatilho do Radix, e o botão que abriu pode sumir (ex.: "Definir limite" depois de salvar):
  // o foco volta para ele ou, se não existir mais, para "Definir orçamento".
  const guardarFoco = () => { origemDoFoco.current = document.activeElement as HTMLElement | null; };
  const devolverFoco = (evento: Event) => {
    evento.preventDefault();
    const origem = origemDoFoco.current;
    (origem?.isConnected ? origem : botaoDefinir.current)?.focus();
  };
  const abrir = (novo: Dialogo) => { guardarFoco(); setDialogo(novo); };
  const fechar = () => setDialogo(null);

  const nomeParaRemover = () => {
    const o = paraRemover ? porChave.get(paraRemover) : undefined;
    return o ? nomeDe(o.categoria, o.categoria_personalizada) : '';
  };
  const confirmarRemocao = () => {
    const o = paraRemover ? porChave.get(paraRemover) : undefined;
    if (!o) return;
    const nome = nomeDe(o.categoria, o.categoria_personalizada);
    excluir.mutate(o.id, {
      onSuccess: () => toast({ title: 'Limite removido', description: nome }),
      onError: (e) => toast({ title: 'Não foi possível remover', description: e.message, variant: 'destructive' }),
      onSettled: () => setParaRemover(null),
    });
  };

  const titulo = <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Orçamento</h1>;

  if (carregando || orcamentosQ.isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <span className="sr-only">Carregando o orçamento...</span>
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-32 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  const falha = orcamentosQ.error ?? erro;
  if (falha) {
    return (
      <div className="space-y-4">
        {titulo}
        <Card>
          <CardContent className="space-y-3 p-6" role="alert">
            <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar o orçamento.</p>
            <p className="text-sm text-muted-foreground">{falha.message}</p>
            <Button className="h-11 sm:h-10" onClick={() => { tentarNovamente(); void orcamentosQ.refetch(); }}>Tentar novamente</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const vazio = orcamentos.length === 0;
  const acoes = (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      <Button ref={botaoDefinir} className="h-11 sm:h-10" onClick={() => abrir({ tipo: 'definir' })}>
        <Plus aria-hidden="true" className="mr-2 h-4 w-4" />Definir orçamento
      </Button>
      <Button variant="outline" className="h-11 sm:h-10" onClick={() => abrir({ tipo: 'sugestao', fonte: 'media' })}>
        Sugerir pela média de 3 meses
      </Button>
      <Button variant="outline" className="h-11 sm:h-10" onClick={() => abrir({ tipo: 'sugestao', fonte: 'anterior' })}>
        Usar gastos do mês passado
      </Button>
    </div>
  );
  const restanteTotal = resumo.orcado - resumo.gasto;
  const edicao = dialogo?.tipo === 'editar' ? porChave.get(dialogo.chave) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          {titulo}
          <p className="mt-1 text-sm text-muted-foreground">Limites mensais de gasto por categoria.</p>
        </div>
        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Mês anterior" onClick={() => setMes(somarMeses(mes, -1))}>
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          </Button>
          <p className="min-w-44 text-center font-medium" aria-live="polite">{nomeDoMes(mes)}</p>
          <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Próximo mês" onClick={() => setMes(somarMeses(mes, 1))}>
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {mes < mesAtual && !vazio && (
        <p className="text-sm text-muted-foreground" role="status">Limites atuais comparados com os gastos de {nomeDoMes(mes)}.</p>
      )}

      {vazio ? (
        <Card>
          <CardContent className="space-y-3 p-6">
            <p className="font-medium">Você ainda não definiu nenhum limite.</p>
            <p className="text-sm text-muted-foreground">
              Escolha quanto quer gastar por mês em cada categoria e acompanhe o que já foi gasto ou está por pagar.
              As sugestões partem dos seus gastos e só valem depois que você confirmar.
            </p>
            {acoes}
          </CardContent>
        </Card>
      ) : (
        <>
          {acoes}

          <Card>
            <CardContent className="space-y-3 p-4 sm:p-6">
              <h2 className="sr-only">Resumo do mês</h2>
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  ['Orçado', resumo.orcado],
                  ['Gasto', resumo.gasto],
                  [restanteTotal < 0 ? 'Passou' : 'Faltam', Math.abs(restanteTotal)],
                ].map(([rotulo, valor]) => (
                  <div key={rotulo}>
                    <dt className="text-sm font-medium text-muted-foreground">{rotulo}</dt>
                    <dd className="font-display text-2xl font-bold tracking-tight">{formatarBRL(valor as number)}</dd>
                  </div>
                ))}
              </dl>
              <Barra
                nome="Total do orçamento"
                percentual={resumo.percentual}
                nivel={nivelDoOrcamento(resumo.gasto, resumo.orcado)}
                texto={textoDoSaldo(resumo.percentual, restanteTotal)}
              />
              <p className="text-sm font-medium">{textoDoSaldo(resumo.percentual, restanteTotal)}</p>
              <p className="text-xs text-muted-foreground">
                Soma só as categorias com limite, incluindo despesas pagas e pendentes do mês.
              </p>
            </CardContent>
          </Card>

          <section aria-labelledby="titulo-limites" className="space-y-3">
            <h2 id="titulo-limites" className="font-display text-lg font-semibold">Limites por categoria</h2>
            <ul className="divide-y rounded-lg border">
              {resumo.itens.map((item) => {
                const nome = nomeDe(item.categoria, item.categoria_personalizada);
                const texto = textoDoSaldo(item.percentual, item.restante);
                return (
                  <li key={item.chave} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:gap-6">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                        <h3 className="break-words font-medium">{nome}</h3>
                        <p className="text-sm text-muted-foreground">{formatarBRL(item.gasto)} de {formatarBRL(item.orcado)}</p>
                      </div>
                      <Barra nome={nome} percentual={item.percentual} nivel={item.nivel} texto={texto} />
                      <p className="text-sm font-medium">{texto}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" className={ACAO} aria-label={`Editar limite de ${nome}`} onClick={() => abrir({ tipo: 'editar', chave: item.chave })}>
                        Editar
                      </Button>
                      <Button variant="outline" className={`${ACAO} text-red-600 dark:text-red-400`} aria-label={`Remover limite de ${nome}`} onClick={() => { guardarFoco(); setParaRemover(item.chave); }}>
                        Remover
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      {semOrcamento.length > 0 && (
        <section aria-labelledby="titulo-sem-orcamento" className="space-y-3">
          <h2 id="titulo-sem-orcamento" className="font-display text-lg font-semibold">Sem orçamento</h2>
          <ul className="divide-y rounded-lg border">
            {semOrcamento.map((s) => {
              const nome = nomeDe(s.categoria, s.categoria_personalizada);
              return (
                <li key={s.chave} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{nome}</p>
                    <p className="text-sm text-muted-foreground">{formatarBRL(s.gasto)} em {nomeDoMes(mes)}</p>
                  </div>
                  <Button variant="outline" className={`${ACAO} shrink-0`} aria-label={`Definir limite para ${nome}`} onClick={() => abrir({ tipo: 'definir', chave: s.chave })}>
                    Definir limite
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {dialogo?.tipo === 'definir' && (
        <OrcamentoDialog opcoes={opcoes()} chaveInicial={dialogo.chave} aoFechar={fechar} aoDevolverFoco={devolverFoco} />
      )}
      {edicao && (
        <OrcamentoDialog
          opcoes={[]}
          edicao={{ orcamento: edicao, nome: nomeDe(edicao.categoria, edicao.categoria_personalizada) }}
          aoFechar={fechar}
          aoDevolverFoco={devolverFoco}
        />
      )}
      {dialogo?.tipo === 'sugestao' && (
        <SugestaoDialog
          titulo={dialogo.fonte === 'media' ? 'Sugestão pela média de 3 meses' : 'Gastos do mês passado'}
          descricao={dialogo.fonte === 'media'
            ? `Média de ${nomeDoMes(somarMeses(mesAtual, -3), false)} a ${nomeDoMes(somarMeses(mesAtual, -1))}, arredondada para cima.`
            : `Gastos de ${nomeDoMes(somarMeses(mesAtual, -1))}, arredondados para cima.`}
          linhas={linhasSugeridas(dialogo.fonte)}
          aoFechar={fechar}
          aoDevolverFoco={devolverFoco}
        />
      )}

      <AlertDialog open={!!paraRemover} onOpenChange={(aberto) => { if (!aberto) setParaRemover(null); }}>
        <AlertDialogContent onCloseAutoFocus={devolverFoco}>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover o limite de {nomeParaRemover()}?</AlertDialogTitle>
            <AlertDialogDescription>Os lançamentos continuam como estão; só o limite mensal deixa de existir.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 sm:h-10">Cancelar</AlertDialogCancel>
            <AlertDialogAction className="h-11 sm:h-10" disabled={excluir.isPending} onClick={(e) => { e.preventDefault(); confirmarRemocao(); }}>
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
