// Pagamento de fatura: valor sugerido = fatura fechada; conta padrão = conta de pagamento do cartão.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { formatarBRL, formatarNumeroBR, interpretarValor } from '@/shared/lib/dinheiro';
import { hojeISO } from '@/shared/lib/datas';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';
import { usePagarFatura } from './useContas';
import { contasDePagamento } from './tipos';

const CAMPO = 'h-11 sm:h-10';

export interface CartaoParaPagar {
  conta: ContaFinanceira;
  /** Fatura fechada (já abatidos os pagamentos), nunca negativa. */
  faturaFechada: number;
}

interface Props {
  aberto: boolean;
  onAberto: (aberto: boolean) => void;
  cartoes: CartaoParaPagar[];
  contas: ContaFinanceira[];
  /** Cartão pré-selecionado. */
  cartaoId?: string | null;
}

export function PagarFaturaDialog({ aberto, onAberto, cartoes, contas, cartaoId }: Props) {
  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pagar fatura</DialogTitle>
          <DialogDescription>O valor sai da conta escolhida e abate a fatura do cartão.</DialogDescription>
        </DialogHeader>
        <Formulario cartoes={cartoes} contas={contas} cartaoInicial={cartaoId ?? null} aoConcluir={() => onAberto(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Conta padrão: a de pagamento do cartão (se for válida), senão a principal, senão a primeira. */
function contaPadrao(cartao: ContaFinanceira | undefined, opcoes: ContaFinanceira[]): string {
  const configurada = opcoes.find((c) => c.id === cartao?.conta_pagamento_id);
  return (configurada ?? opcoes.find((c) => c.principal) ?? opcoes[0])?.id ?? '';
}

function Formulario({ cartoes, contas, cartaoInicial, aoConcluir }: {
  cartoes: CartaoParaPagar[]; contas: ContaFinanceira[]; cartaoInicial: string | null; aoConcluir: () => void;
}) {
  const { toast } = useToast();
  const pagar = usePagarFatura();
  const opcoes = contasDePagamento(contas);
  const inicial = cartoes.find((c) => c.conta.id === cartaoInicial) ?? cartoes[0];
  const [cartaoId, setCartaoId] = useState(inicial?.conta.id ?? '');
  const [origemId, setOrigemId] = useState(contaPadrao(inicial?.conta, opcoes));
  const [valor, setValor] = useState(inicial && inicial.faturaFechada > 0 ? formatarNumeroBR(inicial.faturaFechada) : '');
  const [data, setData] = useState(hojeISO());
  const [erro, setErro] = useState<string | null>(null);

  const trocarCartao = (id: string) => {
    const novo = cartoes.find((c) => c.conta.id === id);
    setCartaoId(id);
    setOrigemId(contaPadrao(novo?.conta, opcoes));
    setValor(novo && novo.faturaFechada > 0 ? formatarNumeroBR(novo.faturaFechada) : '');
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!cartaoId) return setErro('Escolha o cartão.');
    if (!origemId) return setErro('Escolha a conta que vai pagar a fatura.');
    const v = interpretarValor(valor);
    if (v === null || v <= 0) return setErro('Informe um valor maior que zero, como 350,00.');
    if (!data) return setErro('Informe a data do pagamento.');
    try {
      await pagar.mutateAsync({ cartaoId, contaOrigemId: origemId, valor: v, data });
      toast({ title: 'Fatura paga', description: formatarBRL(v) });
      aoConcluir();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível pagar a fatura.');
    }
  };

  if (cartoes.length === 0 || opcoes.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {cartoes.length === 0
            ? 'Cadastre um cartão de crédito para pagar faturas.'
            : 'Cadastre uma conta (que não seja cartão) para pagar a fatura.'}
        </p>
        <DialogFooter><Button type="button" className="h-11 sm:h-10" onClick={aoConcluir}>Entendi</Button></DialogFooter>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="fatura-cartao">Cartão</Label>
        <Select value={cartaoId} onValueChange={trocarCartao}>
          <SelectTrigger id="fatura-cartao" className={CAMPO}><SelectValue placeholder="Escolha o cartão" /></SelectTrigger>
          <SelectContent>{cartoes.map(({ conta }) => <SelectItem key={conta.id} value={conta.id}>{conta.nome}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="fatura-origem">Pagar com</Label>
        <Select value={origemId} onValueChange={setOrigemId}>
          <SelectTrigger id="fatura-origem" className={CAMPO}><SelectValue placeholder="Escolha a conta" /></SelectTrigger>
          <SelectContent>{opcoes.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="fatura-valor">Valor (R$)</Label>
          <Input id="fatura-valor" className={CAMPO} inputMode="decimal" value={valor} placeholder="0,00" onChange={(e) => setValor(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="fatura-data">Data do pagamento</Label>
          <Input id="fatura-data" className={CAMPO} type="date" value={data} onChange={(e) => setData(e.target.value)} required />
        </div>
      </div>

      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoConcluir}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={pagar.isPending}>{pagar.isPending ? 'Pagando...' : 'Pagar fatura'}</Button>
      </DialogFooter>
    </form>
  );
}
