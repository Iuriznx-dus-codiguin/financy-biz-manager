// "Marcar como pago/recebido": pede a data (hoje por padrão) e a conta onde o dinheiro entrou ou saiu.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { contasDePagamento } from '@/features/contas/tipos';
import type { Lancamento } from '@/features/financeiro/modelo';
import { hojeISO } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';
import { useMarcarComoPago } from './useLancamentos';

const CAMPO = 'h-11 sm:h-10';

interface Props {
  lancamento: Lancamento | null;
  contas: ContaFinanceira[];
  onFechar: () => void;
}

export function MarcarComoPagoDialog({ lancamento, contas, onFechar }: Props) {
  return (
    <Dialog open={!!lancamento} onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {lancamento && <Formulario lancamento={lancamento} contas={contas} aoConcluir={onFechar} />}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ lancamento, contas, aoConcluir }: { lancamento: Lancamento; contas: ContaFinanceira[]; aoConcluir: () => void }) {
  const { toast } = useToast();
  const marcar = useMarcarComoPago();
  const receita = lancamento.tipo === 'receita';
  // A conta atual entra mesmo sendo cartão, para o padrão continuar válido.
  const opcoes = contasDePagamento(contas);
  const atual = contas.find((c) => c.id === lancamento.contaId);
  if (atual && !opcoes.some((c) => c.id === atual.id)) opcoes.push(atual);
  const [contaId, setContaId] = useState(atual?.id ?? contas.find((c) => c.principal)?.id ?? '');
  const [data, setData] = useState(hojeISO());
  const [erro, setErro] = useState<string | null>(null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!data) return setErro('Informe a data.');
    try {
      await marcar.mutateAsync({ tipo: lancamento.tipo, id: lancamento.id, data, contaId: contaId || undefined });
      toast({ title: receita ? 'Marcado como recebido' : 'Marcado como pago', description: `${lancamento.descricao} · ${formatarBRL(lancamento.valor)}` });
      aoConcluir();
    } catch (err) {
      // A mensagem já vem traduzida pela camada de dados.
      setErro(err instanceof Error ? err.message : 'Não foi possível concluir.');
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{receita ? 'Marcar como recebido' : 'Marcar como pago'}</DialogTitle>
        <DialogDescription>{lancamento.descricao} · {formatarBRL(lancamento.valor)}</DialogDescription>
      </DialogHeader>
      <form onSubmit={enviar} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="pago-data">{receita ? 'Data do recebimento' : 'Data do pagamento'}</Label>
          <Input id="pago-data" type="date" className={CAMPO} value={data} onChange={(e) => setData(e.target.value)} required />
        </div>
        {opcoes.length > 0 && (
          <div className="space-y-2">
            <Label htmlFor="pago-conta">Conta</Label>
            <Select value={contaId} onValueChange={setContaId}>
              <SelectTrigger id="pago-conta" className={CAMPO}><SelectValue placeholder="Escolha a conta" /></SelectTrigger>
              <SelectContent>{opcoes.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoConcluir}>Cancelar</Button>
          <Button type="submit" className="h-11 sm:h-10" disabled={marcar.isPending}>{marcar.isPending ? 'Salvando...' : 'Confirmar'}</Button>
        </DialogFooter>
      </form>
    </>
  );
}
