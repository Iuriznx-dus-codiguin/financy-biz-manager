// Transferência entre contas do mesmo perfil (cartão e contas arquivadas ficam de fora).
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { formatarBRL, interpretarValor } from '@/shared/lib/dinheiro';
import { hojeISO } from '@/shared/lib/datas';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';
import { useCriarTransferencia } from './useContas';
import { contasDePagamento } from './tipos';

const CAMPO = 'h-11 sm:h-10';

interface Props {
  aberto: boolean;
  onAberto: (aberto: boolean) => void;
  contas: ContaFinanceira[];
}

export function TransferenciaDialog({ aberto, onAberto, contas }: Props) {
  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Transferir entre contas</DialogTitle>
          <DialogDescription>Mover dinheiro entre suas contas não altera receitas nem despesas.</DialogDescription>
        </DialogHeader>
        <Formulario contas={contasDePagamento(contas)} aoConcluir={() => onAberto(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ contas, aoConcluir }: { contas: ContaFinanceira[]; aoConcluir: () => void }) {
  const { toast } = useToast();
  const criar = useCriarTransferencia();
  const [origem, setOrigem] = useState(contas.find((c) => c.principal)?.id ?? contas[0]?.id ?? '');
  const [destino, setDestino] = useState('');
  const [valor, setValor] = useState('');
  const [data, setData] = useState(hojeISO());
  const [descricao, setDescricao] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!origem || !destino) return setErro('Escolha a conta de origem e a de destino.');
    if (origem === destino) return setErro('A origem e o destino devem ser contas diferentes.');
    const v = interpretarValor(valor);
    if (v === null || v <= 0) return setErro('Informe um valor maior que zero, como 250,00.');
    if (!data) return setErro('Informe a data da transferência.');
    try {
      await criar.mutateAsync({ conta_origem_id: origem, conta_destino_id: destino, valor: v, data, descricao: descricao.trim() || null });
      toast({ title: 'Transferência registrada', description: formatarBRL(v) });
      aoConcluir();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível registrar a transferência.');
    }
  };

  if (contas.length < 2) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Para transferir, cadastre pelo menos duas contas (sem contar cartões).</p>
        <DialogFooter><Button type="button" className="h-11 sm:h-10" onClick={aoConcluir}>Entendi</Button></DialogFooter>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="transf-origem">De</Label>
          <Select value={origem} onValueChange={setOrigem}>
            <SelectTrigger id="transf-origem" className={CAMPO}><SelectValue placeholder="Conta de origem" /></SelectTrigger>
            <SelectContent>{contas.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="transf-destino">Para</Label>
          <Select value={destino} onValueChange={setDestino}>
            <SelectTrigger id="transf-destino" className={CAMPO}><SelectValue placeholder="Conta de destino" /></SelectTrigger>
            <SelectContent>{contas.filter((c) => c.id !== origem).map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="transf-valor">Valor (R$)</Label>
          <Input id="transf-valor" className={CAMPO} inputMode="decimal" value={valor} placeholder="0,00" onChange={(e) => setValor(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="transf-data">Data</Label>
          <Input id="transf-data" className={CAMPO} type="date" value={data} onChange={(e) => setData(e.target.value)} required />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="transf-descricao">Descrição (opcional)</Label>
        <Input id="transf-descricao" className={CAMPO} value={descricao} maxLength={120} placeholder="Ex.: Reserva do mês" onChange={(e) => setDescricao(e.target.value)} />
      </div>

      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoConcluir}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={criar.isPending}>{criar.isPending ? 'Transferindo...' : 'Transferir'}</Button>
      </DialogFooter>
    </form>
  );
}
