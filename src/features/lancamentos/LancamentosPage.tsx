// Lançamentos: entradas e gastos na mesma lista, com filtros (estado na URL), resumo, parcelas e "marcar como pago".
import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { HandCoins, Plus, Repeat, TrendingDown, TrendingUp } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/features/auth/useAuth';
import { useFocoDeVolta } from '@/features/cadastros/useFocoDeVolta';
import { useCategoriasPersonalizadas } from '@/features/categorias/useCategoriasPersonalizadas';
import { ValorComSinal } from '@/features/contas/ValorComSinal';
import { ehCartao } from '@/features/contas/tipos';
import { useAposMutacao, useContas } from '@/features/contas/useContas';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useUserContext } from '@/features/dashboards/useUserContext';
import type { Lancamento } from '@/features/financeiro/modelo';
import { SectionTourTrigger } from '@/features/onboarding/tour/SectionTourTrigger';
import { categoriasDo, ehNaoClassificada, nomeDaCategoria } from '@/shared/lib/categorias';
import { dataLocal, formatarData, hojeISO } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { getLabel } from '@/shared/lib/nomenclature';
import { paraFormulario, paraLinha } from '@/features/financeiro/modelo';
import { mensagemDeErro } from '@/shared/lib/erros';
import { tabelaDeLancamentos } from '@/shared/lib/tabelasNovas';
import { SpreadsheetImportExport } from '@/shared/ui/SpreadsheetImportExport';
import { RecurringTransactions } from './RecurringTransactions';
import { FiltrosLancamentos, type OpcaoCategoria } from './FiltrosLancamentos';
import { LancamentoForm, type LancamentoFormProps } from './LancamentoForm';
import { LancamentoItem } from './LancamentoItem';
import { MarcarComoPagoDialog } from './MarcarComoPagoDialog';
import { RetiradaDialog } from './RetiradaDialog';
import { agruparPorDia, filtrarLancamentos, filtroDaUrl, resumoDoFiltro, urlDoFiltro, type FiltroLancamentos } from './filtro';
import { COLUNAS_MODELO, lancamentosDaPlanilha, linhasParaExportar } from './planilha';
import { useExcluirLancamento, useLancamentos, useMarcarComoPendente } from './useLancamentos';

const BOTAO = 'h-11 sm:h-10';

