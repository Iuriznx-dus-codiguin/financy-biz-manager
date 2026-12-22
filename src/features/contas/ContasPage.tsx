// Contas e cartões do perfil atual: saldos, faturas, transferência e pagamento de fatura.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, FileUp, Plus, Receipt } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { paraLancamentoCartao, paraRegra } from '@/features/financeiro/modelo';
import { useLancamentos } from '@/features/lancamentos/useLancamentos';
import { resumoDoCartao } from '@/shared/lib/cartao';
import { hojeISO } from '@/shared/lib/datas';
import { saldoDaConta, saldoDisponivel } from '@/shared/lib/financeiro';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';
import { CartaoCard } from './CartaoCard';
import { ContaDialog } from './ContaDialog';
import { ImportarExtratoDialog } from './importacao/ImportarExtratoDialog';
import { RevisaoImportacao } from './importacao/RevisaoImportacao';
import { usePendentesDoPerfil } from './importacao/useImportacao';
import { PagarFaturaDialog } from './PagarFaturaDialog';
import { TransferenciaDialog } from './TransferenciaDialog';
import { ValorComSinal } from './ValorComSinal';
import { ehCartao, ROTULO_TIPO_CONTA } from './tipos';
import { useArquivarConta, useContas, useExcluirConta, useTransferencias } from './useContas';

// Cartões precisam de todo o histórico (parcelas futuras ocupam o limite), então a leitura não tem período.
const TODO_PERIODO = { inicio: '1900-01-01', fim: '2999-12-31' };
const ACAO = 'h-11 sm:h-9';

type Dialogo =
  | { tipo: 'conta'; conta: ContaFinanceira | null }
  | { tipo: 'transferencia' }
  | { tipo: 'fatura'; cartaoId: string | null }
  | { tipo: 'importar' }
  | { tipo: 'revisao'; contaId: string | null }
  | null;

