// Revisão do extrato importado: o usuário confere data, descrição, valor e categoria de cada transação pendente,
// vê as que parecem repetir um lançamento e escolhe o que importar ou ignorar.
import { useMemo, useState } from 'react';
import { AlertTriangle, TrendingDown, TrendingUp } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useDashboard } from '@/features/dashboards/useDashboard';
import type { Lancamento } from '@/features/financeiro/modelo';
import { categoriasDo } from '@/shared/lib/categorias';
import { formatarDataBR } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';
import { contasDePagamento } from '../tipos';
import { CATEGORIA_NAO_CLASSIFICADA, idsPossiveisDuplicados, sugestaoValida, tipoDoValor } from './sugestoes';
import { useImportacao, usePendentesDoPerfil } from './useImportacao';

const CAMPO = 'h-11 sm:h-10';
const BOTAO = 'h-11 sm:h-10';
const POR_PARTE = 50;
const SELO = 'gap-1 whitespace-nowrap font-medium';

interface Props {
  aberto: boolean;
  onAberto: (aberto: boolean) => void;
  contas: ContaFinanceira[];
  /** Conta que abre selecionada (a que acabou de receber o extrato). */
  contaInicialId: string | null;
  /** Histórico do perfil, para achar possíveis duplicados. */
  lancamentos: Lancamento[];
}

