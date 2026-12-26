// Folha da empresa: funcionários e pró-labore (substitui a antiga tela Equipe).
import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { ROTULOS_RECORRENCIA } from '@/shared/lib/recorrencia';
import { MembroDialog } from './MembroDialog';
import { AVISO_DA_CONTA_A_PAGAR, ROTULOS_TIPO_MEMBRO, type MembroFolha } from './modelo';
import { useExcluirMembro, useMembrosFolha, useSalvarMembroFolha } from './useFolha';
import { useFocoDeVolta } from './useFocoDeVolta';

export function FolhaAba() {
  const { toast } = useToast();
  const consulta = useMembrosFolha();
  const salvar = useSalvarMembroFolha();
  const excluir = useExcluirMembro();
  const [edicao, setEdicao] = useState<{ membro: MembroFolha | null } | null>(null);
  const [paraExcluir, setParaExcluir] = useState<MembroFolha | null>(null);
  const foco = useFocoDeVolta();

  if (consulta.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-live="polite">
        <span className="sr-only">Carregando a folha...</span>
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (consulta.error) {
    return (
      <Card>
        <CardContent className="space-y-3 p-6" role="alert">
          <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar a folha.</p>
          <p className="text-sm text-muted-foreground">{consulta.error.message}</p>
          <Button className="h-11 sm:h-10" onClick={() => void consulta.refetch()}>Tentar novamente</Button>
        </CardContent>
      </Card>
    );
  }

  const membros = consulta.data ?? [];
  const ocupado = salvar.isPending || excluir.isPending;

  const abrirEdicao = (botao: HTMLElement, membro: MembroFolha | null) => { foco.guardar(botao); setEdicao({ membro }); };
  const fecharEdicao = () => { setEdicao(null); foco.voltar(); };
  const fecharExclusao = () => { setParaExcluir(null); foco.voltar(); };

  const alternarSituacao = (m: MembroFolha) => salvar.mutate({ ...m, ativo: !m.ativo }, {
    onSuccess: () => toast(m.ativo
      ? { title: `${m.nome} desligado da folha`, description: 'As contas a pagar pendentes continuam em Lançamentos.' }
      : { title: `${m.nome} religado à folha` }),
    onError: (e) => toast({ title: 'Não foi possível salvar', description: e.message, variant: 'destructive' }),
  });

  const confirmarExclusao = () => {
    if (!paraExcluir) return;
    // Quem abriu a confirmação sai da lista: o foco vai para o botão de adicionar.
    if (foco.reserva.current) foco.guardar(foco.reserva.current);
    excluir.mutate(paraExcluir.id, {
      onSuccess: () => toast({ title: 'Pessoa excluída da folha' }),
      onError: (e) => toast({ title: 'Não foi possível excluir', description: e.message, variant: 'destructive' }),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>{AVISO_DA_CONTA_A_PAGAR}</p>
          <p>Encargos como INSS e FGTS podem ser lançados como recorrências próprias em Lançamentos.</p>
        </div>
        <Button ref={foco.reserva} className="h-11 sm:h-10 sm:shrink-0" onClick={(e) => abrirEdicao(e.currentTarget, null)}>
          <Plus aria-hidden="true" className="mr-2 h-4 w-4" />Nova pessoa
        </Button>
      </div>

      <Card>
        <CardContent className="p-4 sm:p-6">
          <h2 className="sr-only">Pessoas da folha</h2>
          {!membros.length ? <p className="font-medium">Ninguém na folha ainda.</p> : (
            <ul className="divide-y">
              {membros.map((m) => (
                <li key={m.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="break-words font-medium">{m.nome}</span>
                      <Badge variant={m.ativo ? 'secondary' : 'outline'}>{m.ativo ? 'Ativo' : 'Desligado'}</Badge>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {ROTULOS_TIPO_MEMBRO[m.tipo]} · {ROTULOS_RECORRENCIA[m.periodicidade]} · dia de pagamento {m.diaPagamento}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 lg:shrink-0 lg:justify-end lg:gap-4">
                    <p className="font-semibold tabular-nums">{formatarBRL(m.valor)}</p>
                    <div className="flex gap-2">
                      <Button variant="outline" className="h-11" aria-label={`${m.ativo ? 'Desligar' : 'Religar'} ${m.nome}`} disabled={ocupado} onClick={() => alternarSituacao(m)}>
                        {m.ativo ? 'Desligar' : 'Religar'}
                      </Button>
                      <Button variant="outline" size="icon" className="h-11 w-11" aria-label={`Editar ${m.nome}`} disabled={ocupado} onClick={(e) => abrirEdicao(e.currentTarget, m)}>
                        <Pencil aria-hidden="true" className="h-4 w-4" />
                      </Button>
                      <Button variant="outline" size="icon" className="h-11 w-11" aria-label={`Excluir ${m.nome}`} disabled={ocupado} onClick={(e) => { foco.guardar(e.currentTarget); setParaExcluir(m); }}>
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <MembroDialog aberto={!!edicao} aoFechar={fecharEdicao} atual={edicao?.membro ?? null} />

      <AlertDialog open={!!paraExcluir} onOpenChange={(aberto) => { if (!aberto) fecharExclusao(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {paraExcluir?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>A conta a pagar recorrente é encerrada. Os lançamentos já criados continuam.</AlertDialogDescription>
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
