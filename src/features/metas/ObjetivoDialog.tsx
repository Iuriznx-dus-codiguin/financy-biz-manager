// Criar ou editar um objetivo (no modo empresarial, "meta"): título, valor-alvo, prazo e conta de destino opcional.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { contasDePagamento } from '@/features/contas/tipos';
import { formatarNumeroBR, interpretarValor } from '@/shared/lib/dinheiro';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';
import { useSalvarObjetivo, type Objetivo } from './useObjetivos';

const CAMPO = 'h-11 sm:h-10';
const SEM_CONTA = 'nenhuma';

interface Props {
  /** Presente = edição. */
  objetivo?: Objetivo;
  contas: ContaFinanceira[];
  empresarial: boolean;
  aoFechar: () => void;
  aoDevolverFoco: (evento: Event) => void;
}

export function ObjetivoDialog({ aoDevolverFoco, ...props }: Props) {
  const { objetivo, empresarial, aoFechar } = props;
  const titulo = objetivo
    ? `Editar ${empresarial ? 'meta' : 'objetivo'}`
    : empresarial ? 'Nova meta' : 'Novo objetivo';
  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={aoDevolverFoco}>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>Quanto você quer juntar e até quando.</DialogDescription>
        </DialogHeader>
        <Formulario {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ objetivo, contas, empresarial, aoFechar }: Omit<Props, 'aoDevolverFoco'>) {
  const { toast } = useToast();
  const salvar = useSalvarObjetivo();
  const [titulo, setTitulo] = useState(objetivo?.titulo ?? '');
  const [valor, setValor] = useState(objetivo ? formatarNumeroBR(objetivo.valor_meta) : '');
  const [prazo, setPrazo] = useState(objetivo?.prazo ?? '');
  const [conta, setConta] = useState(objetivo?.conta_id ?? SEM_CONTA);
  const [erro, setErro] = useState<string | null>(null);

  // A conta já escolhida continua na lista mesmo que tenha sido arquivada depois.
  const opcoes = [
    ...contasDePagamento(contas),
    ...contas.filter((c) => c.arquivada && c.id === objetivo?.conta_id),
  ];

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    const nome = titulo.trim();
    if (!nome || nome.length > 200) return setErro('Informe um título de até 200 caracteres.');
    const v = interpretarValor(valor);
    if (v === null || v <= 0) return setErro('Informe um valor-alvo maior que zero, como 5.000,00.');
    if (!prazo) return setErro('Informe o prazo.');
    try {
      await salvar.mutateAsync({
        id: objetivo?.id, titulo: nome, valor_meta: v, prazo, conta_id: conta === SEM_CONTA ? null : conta,
      });
      toast({ title: empresarial ? 'Meta salva' : 'Objetivo salvo', description: nome });
      aoFechar();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="obj-titulo">Título</Label>
        <Input id="obj-titulo" className={CAMPO} value={titulo} maxLength={200} placeholder="Ex.: Reserva de emergência" onChange={(e) => setTitulo(e.target.value)} required />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="obj-valor">Valor-alvo (R$)</Label>
          <Input id="obj-valor" className={CAMPO} inputMode="decimal" value={valor} placeholder="0,00" onChange={(e) => setValor(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="obj-prazo">Prazo</Label>
          <Input id="obj-prazo" className={CAMPO} type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} required />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="obj-conta">Conta de destino (opcional)</Label>
        <Select value={conta} onValueChange={setConta}>
          <SelectTrigger id="obj-conta" className={CAMPO} aria-describedby="obj-conta-ajuda"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={SEM_CONTA}>Nenhuma</SelectItem>
            {opcoes.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
          </SelectContent>
        </Select>
        <p id="obj-conta-ajuda" className="text-sm text-muted-foreground">
          Com uma conta, o que você guardar vira transferência para ela.
        </p>
      </div>

      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoFechar}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={salvar.isPending}>{salvar.isPending ? 'Salvando...' : 'Salvar'}</Button>
      </DialogFooter>
    </form>
  );
}