export default function ContasPage() {
  const { toast } = useToast();
  const contasQ = useContas();
  const transfQ = useTransferencias();
  const lancQ = useLancamentos(TODO_PERIODO);
  const paraRevisar = usePendentesDoPerfil().data?.length ?? 0;
  const arquivar = useArquivarConta();
  const excluir = useExcluirConta();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const botaoImportar = useRef<HTMLButtonElement>(null);
  // O aviso "N transações para revisar" some quando tudo é importado ou ignorado, e com ele o botão que tinha o foco:
  // depois que o diálogo fecha, o foco vai para "Importar extrato" em vez de cair no corpo da página.
  const tinhaAviso = useRef(false);
  const focoPerdido = useRef(false);
  const [paraExcluir, setParaExcluir] = useState<ContaFinanceira | null>(null);

  const contas = useMemo(() => contasQ.data ?? [], [contasQ.data]);
  const transferencias = useMemo(() => transfQ.data ?? [], [transfQ.data]);
  const lancamentos = useMemo(() => lancQ.data ?? [], [lancQ.data]);
  const hoje = hojeISO();
  useEffect(() => {
    if (tinhaAviso.current && paraRevisar === 0) focoPerdido.current = true;
    tinhaAviso.current = paraRevisar > 0;
    if (focoPerdido.current && dialogo === null) {
      focoPerdido.current = false;
      botaoImportar.current?.focus();
    }
  }, [paraRevisar, dialogo]);

  const calculos = useMemo(() => {
    const regras = lancamentos.map(paraRegra);
    const principalId = contas.find((c) => c.principal)?.id ?? null;
    const saldos = new Map(contas.filter((c) => !ehCartao(c)).map((c) => [c.id, saldoDaConta(c, regras, transferencias, hoje, principalId)]));
    const resumos = new Map(contas.filter(ehCartao).map((c) => {
      if (c.dia_fechamento == null || c.dia_vencimento == null) return [c.id, null] as const;
      const doCartao = lancamentos.filter((l) => l.contaId === c.id).map(paraLancamentoCartao);
      const pagamentos = transferencias.filter((t) => t.conta_destino_id === c.id).map((t) => ({ valor: t.valor, data: t.data }));
      return [c.id, resumoDoCartao({ ...c, dia_fechamento: c.dia_fechamento, dia_vencimento: c.dia_vencimento }, doCartao, pagamentos, hoje)] as const;
    }));
    const comMovimento = new Set<string>();
    for (const l of lancamentos) if (l.contaId) comMovimento.add(l.contaId);
    for (const t of transferencias) { comMovimento.add(t.conta_origem_id); comMovimento.add(t.conta_destino_id); }
    return { disponivel: saldoDisponivel(contas, regras, transferencias, hoje), saldos, resumos, comMovimento };
  }, [contas, lancamentos, transferencias, hoje]);

  const carregando = contasQ.isLoading || transfQ.isLoading || lancQ.isLoading;
  const erro = contasQ.error ?? transfQ.error ?? lancQ.error;
  const tentarNovamente = () => { void contasQ.refetch(); void transfQ.refetch(); void lancQ.refetch(); };

  const ativas = contas.filter((c) => !c.arquivada);
  const contasBancarias = ativas.filter((c) => !ehCartao(c));
  const cartoes = ativas.filter(ehCartao);
  const arquivadas = contas.filter((c) => c.arquivada);
  const cartoesParaPagar = cartoes.map((conta) => ({ conta, faturaFechada: Math.max(0, calculos.resumos.get(conta.id)?.fechada.valor ?? 0) }));

  const alterarArquivamento = (conta: ContaFinanceira, arquivada: boolean) => {
    arquivar.mutate({ id: conta.id, arquivada }, {
      onSuccess: () => toast({ title: arquivada ? 'Conta arquivada' : 'Conta reativada', description: conta.nome }),
      onError: (e) => toast({ title: 'Não foi possível concluir', description: e.message, variant: 'destructive' }),
    });
  };

  const confirmarExclusao = () => {
    const conta = paraExcluir;
    if (!conta) return;
    excluir.mutate(conta.id, {
      onSuccess: () => toast({ title: 'Conta excluída', description: conta.nome }),
      onError: (e) => toast({ title: 'Não foi possível excluir', description: e.message, variant: 'destructive' }),
      onSettled: () => setParaExcluir(null),
    });
  };

  if (carregando) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <span className="sr-only">Carregando contas e cartões...</span>
        <Skeleton className="h-9 w-64" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
        </div>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold font-display tracking-tight sm:text-3xl">Contas e cartões</h1>
        <Card>
          <CardContent className="space-y-3 p-6" role="alert">
            <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar suas contas.</p>
            <p className="text-sm text-muted-foreground">{erro.message}</p>
            <Button className="h-11 sm:h-10" onClick={tentarNovamente}>Tentar novamente</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold font-display tracking-tight text-foreground sm:text-3xl">Contas e cartões</h1>
          <p className="mt-2 text-sm text-muted-foreground">Saldo disponível</p>
          <p className="text-3xl font-bold font-display tracking-tight">
            <ValorComSinal valor={calculos.disponivel} />
          </p>
          <p className="text-xs text-muted-foreground">Soma das contas ativas, sem contar cartões.</p>
        </div>
        <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 sm:flex sm:flex-wrap">
          <Button className="h-11 sm:h-10" onClick={() => setDialogo({ tipo: 'conta', conta: null })}>
            <Plus aria-hidden="true" className="mr-2 h-4 w-4" />Nova conta
          </Button>
          <Button variant="outline" className="h-11 sm:h-10" onClick={() => setDialogo({ tipo: 'transferencia' })}>
            <ArrowLeftRight aria-hidden="true" className="mr-2 h-4 w-4" />Transferir
          </Button>
          <Button variant="outline" className="h-11 sm:h-10" onClick={() => setDialogo({ tipo: 'fatura', cartaoId: null })} disabled={cartoes.length === 0}>
            <Receipt aria-hidden="true" className="mr-2 h-4 w-4" />Pagar fatura
          </Button>
          <Button ref={botaoImportar} variant="outline" className="h-11 sm:h-10" onClick={() => setDialogo({ tipo: 'importar' })}>
            <FileUp aria-hidden="true" className="mr-2 h-4 w-4" />Importar extrato
          </Button>
        </div>
      </div>

      {paraRevisar > 0 && (
        <div role="status" className="flex flex-col gap-3 rounded-lg border border-amber-700 p-4 dark:border-amber-400 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-medium">
            {paraRevisar} {paraRevisar === 1 ? 'transação' : 'transações'} para revisar
            <span className="block text-sm font-normal text-muted-foreground">Vieram de extratos importados e ainda não viraram lançamentos.</span>
          </p>
          <Button className="h-11 sm:h-10" onClick={() => setDialogo({ tipo: 'revisao', contaId: null })}>Revisar</Button>
        </div>
      )}

      {contas.length === 0 && (
        <Card>
          <CardContent className="space-y-3 p-6">
            <p className="font-medium">Você ainda não tem contas.</p>
            <p className="text-sm text-muted-foreground">Cadastre sua primeira conta ou cartão para acompanhar saldos e faturas.</p>
            <Button className="h-11 sm:h-10" onClick={() => setDialogo({ tipo: 'conta', conta: null })}>Nova conta</Button>
          </CardContent>
        </Card>
      )}

      {contasBancarias.length > 0 && (
        <section aria-labelledby="titulo-contas" className="space-y-3">
          <h2 id="titulo-contas" className="text-lg font-semibold font-display">Contas</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {contasBancarias.map((conta) => (
              <Card key={conta.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="min-w-0 truncate text-base font-semibold">{conta.nome}</CardTitle>
                    {conta.principal && <Badge className="shrink-0">Principal</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground">{ROTULO_TIPO_CONTA[conta.tipo]}</p>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Saldo</p>
                    <p className="text-2xl font-bold font-display tracking-tight">
                      <ValorComSinal valor={calculos.saldos.get(conta.id) ?? 0} />
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" className={ACAO} onClick={() => setDialogo({ tipo: 'conta', conta })}>Editar</Button>
                    {!conta.principal && (calculos.comMovimento.has(conta.id)
                      ? <Button variant="outline" className={ACAO} onClick={() => alterarArquivamento(conta, true)}>Arquivar</Button>
                      : <Button variant="outline" className={`${ACAO} text-red-600 dark:text-red-400`} onClick={() => setParaExcluir(conta)}>Excluir</Button>)}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      {cartoes.length > 0 && (
        <section aria-labelledby="titulo-cartoes" className="space-y-3">
          <h2 id="titulo-cartoes" className="text-lg font-semibold font-display">Cartões</h2>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {cartoes.map((conta) => (
              <CartaoCard
                key={conta.id}
                conta={conta}
                resumo={calculos.resumos.get(conta.id) ?? null}
                temMovimento={calculos.comMovimento.has(conta.id)}
                aoEditar={() => setDialogo({ tipo: 'conta', conta })}
                aoPagar={() => setDialogo({ tipo: 'fatura', cartaoId: conta.id })}
                aoArquivar={() => alterarArquivamento(conta, true)}
                aoExcluir={() => setParaExcluir(conta)}
              />
            ))}
          </div>
        </section>
      )}

      {arquivadas.length > 0 && (
        <section aria-labelledby="titulo-arquivadas" className="space-y-3">
          <h2 id="titulo-arquivadas" className="text-lg font-semibold font-display">Arquivadas</h2>
          <ul className="divide-y rounded-lg border">
            {arquivadas.map((conta) => (
              <li key={conta.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{conta.nome}</p>
                  <p className="text-sm text-muted-foreground">{ROTULO_TIPO_CONTA[conta.tipo]} · arquivada</p>
                </div>
                <Button variant="outline" className={`${ACAO} shrink-0`} onClick={() => alterarArquivamento(conta, false)}>Reativar</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dialogo?.tipo === 'conta' && (
        <ContaDialog aberto onAberto={(a) => !a && setDialogo(null)} conta={dialogo.conta} contas={contas} />
      )}
      {dialogo?.tipo === 'transferencia' && (
        <TransferenciaDialog aberto onAberto={(a) => !a && setDialogo(null)} contas={contas} />
      )}
      {dialogo?.tipo === 'fatura' && (
        <PagarFaturaDialog aberto onAberto={(a) => !a && setDialogo(null)} cartoes={cartoesParaPagar} contas={contas} cartaoId={dialogo.cartaoId} />
      )}

      {dialogo?.tipo === 'importar' && (
        <ImportarExtratoDialog
          aberto
          onAberto={(a) => !a && setDialogo(null)}
          contas={contas}
          lancamentos={lancamentos}
          aoEnviar={(contaId) => setDialogo({ tipo: 'revisao', contaId })}
        />
      )}
      {dialogo?.tipo === 'revisao' && (
        <RevisaoImportacao aberto onAberto={(a) => !a && setDialogo(null)} contas={contas} contaInicialId={dialogo.contaId} lancamentos={lancamentos} />
      )}

      <AlertDialog open={!!paraExcluir} onOpenChange={(aberto) => { if (!aberto) setParaExcluir(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {paraExcluir?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>Esta conta não tem movimentações. A exclusão não pode ser desfeita.</AlertDialogDescription>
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
