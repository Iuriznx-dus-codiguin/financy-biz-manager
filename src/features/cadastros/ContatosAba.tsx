// Clientes e fornecedores, com quem me deve e a quem devo (pendências de cada um).
import { useMemo, useState } from 'react';
import { AlertTriangle, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { useToast } from '@/hooks/use-toast';
import { normalizarNome } from '@/shared/lib/contatos';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { ContatoDialog } from './ContatoDialog';
import { ROTULOS_TIPO_CONTATO, type Contato } from './modelo';
import { saldosPorContato, type SaldoDoContato } from './saldos';
import { useContatos, useExcluirContato } from './useContatos';
import { useFocoDeVolta } from './useFocoDeVolta';

type Filtro = 'todos' | 'cliente' | 'fornecedor';
type Visao = 'lista' | 'receber' | 'pagar';

const FILTROS: [Filtro, string][] = [['todos', 'Todos'], ['cliente', 'Clientes'], ['fornecedor', 'Fornecedores']];
const VISOES: [Visao, string][] = [['lista', 'Lista completa'], ['receber', 'Quem me deve'], ['pagar', 'A quem devo']];
const SEM_SALDO: SaldoDoContato = { aReceber: 0, aReceberVencido: 0, aPagar: 0, aPagarVencido: 0 };

function Opcoes<T extends string>({ rotulo, opcoes, valor, aoMudar }: {
  rotulo: string; opcoes: [T, string][]; valor: T; aoMudar: (v: T) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:flex" role="group" aria-label={rotulo}>
      {opcoes.map(([v, r]) => (
        <Button key={v} variant={valor === v ? 'secondary' : 'outline'} className={`h-auto min-h-11 whitespace-normal px-2 sm:min-h-10 sm:px-4 ${valor === v ? 'font-semibold ring-1 ring-foreground' : ''}`} aria-pressed={valor === v} onClick={() => aoMudar(v)}>
          {r}
        </Button>
      ))}
    </div>
  );
}

const OpcoesFiltro = Opcoes<Filtro>;
const OpcoesVisao = Opcoes<Visao>;

/** Total pendente e, em destaque, a parte vencida. */
function Saldo({ rotulo, total, vencido }: { rotulo: string; total: number; vencido: number }) {
  if (!total) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:justify-end">
      <span>{rotulo}: <span className="font-semibold tabular-nums">{formatarBRL(total)}</span></span>
      {vencido > 0 && (
        <span className="inline-flex items-center gap-1 rounded-md border border-destructive bg-destructive/10 px-2 py-0.5 font-medium">
          <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />{formatarBRL(vencido)} vencido
        </span>
      )}
    </div>
  );
}