export function RevisaoImportacao({ aberto, onAberto, contas, contaInicialId, lancamentos }: Props) {
  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="px-6 pb-3 pt-6 pr-12">
          <DialogTitle>Revisar extrato importado</DialogTitle>
          <DialogDescription>
            Confira as categorias e marque o que deve virar lançamento. Nada é lançado antes de você confirmar.
          </DialogDescription>
        </DialogHeader>
        <Conteudo contas={contasDePagamento(contas)} contaInicialId={contaInicialId} lancamentos={lancamentos} aoFechar={() => onAberto(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({ contas, contaInicialId, lancamentos, aoFechar }: {
  contas: ContaFinanceira[]; contaInicialId: string | null; lancamentos: Lancamento[]; aoFechar: () => void;
}) {
  const { toast } = useToast();
  const { currentDashboard } = useDashboard();
  const perfil = currentDashboard?.type === 'business' ? 'business' : 'personal';
  const doPerfil = usePendentesDoPerfil();
  // Conta escolhida à mão; sem escolha, vale a que abriu a revisão ou a primeira que tem pendentes.
  const [escolhida, setEscolhida] = useState<string | null>(contaInicialId);
  const contaAtiva = escolhida ?? doPerfil.data?.[0]?.conta_id ?? contas[0]?.id ?? '';
  const { pendentes, confirmar, ignorar, ocupado } = useImportacao(contaAtiva);
  // Marcações e categorias escolhidas à mão, por id; o que não foi tocado segue o padrão (sugestão, não duplicado).
  const [marcadas, setMarcadas] = useState<Record<string, boolean>>({});
  const [categorias, setCategorias] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmandoIgnorar, setConfirmandoIgnorar] = useState(false);
  // A lista aparece em partes de 50 linhas; contagens, "selecionar todas" e o padrão de duplicados valem para todas.
  const [visiveis, setVisiveis] = useState(POR_PARTE);

  const contagemPorConta = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const t of doPerfil.data ?? []) mapa.set(t.conta_id, (mapa.get(t.conta_id) ?? 0) + 1);
    return mapa;
  }, [doPerfil.data]);

  const lista = useMemo(() => pendentes.data ?? [], [pendentes.data]);
  const principalId = contas.find((c) => c.principal)?.id ?? '';
  const duplicados = useMemo(() => idsPossiveisDuplicados(lista, lancamentos, principalId), [lista, lancamentos, principalId]);

  const marcada = (id: string) => marcadas[id] ?? !duplicados.has(id);
  const categoriaDe = (id: string, sugerida: string | null, valor: number) =>
    categorias[id] ?? sugestaoValida(sugerida, valor, perfil) ?? CATEGORIA_NAO_CLASSIFICADA;

  const selecionadas = lista.filter((t) => marcada(t.id));
  const todas = lista.length > 0 && selecionadas.length === lista.length;
  const algumas = selecionadas.length > 0 && !todas;
  const semCategoria = selecionadas.filter((t) => categoriaDe(t.id, t.categoria_sugerida, t.valor) === CATEGORIA_NAO_CLASSIFICADA).length;

  const marcarTodas = (valor: boolean) => setMarcadas(Object.fromEntries(lista.map((t) => [t.id, valor])));

  const importar = async () => {
    setErro(null);
    setAviso(null);
    try {
      const criados = await confirmar(selecionadas.map((t) => ({ id: t.id, categoria: categoriaDe(t.id, t.categoria_sugerida, t.valor) })));
      const texto = criados === 1 ? '1 lançamento criado' : `${criados} lançamentos criados`;
      setAviso(`${texto}.`);
      toast({ title: 'Importação concluída', description: texto });
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível importar as transações.');
    }
  };

  const ignorarSelecionadas = async () => {
    setConfirmandoIgnorar(false);
    setErro(null);
    setAviso(null);
    const n = selecionadas.length;
    try {
      await ignorar(selecionadas.map((t) => t.id));
      setAviso(`${n === 1 ? '1 transação ignorada' : `${n} transações ignoradas`}.`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível ignorar as transações.');
    }
  };

  return (
    <>
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-2">
      {contas.length > 1 && (
        <div className="space-y-2">
          <Label htmlFor="revisao-conta">Conta</Label>
          <Select value={contaAtiva} onValueChange={(v) => { setEscolhida(v); setVisiveis(POR_PARTE); setErro(null); setAviso(null); }}>
            <SelectTrigger id="revisao-conta" className={CAMPO}><SelectValue placeholder="Escolha a conta" /></SelectTrigger>
            <SelectContent>
              {contas.map((c) => {
                const n = contagemPorConta.get(c.id) ?? 0;
                return <SelectItem key={c.id} value={c.id}>{c.nome}{n > 0 ? ` (${n} para revisar)` : ''}</SelectItem>;
              })}
            </SelectContent>
          </Select>
        </div>
      )}

      <div role="status" aria-live="polite" className="min-h-5 text-sm font-medium">{aviso}</div>
      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}

      {pendentes.isLoading ? (
        <div aria-busy="true" className="space-y-2">
          <span className="sr-only">Carregando transações...</span>
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}
        </div>
      ) : pendentes.error ? (
        <div role="alert" className="space-y-3">
          <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar as transações.</p>
          <p className="text-sm text-muted-foreground">{pendentes.error.message}</p>
          <Button className={BOTAO} onClick={() => void pendentes.refetch()}>Tentar novamente</Button>
        </div>
      ) : lista.length === 0 ? (
        <div className="space-y-3 rounded-md border p-4">
          <p className="font-medium">Nenhuma transação para revisar nesta conta.</p>
          <p className="text-sm text-muted-foreground">Use "Importar extrato" para enviar um novo arquivo.</p>
          <Button variant="outline" className={BOTAO} onClick={aoFechar}>Fechar</Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="font-medium">{lista.length} {lista.length === 1 ? 'transação para revisar' : 'transações para revisar'}</p>
            <div className="flex items-center gap-2">
              <Checkbox
                id="revisao-todas"
                className="relative h-5 w-5 after:absolute after:-inset-3 after:content-['']"
                checked={algumas ? 'indeterminate' : todas}
                onCheckedChange={(v) => marcarTodas(v === true)}
              />
              <Label htmlFor="revisao-todas" className="cursor-pointer">Selecionar todas</Label>
            </div>
          </div>

          <ul className="divide-y rounded-lg border" aria-label="Transações para revisar">
            {lista.slice(0, visiveis).map((t) => {
              const receita = tipoDoValor(t.valor) === 'receita';
              const Icone = receita ? TrendingUp : TrendingDown;
              const opcoes = categoriasDo(perfil, tipoDoValor(t.valor));
              return (
                <li key={t.id} className="space-y-2 p-3">
                  <div className="flex items-start gap-3">
                    <Checkbox
                      className="relative mt-1 h-5 w-5 shrink-0 after:absolute after:-inset-3 after:content-['']"
                      aria-label={`Importar: ${t.descricao}`}
                      checked={marcada(t.id)}
                      onCheckedChange={(v) => setMarcadas((m) => ({ ...m, [t.id]: v === true }))}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-medium">{t.descricao}</p>
                      <p className="text-sm text-muted-foreground">{formatarDataBR(t.data)}</p>
                    </div>
                    <p className={cn('flex shrink-0 items-center gap-1 text-right font-semibold tabular-nums', receita ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400')}>
                      <Icone aria-hidden="true" className="h-4 w-4" />
                      <span className="sr-only">{receita ? 'Entrada' : 'Saída'}: </span>
                      {receita ? '+' : '−'} {formatarBRL(Math.abs(t.valor))}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-8">
                    {duplicados.has(t.id) && (
                      <Badge variant="outline" className={cn(SELO, 'border-amber-700 text-amber-800 dark:border-amber-400 dark:text-amber-300')}>
                        <AlertTriangle aria-hidden="true" className="h-3 w-3" />Possível duplicado
                        <span className="sr-only">: já existe um lançamento parecido nesta conta</span>
                      </Badge>
                    )}
                  </div>
                  <div className="pl-8 sm:max-w-sm">
                    <Label htmlFor={`categoria-${t.id}`} className="sr-only">Categoria de {t.descricao}</Label>
                    <Select value={categoriaDe(t.id, t.categoria_sugerida, t.valor)} onValueChange={(v) => setCategorias((c) => ({ ...c, [t.id]: v }))}>
                      <SelectTrigger id={`categoria-${t.id}`} className={CAMPO}><SelectValue placeholder="Categoria" /></SelectTrigger>
                      <SelectContent>
                        {opcoes.map((c) => <SelectItem key={c.slug} value={c.slug}>{c.nome}</SelectItem>)}
                        <SelectItem value={CATEGORIA_NAO_CLASSIFICADA}>Não classificado</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </li>
              );
            })}
          </ul>

          {lista.length > visiveis && (
            <Button variant="outline" className={`${BOTAO} w-full`} onClick={() => setVisiveis((v) => v + POR_PARTE)}>
              Mostrar mais ({lista.length - visiveis} {lista.length - visiveis === 1 ? 'restante' : 'restantes'})
            </Button>
          )}

          {semCategoria > 0 && (
            <p className="text-sm text-muted-foreground">
              {semCategoria} {semCategoria === 1 ? 'transação selecionada entra' : 'transações selecionadas entram'} como "Não classificado"; dá para reclassificar depois em Lançamentos.
            </p>
          )}

        </>
      )}


    </div>

    {lista.length > 0 && !pendentes.isLoading && !pendentes.error && (
      <div className="flex flex-col gap-2 border-t bg-background px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-medium" aria-live="polite">
          {selecionadas.length} de {lista.length} {selecionadas.length === 1 ? 'selecionada' : 'selecionadas'}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" className={BOTAO} disabled={ocupado || selecionadas.length === 0} onClick={() => setConfirmandoIgnorar(true)}>
            Ignorar selecionadas
          </Button>
          <Button className={BOTAO} disabled={ocupado || selecionadas.length === 0} onClick={() => void importar()}>
            {ocupado ? 'Processando...' : `Importar selecionadas (${selecionadas.length})`}
          </Button>
        </div>
      </div>
    )}

      <AlertDialog open={confirmandoIgnorar} onOpenChange={setConfirmandoIgnorar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ignorar {selecionadas.length} {selecionadas.length === 1 ? 'transação' : 'transações'}?</AlertDialogTitle>
            <AlertDialogDescription>
              Elas não viram lançamentos e não voltam a aparecer se você enviar o mesmo extrato de novo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={BOTAO}>Cancelar</AlertDialogCancel>
            <AlertDialogAction className={BOTAO} onClick={() => void ignorarSelecionadas()}>Ignorar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