const tituloDoDia = (iso: string) => dataLocal(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

export default function LancamentosPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const { currentDashboard } = useDashboard();
  const { currentDashboardType: perfil } = useUserContext();
  const [params, setParams] = useSearchParams();
  const hoje = hojeISO();
  const filtro = useMemo(() => filtroDaUrl(params, hoje), [params, hoje]);
  const mudarFiltro = useCallback((f: FiltroLancamentos) => setParams(urlDoFiltro(f), { replace: true }), [setParams]);

  // No todo o período as pontas são as de TODO_PERIODO: mesma chave de cache do Início, que já lê o histórico inteiro.
  const lancQ = useLancamentos({ inicio: filtro.inicio, fim: filtro.fim });
  const contasQ = useContas();
  const { categorias: personalizadas, getCategoriasParaTipo } = useCategoriasPersonalizadas();
  const marcarPendente = useMarcarComoPendente();
  const excluir = useExcluirLancamento();
  const aposMutacao = useAposMutacao();

  const [formulario, setFormulario] = useState<{ chave: number; inicial?: LancamentoFormProps['inicial'] } | null>(null);
  const [paraPagar, setParaPagar] = useState<Lancamento | null>(null);
  const [paraExcluir, setParaExcluir] = useState<Lancamento | null>(null);
  const [recorrenciasAbertas, setRecorrenciasAbertas] = useState(false);
  const [retiradaAberta, setRetiradaAberta] = useState(false);
  const focoDaRetirada = useFocoDeVolta();
  const empresarial = perfil === 'business';

  const contas = useMemo(() => contasQ.data ?? [], [contasQ.data]);
  const principalId = contas.find((c) => c.principal)?.id ?? null;
  const contaPorId = useMemo(() => new Map(contas.map((c) => [c.id, c])), [contas]);
  const contaDe = (l: Lancamento) => contaPorId.get(l.contaId ?? principalId ?? '') ?? null;

  const visiveis = useMemo(
    () => filtrarLancamentos(lancQ.data ?? [], filtro, hoje, principalId),
    [lancQ.data, filtro, hoje, principalId],
  );
  // A receber e a pagar: do mais antigo ao mais novo, com os vencidos primeiro.
  const ordem = filtro.situacao === 'pendente' || filtro.situacao === 'vencida' ? 'asc' : 'desc';
  const grupos = useMemo(() => agruparPorDia(visiveis, ordem), [visiveis, ordem]);
  const resumo = useMemo(() => resumoDoFiltro(visiveis, filtro.inicio, filtro.fim, hoje), [visiveis, filtro.inicio, filtro.fim, hoje]);

  const rotuloReceita = getLabel('receita', perfil);
  const rotuloDespesa = getLabel('despesa', perfil);
  const rotuloRecebido = perfil === 'personal' ? 'Entradas recebidas' : 'Receitas recebidas';
  const rotuloPago = perfil === 'personal' ? 'Gastos pagos' : 'Despesas pagas';

  const opcoesCategoria = useMemo<OpcaoCategoria[]>(() => {
    const tipos = filtro.tipo ? [filtro.tipo] : (['receita', 'despesa'] as const);
    const mapa = new Map<string, string>();
    for (const t of tipos) {
      for (const c of categoriasDo(perfil, t)) if (!mapa.has(c.slug)) mapa.set(c.slug, c.nome);
      for (const p of getCategoriasParaTipo(t)) if (!mapa.has(p.nome)) mapa.set(p.nome, p.nome);
    }
    return [...mapa].map(([valor, rotulo]) => ({ valor, rotulo })).sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
    // getCategoriasParaTipo muda a cada render; a lista de personalizadas é a dependência real.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfil, filtro.tipo, personalizadas]);

  // Categorias antigas gravavam o nome da personalizada em `categoria`: valem como classificadas.
  const nomesPersonalizados = useMemo(() => new Set(personalizadas.map((p) => p.nome)), [personalizadas]);
  const naoClassificada = (l: Lancamento) =>
    ehNaoClassificada(perfil, l.tipo, l.categoria, l.categoriaPersonalizada) && !nomesPersonalizados.has(l.categoria);

  const abrirNovo = () => setFormulario({ chave: Date.now(), inicial: filtro.tipo ? { tipo: filtro.tipo } : undefined });
  const abrirEdicao = (l: Lancamento) => setFormulario({ chave: l.id, inicial: paraFormulario(l) });

  const voltarParaPendente = (l: Lancamento) => {
    marcarPendente.mutate({ tipo: l.tipo, id: l.id }, {
      onSuccess: () => toast({ title: 'Voltou para pendente', description: l.descricao }),
      onError: (e) => toast({ title: 'Não foi possível concluir', description: e.message, variant: 'destructive' }),
    });
  };

  const confirmarExclusao = (inteira: boolean) => {
    const l = paraExcluir;
    if (!l) return;
    excluir.mutate({ tipo: l.tipo, id: l.id, grupo: inteira ? l.parcela?.grupo : null, vinculo: l.vinculoId }, {
      onSuccess: () => toast({ title: inteira ? 'Compra excluída' : 'Lançamento excluído', description: l.descricao }),
      onError: (e) => toast({ title: 'Não foi possível excluir', description: e.message, variant: 'destructive' }),
      onSettled: () => setParaExcluir(null),
    });
  };

  const importar = async (linhas: Parameters<typeof lancamentosDaPlanilha>[0]) => {
    if (!currentDashboard || !user) return { inserted: 0, skipped: linhas.length };
    const { validos, ignoradas } = lancamentosDaPlanilha(linhas, currentDashboard.id, filtro.tipo, { perfil, personalizadas });
    let inseridos = 0;
    let puladas = ignoradas;
    let motivo: string | undefined;
    for (const tipo of ['receita', 'despesa'] as const) {
      const doTipo = validos.filter((v) => v.tipo === tipo);
      for (let i = 0; i < doTipo.length; i += 100) {
        const lote = doTipo.slice(i, i + 100);
        const { error } = await tabelaDeLancamentos(tipo).insert(lote.map((v) => ({ ...paraLinha(v), user_id: user.id })));
        if (error) {
          puladas += lote.length;
          motivo ??= mensagemDeErro(error);
        } else inseridos += lote.length;
      }
    }
    if (motivo) toast({ title: 'Parte da planilha não foi importada', description: motivo, variant: 'destructive' });
    await aposMutacao();
    return { inserted: inseridos, skipped: puladas };
  };

  const titulo = (
    <div className="flex items-center gap-1">
      <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Lançamentos</h1>
      <SectionTourTrigger tourId="lancamentos" />
    </div>
  );

  if (lancQ.isLoading || contasQ.isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <span className="sr-only">Carregando lançamentos...</span>
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-28 rounded-xl" />
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
      </div>
    );
  }

  const erro = lancQ.error ?? contasQ.error;
  if (erro) {
    return (
      <div className="space-y-4">
        {titulo}
        <Card>
          <CardContent className="space-y-3 p-6" role="alert">
            <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar seus lançamentos.</p>
            <p className="text-sm text-muted-foreground">{erro instanceof Error ? erro.message : mensagemDeErro(erro)}</p>
            <Button className="h-11 sm:h-10" onClick={() => { void lancQ.refetch(); void contasQ.refetch(); }}>Tentar novamente</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const semFiltro = !filtro.tipo && !filtro.situacao && !filtro.contaId && !filtro.categoria && !filtro.busca;
  const periodo = filtro.todoPeriodo ? 'todo o período' : `${formatarData(filtro.inicio)} a ${formatarData(filtro.fim)}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          {titulo}
          <p className="mt-1 text-sm text-muted-foreground">{getLabel('receitas', perfil)} e {getLabel('despesas', perfil).toLowerCase()} na mesma lista.</p>
        </div>
        <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 sm:flex sm:flex-wrap">
          <Button className={BOTAO} onClick={abrirNovo} data-tutorial="add-lancamento-btn">
            <Plus aria-hidden="true" className="mr-2 h-4 w-4" />Novo lançamento
          </Button>
          <div className="[&_button]:h-11 sm:[&_button]:h-10 [&_button]:w-full sm:[&_button]:w-auto">
            <SpreadsheetImportExport
              entityLabel="Lançamentos"
              fileBaseName="lancamentos"
              compact={false}
              templateColumns={COLUNAS_MODELO}
              getExportRows={() => linhasParaExportar(visiveis)}
              onImport={importar}
            />
          </div>
          {empresarial && (
            <Button variant="outline" className={BOTAO} onClick={(e) => { focoDaRetirada.guardar(e.currentTarget); setRetiradaAberta(true); }}>
              <HandCoins aria-hidden="true" className="mr-2 h-4 w-4" />Retirada do sócio
            </Button>
          )}
          <Button variant="outline" className={BOTAO} onClick={() => setRecorrenciasAbertas(true)}>
            <Repeat aria-hidden="true" className="mr-2 h-4 w-4" />Recorrências
          </Button>
        </div>
      </div>

      <div data-tutorial="filter-lancamentos">
        <FiltrosLancamentos
          filtro={filtro}
          aoMudar={mudarFiltro}
          contas={contas}
          categorias={opcoesCategoria}
          rotuloReceitas={getLabel('receitas', perfil)}
          rotuloDespesas={getLabel('despesas', perfil)}
          comAtalhos={empresarial}
        />
      </div>

      <section aria-label="Resumo do filtro" className="space-y-2">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Card><CardContent className="p-4">
            <p className="text-sm text-muted-foreground">{rotuloRecebido}</p>
            <p className="flex items-center gap-1 text-xl font-bold tabular-nums text-green-700 dark:text-green-400">
              <TrendingUp aria-hidden="true" className="h-4 w-4" />{formatarBRL(resumo.recebido)}
            </p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-sm text-muted-foreground">{rotuloPago}</p>
            <p className="flex items-center gap-1 text-xl font-bold tabular-nums text-red-600 dark:text-red-400">
              <TrendingDown aria-hidden="true" className="h-4 w-4" />{formatarBRL(resumo.pago)}
            </p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Resultado (só pagos)</p>
            <p className="text-xl font-bold"><ValorComSinal valor={resumo.resultado} rotuloNegativo="Resultado negativo: " /></p>
          </CardContent></Card>
        </div>
        {(resumo.aReceber > 0 || resumo.aPagar > 0) && (
          <p className="text-sm text-muted-foreground tabular-nums">
            {[
              resumo.aReceber > 0 && `A receber ${formatarBRL(resumo.aReceber)}`,
              resumo.aPagar > 0 && `A pagar ${formatarBRL(resumo.aPagar)}`,
              resumo.vencidas > 0 && `${resumo.vencidas} ${resumo.vencidas === 1 ? 'vencida' : 'vencidas'}`,
            ].filter(Boolean).join(' · ')}
          </p>
        )}
      </section>

      {grupos.length === 0 ? (
        <Card><CardContent className="space-y-3 p-6">
          <p className="font-medium">
            {!semFiltro ? 'Nenhum lançamento encontrado com esses filtros.' : filtro.todoPeriodo ? 'Nenhum lançamento ainda.' : 'Nenhum lançamento neste mês.'}
          </p>
          <p className="text-sm text-muted-foreground">
            {!semFiltro ? 'Tente ajustar ou limpar os filtros.' : filtro.todoPeriodo ? 'Registre o primeiro.' : 'Registre o primeiro ou mude o mês.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button className={BOTAO} onClick={abrirNovo}>Novo lançamento</Button>
            {!semFiltro && (
              <Button variant="outline" className={BOTAO} onClick={() => mudarFiltro({ inicio: filtro.inicio, fim: filtro.fim, todoPeriodo: filtro.todoPeriodo })}>
                Limpar filtros
              </Button>
            )}
          </div>
        </CardContent></Card>
      ) : (
        <div className="space-y-5">
          {grupos.map((g) => (
            <section key={g.data} aria-labelledby={`dia-${g.data}`}>
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <h2 id={`dia-${g.data}`} className="font-display text-base font-semibold first-letter:uppercase">{tituloDoDia(g.data)}</h2>
                <p className="text-sm text-muted-foreground">
                  Total do dia: <ValorComSinal valor={g.saldoDoDia / 100} rotuloNegativo="Negativo: " className="font-medium" />
                </p>
              </div>
              <ul className="divide-y rounded-lg border">
                {g.itens.map((l) => {
                  const conta = contaDe(l);
                  return (
                    <LancamentoItem
                      key={`${l.tipo}-${l.id}`}
                      lancamento={l}
                      hoje={hoje}
                      nomeCategoria={nomeDaCategoria(perfil, l.tipo, l.categoria, l.categoriaPersonalizada)}
                      nomeConta={conta?.nome ?? null}
                      noCartao={!!conta && ehCartao(conta)}
                      naoClassificada={naoClassificada(l)}
                      rotuloTipo={l.tipo === 'receita' ? rotuloReceita : rotuloDespesa}
                      aoMarcarComoPago={() => setParaPagar(l)}
                      aoVoltarParaPendente={() => voltarParaPendente(l)}
                      aoEditar={() => abrirEdicao(l)}
                      aoExcluir={() => setParaExcluir(l)}
                    />
                  );
                })}
              </ul>
            </section>
          ))}
          <p className="text-xs text-muted-foreground">{visiveis.length} {visiveis.length === 1 ? 'lançamento' : 'lançamentos'} · datas: {periodo}</p>
        </div>
      )}

      {formulario && (
        <LancamentoForm key={formulario.chave} aberto aoFechar={() => setFormulario(null)} inicial={formulario.inicial} />
      )}
      <RetiradaDialog aberto={retiradaAberta} aoFechar={() => { setRetiradaAberta(false); focoDaRetirada.voltar(); }} />
      <MarcarComoPagoDialog lancamento={paraPagar} contas={contas} onFechar={() => setParaPagar(null)} />

      <Dialog open={recorrenciasAbertas} onOpenChange={setRecorrenciasAbertas}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Recorrências</DialogTitle>
            <DialogDescription>Lançamentos que se repetem e a data da próxima cópia.</DialogDescription>
          </DialogHeader>
          <RecurringTransactions aoProcessar={() => { void aposMutacao(); }} />
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!paraExcluir} onOpenChange={(aberto) => { if (!aberto) setParaExcluir(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {paraExcluir?.descricao}?</AlertDialogTitle>
            <AlertDialogDescription>
              {paraExcluir?.vinculoId
                ? 'É uma retirada do sócio: o lançamento ligado no outro perfil, se houver, também será excluído. A exclusão não pode ser desfeita.'
                : paraExcluir?.parcela
                ? `Esta é a parcela ${paraExcluir.parcela.numero} de ${paraExcluir.parcela.total}. Excluir só esta ou a compra toda? Não pode ser desfeito.`
                : 'A exclusão não pode ser desfeita.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="h-11 sm:h-10">Cancelar</AlertDialogCancel>
            <AlertDialogAction className="h-11 sm:h-10" onClick={() => confirmarExclusao(false)}>{paraExcluir?.parcela ? 'Só esta parcela' : 'Excluir'}</AlertDialogAction>
            {paraExcluir?.parcela && <AlertDialogAction className="h-11 sm:h-10" onClick={() => confirmarExclusao(true)}>A compra toda</AlertDialogAction>}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
