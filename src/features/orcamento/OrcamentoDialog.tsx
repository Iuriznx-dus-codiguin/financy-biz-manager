// Definir o limite mensal de uma categoria de despesa, ou trocar o valor de um limite que já existe.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { formatarBRL, formatarNumeroBR, interpretarValor } from '@/shared/lib/dinheiro';
import type { Orcamento } from '@/shared/lib/tabelasNovas';
import { useSalvarOrcamentos } from './useOrcamentos';

const CAMPO = 'h-11 sm:h-10';

export interface OpcaoDeCategoria {
  chave: string;
  nome: string;
  categoria: string;
  categoria_personalizada: string;
}

interface Props {
  /** Categorias de despesa ainda sem limite. */
  opcoes: OpcaoDeCategoria[];
  /** Presente = edição: só o valor muda. */
  edicao?: { orcamento: Orcamento; nome: string };
  /** Categoria já escolhida ao abrir pelo botão "Definir limite". */
  chaveInicial?: string;
  aoFechar: () => void;
  aoDevolverFoco: (evento: Event) => void;
}

export function OrcamentoDialog({ aoFechar, aoDevolverFoco, ...props }: Props) {
  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={aoDevolverFoco}>
        <DialogHeader>
          <DialogTitle>{props.edicao ? `Editar limite de ${props.edicao.nome}` : 'Definir orçamento'}</DialogTitle>
          <DialogDescription>O limite vale para todo mês, até você mudar ou remover.</DialogDescription>
        </DialogHeader>
        <Formulario {...props} aoConcluir={aoFechar} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ opcoes, edicao, chaveInicial, aoConcluir }: Omit<Props, 'aoFechar' | 'aoDevolverFoco'> & { aoConcluir: () => void }) {
  const { toast } = useToast();
  const salvar = useSalvarOrcamentos();
  const [chave, setChave] = useState(chaveInicial ?? '');
  const [valor, setValor] = useState(edicao ? formatarNumeroBR(edicao.orcamento.valor_mensal) : '');
  const [erro, setErro] = useState<string | null>(null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    const alvo = edicao?.orcamento ?? opcoes.find((o) => o.chave === chave);
    if (!alvo) return setErro('Escolha a categoria.');
    const v = interpretarValor(valor);
    if (v === null || v <= 0) return setErro('Informe um valor maior que zero, como 500,00.');
    try {
      await salvar.mutateAsync([{ categoria: alvo.categoria, categoria_personalizada: alvo.categoria_personalizada, valor_mensal: v }]);
      toast({ title: 'Orçamento salvo', description: `Limite mensal de ${formatarBRL(v)}` });
      aoConcluir();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar o orçamento.');
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      {!edicao && (
        <div className="space-y-2">
          <Label htmlFor="orc-categoria">Categoria</Label>
          <Select value={chave} onValueChange={setChave}>
            <SelectTrigger id="orc-categoria" className={CAMPO}><SelectValue placeholder="Escolha a categoria" /></SelectTrigger>
            <SelectContent>{opcoes.map((o) => <SelectItem key={o.chave} value={o.chave}>{o.nome}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="orc-valor">Limite mensal (R$)</Label>
        <Input id="orc-valor" className={CAMPO} inputMode="decimal" value={valor} placeholder="0,00" onChange={(e) => setValor(e.target.value)} required />
      </div>

      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoConcluir}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={salvar.isPending}>{salvar.isPending ? 'Salvando...' : 'Salvar'}</Button>
      </DialogFooter>
    </form>
  );
}
