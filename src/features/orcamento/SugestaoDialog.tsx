// Proposta de limites a partir dos gastos: o usuário marca, ajusta os valores e só então grava, em lote.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { formatarBRL, formatarNumeroBR, interpretarValor } from '@/shared/lib/dinheiro';
import type { SugestaoOrcamento } from '@/shared/lib/orcamento';
import { useSalvarOrcamentos } from './useOrcamentos';

export interface LinhaDeSugestao extends SugestaoOrcamento {
  chave: string;
  nome: string;
  /** Limite que a categoria já tem; a linha começa desmarcada para não sobrescrever sem querer. */
  atual: number | null;
}

interface Props {
  titulo: string;
  descricao: string;
  linhas: LinhaDeSugestao[];
  aoFechar: () => void;
  aoDevolverFoco: (evento: Event) => void;
}

export function SugestaoDialog({ titulo, descricao, linhas, aoFechar, aoDevolverFoco }: Props) {
  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={aoDevolverFoco}>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descricao}</DialogDescription>
        </DialogHeader>
        {linhas.length === 0 ? (
          <div className="space-y-4">
            <p className="text-sm font-medium" role="status">Sem gastos suficientes para sugerir</p>
            <DialogFooter><Button type="button" className="h-11 sm:h-10" onClick={aoFechar}>Entendi</Button></DialogFooter>
          </div>
        ) : (
          <Formulario linhas={linhas} aoConcluir={aoFechar} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ linhas, aoConcluir }: { linhas: LinhaDeSugestao[]; aoConcluir: () => void }) {
  const { toast } = useToast();
  const salvar = useSalvarOrcamentos();
  // As linhas ficam como estavam ao abrir: uma releitura em segundo plano não apaga o que o usuário ajustou.
  const [itens, setItens] = useState(() => linhas.map((l) => ({ ...l, marcada: l.atual === null, valor: formatarNumeroBR(l.valor_mensal) })));
  const [erro, setErro] = useState<string | null>(null);
  const marcadas = itens.filter((i) => i.marcada);

  const alterar = (chave: string, mudanca: { marcada?: boolean; valor?: string }) =>
    setItens((atuais) => atuais.map((i) => (i.chave === chave ? { ...i, ...mudanca } : i)));

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    const lote = marcadas.map((i) => ({
      nome: i.nome,
      categoria: i.categoria,
      categoria_personalizada: i.categoria_personalizada,
      valor_mensal: interpretarValor(i.valor) ?? 0,
    }));
    const invalida = lote.find((o) => o.valor_mensal <= 0);
    if (invalida) return setErro(`Informe um valor maior que zero em ${invalida.nome}.`);
    try {
      await salvar.mutateAsync(lote.map(({ nome: _nome, ...orcamento }) => orcamento));
      toast({ title: 'Orçamento atualizado', description: lote.length === 1 ? '1 limite aplicado' : `${lote.length} limites aplicados` });
      aoConcluir();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar o orçamento.');
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <ul className="divide-y rounded-lg border">
        {itens.map((i, indice) => (
          <li key={i.chave} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
            <div className="flex min-h-11 min-w-0 flex-1 basis-40 items-center gap-3">
              <Checkbox id={`sug-${indice}`} className="h-5 w-5" checked={i.marcada} onCheckedChange={(c) => alterar(i.chave, { marcada: c === true })} />
              <Label htmlFor={`sug-${indice}`} className="min-w-0 flex-1 cursor-pointer py-2 leading-snug">
                <span className="block break-words">{i.nome}</span>
                {i.atual !== null && <span className="block text-xs font-normal text-muted-foreground">Limite atual: {formatarBRL(i.atual)}</span>}
              </Label>
            </div>
            <Input
              className="h-11 w-32 text-right sm:h-10"
              inputMode="decimal"
              aria-label={`Limite mensal de ${i.nome} (R$)`}
              value={i.valor}
              onChange={(e) => alterar(i.chave, { valor: e.target.value })}
            />
          </li>
        ))}
      </ul>

      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoConcluir}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={salvar.isPending || marcadas.length === 0}>
          {salvar.isPending ? 'Aplicando...' : 'Aplicar'}
        </Button>
      </DialogFooter>
    </form>
  );
}