export function ContatosAba() {
  const { toast } = useToast();
  const consulta = useContatos();
  const { lancamentos, hoje, carregando, erro, tentarNovamente } = useResumoFinanceiro();
  const excluir = useExcluirContato();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [visao, setVisao] = useState<Visao>('lista');
  const [edicao, setEdicao] = useState<{ contato: Contato | null } | null>(null);
  const [paraExcluir, setParaExcluir] = useState<Contato | null>(null);
  const foco = useFocoDeVolta();

  const contatos = useMemo(() => consulta.data ?? [], [consulta.data]);
  const saldos = useMemo(() => saldosPorContato(lancamentos, contatos, hoje), [lancamentos, contatos, hoje]);

  if (carregando || consulta.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-live="polite">
        <span className="sr-only">Carregando os contatos...</span>
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  const falha = consulta.error ?? erro;
  if (falha) {
    return (
      <Card>
        <CardContent className="space-y-3 p-6" role="alert">
          <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar os contatos.</p>
          <p className="text-sm text-muted-foreground">{falha.message}</p>
          <Button className="h-11 sm:h-10" onClick={() => { tentarNovamente(); void consulta.refetch(); }}>Tentar novamente</Button>
        </CardContent>
      </Card>
    );
  }

  const saldoDe = (c: Contato) => saldos.get(c.id) ?? SEM_SALDO;
  const termo = normalizarNome(busca);
  const filtrados = contatos.filter((c) => (filtro === 'todos' || c.tipo === filtro || c.tipo === 'ambos')
    && normalizarNome([c.nome, c.documento, c.email, c.telefone].filter(Boolean).join(' ')).includes(termo));

  // Na lista completa, a ordem é a do banco (nome). Nas outras, só quem tem saldo: vencidos primeiro, depois o maior total.
  const [total, vencido] = visao === 'pagar' ? ['aPagar', 'aPagarVencido'] as const : ['aReceber', 'aReceberVencido'] as const;
  const visiveis = visao === 'lista' ? filtrados : filtrados
    .filter((c) => saldoDe(c)[total] > 0)
    .sort((a, b) => saldoDe(b)[vencido] - saldoDe(a)[vencido] || saldoDe(b)[total] - saldoDe(a)[total]);

  const vazio = !contatos.length ? 'Nenhum cliente ou fornecedor cadastrado.'
    : busca || filtro !== 'todos' ? 'Nenhum contato encontrado.'
      : visao === 'receber' ? 'Ninguém está devendo para a empresa.'
        : 'A empresa não tem nada pendente com os contatos.';

  const abrirEdicao = (botao: HTMLElement, contato: Contato | null) => { foco.guardar(botao); setEdicao({ contato }); };
  const fecharEdicao = () => { setEdicao(null); foco.voltar(); };
  const fecharExclusao = () => { setParaExcluir(null); foco.voltar(); };

  const confirmarExclusao = () => {
    if (!paraExcluir) return;
    // Quem abriu a confirmação sai da lista: o foco vai para o botão de adicionar.
    if (foco.reserva.current) foco.guardar(foco.reserva.current);
    excluir.mutate(paraExcluir.id, {
      onSuccess: () => toast({ title: 'Contato excluído' }),
      onError: (e) => toast({ title: 'Não foi possível excluir', description: e.message, variant: 'destructive' }),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2 sm:w-72">
          <Label htmlFor="contatos-busca">Buscar</Label>
          <Input id="contatos-busca" type="search" className="h-11 sm:h-10" placeholder="Nome, documento ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <Button ref={foco.reserva} className="h-11 sm:h-10" onClick={(e) => abrirEdicao(e.currentTarget, null)}>
          <Plus aria-hidden="true" className="mr-2 h-4 w-4" />Novo contato
        </Button>
      </div>
      <div className="flex flex-col gap-2 lg:flex-row lg:justify-between">
        <OpcoesFiltro rotulo="Filtrar por tipo" opcoes={FILTROS} valor={filtro} aoMudar={setFiltro} />
        <OpcoesVisao rotulo="Pendências" opcoes={VISOES} valor={visao} aoMudar={setVisao} />
      </div>

      <Card>
        <CardContent className="p-4 sm:p-6">
          <h2 className="sr-only">{VISOES.find(([v]) => v === visao)?.[1]}</h2>
          {!visiveis.length ? <p className="font-medium" role="status">{vazio}</p> : (
            <ul className="divide-y">
              {visiveis.map((c) => {
                const s = saldoDe(c);
                return (
                  <li key={c.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="min-w-0 space-y-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="break-words font-medium">{c.nome}</span>
                        <Badge variant="secondary">{ROTULOS_TIPO_CONTATO[c.tipo]}</Badge>
                      </p>
                      <p className="break-all text-sm text-muted-foreground">{[c.documento, c.email, c.telefone].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row sm:items-center sm:gap-4">
                      <div className="space-y-1 sm:text-right">
                        {visao !== 'pagar' && <Saldo rotulo="A receber" total={s.aReceber} vencido={s.aReceberVencido} />}
                        {visao !== 'receber' && <Saldo rotulo="A pagar" total={s.aPagar} vencido={s.aPagarVencido} />}
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="icon" className="h-11 w-11" aria-label={`Editar ${c.nome}`} onClick={(e) => abrirEdicao(e.currentTarget, c)}>
                          <Pencil aria-hidden="true" className="h-4 w-4" />
                        </Button>
                        <Button variant="outline" size="icon" className="h-11 w-11" aria-label={`Excluir ${c.nome}`} disabled={excluir.isPending} onClick={(e) => { foco.guardar(e.currentTarget); setParaExcluir(c); }}>
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <ContatoDialog aberto={!!edicao} aoFechar={fecharEdicao} atual={edicao?.contato ?? null} />

      <AlertDialog open={!!paraExcluir} onOpenChange={(aberto) => { if (!aberto) fecharExclusao(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {paraExcluir?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>Os lançamentos continuam com o nome.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 sm:h-10">Cancelar</AlertDialogCancel>
            <AlertDialogAction className="h-11 sm:h-10" onClick={confirmarExclusao}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
