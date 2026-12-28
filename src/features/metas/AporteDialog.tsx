// "Guardar" (aporte) e "Resgatar" (aporte negativo) num objetivo. Quando ele tem conta de destino, a outra ponta da
// transferência é escolhida aqui.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { contasDePagamento } from '@/features/contas/tipos';
import { useContas } from '@/features/contas/useContas';
import { hojeISO } from '@/shared/lib/datas';
import { formatarBRL, interpretarValor } from '@/shared/lib/dinheiro';
import { useRegistrarAporte, type Objetivo } from './useObjetivos';

const CAMPO = 'h-11 sm:h-10';

interface Props {
  objetivo: Objetivo;
  tipo: 'guardar' | 'resgatar';
  aoFechar: () => void;
  aoDevolverFoco: (evento: Event) => void;
}

export function AporteDialog({ aoDevolverFoco, ...props }: Props) {
  const { objetivo, tipo, aoFechar } = props;
  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={aoDevolverFoco}>
        <DialogHeader>
          <DialogTitle className="break-words">{tipo === 'guardar' ? 'Guardar em' : 'Resgatar de'} {objetivo.titulo}</DialogTitle>
          <DialogDescription>
            {tipo === 'guardar'
              ? `Você já guardou ${formatarBRL(objetivo.valor_atual)} de ${formatarBRL(objetivo.valor_meta)}.`
              : `Máximo resgatável: ${formatarBRL(objetivo.valor_atual)}.`}
          </DialogDescription>
        </DialogHeader>
        <Formulario {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ objetivo, tipo, aoFechar }: Omit<Props, 'aoDevolverFoco'>) {
  const { toast } = useToast();
  const registrar = useRegistrarAporte();
  const contasQ = useContas();
  const [valor, setValor] = useState('');
  const [data, setData] = useState(hojeISO());
  const [escolhida, setEscolhida] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const temConta = !!objetivo.conta_id;
  const opcoes = contasDePagamento(contasQ.data ?? []).filter((c) => c.id !== objetivo.conta_id);
  const outraConta = escolhida || (opcoes.find((c) => c.principal) ?? opcoes[0])?.id || '';
  // Sem as contas carregadas, o valor seria gravado sem a transferência: o envio espera.
  const aguardandoContas = temConta && !contasQ.data;
  const guardar = tipo === 'guardar';

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    const v = interpretarValor(valor);
    if (v === null || v <= 0) return setErro('Informe um valor maior que zero, como 200,00.');
    if (!guardar && v > objetivo.valor_atual) return setErro(`O máximo para resgatar é ${formatarBRL(objetivo.valor_atual)}.`);
    if (!data) return setErro('Informe a data.');
    try {
      await registrar.mutateAsync({
        metaId: objetivo.id, valor: guardar ? v : -v, data, contaOrigemId: temConta ? outraConta || null : null,
      });
      toast({ title: guardar ? 'Valor guardado' : 'Valor resgatado', description: formatarBRL(v) });
      aoFechar();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível registrar.');
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="aporte-valor">Valor (R$)</Label>
          <Input id="aporte-valor" className={CAMPO} inputMode="decimal" value={valor} placeholder="0,00" onChange={(e) => setValor(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="aporte-data">Data</Label>
          <Input id="aporte-data" className={CAMPO} type="date" value={data} onChange={(e) => setData(e.target.value)} required />
        </div>
      </div>
      {temConta && opcoes.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="aporte-conta">{guardar ? 'Tirar de' : 'Devolver para'}</Label>
          <Select value={outraConta} onValueChange={setEscolhida}>
            <SelectTrigger id="aporte-conta" className={CAMPO}><SelectValue /></SelectTrigger>
            <SelectContent>{opcoes.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}
      {temConta && contasQ.data && opcoes.length === 0 && (
        <p className="text-sm text-muted-foreground">Não há outra conta para movimentar: o valor é registrado sem transferência.</p>
      )}

      {temConta && contasQ.error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{contasQ.error.message}</p>}
      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoFechar}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={registrar.isPending || aguardandoContas}>
          {registrar.isPending ? 'Registrando...' : guardar ? 'Guardar' : 'Resgatar'}
        </Button>
      </DialogFooter>
    </form>
  );
}
