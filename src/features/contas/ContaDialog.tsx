// Criar ou editar uma conta ou cartão. O formulário só existe com o diálogo aberto, então abre sempre "limpo".
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { formatarNumeroBR, interpretarValor } from '@/shared/lib/dinheiro';
import { hojeISO } from '@/shared/lib/datas';
import type { TipoConta } from '@/shared/lib/financeiro';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';
import { useSalvarConta } from './useContas';
import { contasDePagamento, ehCartao, ROTULO_TIPO_CONTA, TIPOS_DE_CONTA } from './tipos';

const SEM_CONTA = 'nenhuma';
const CAMPO = 'h-11 sm:h-10';

interface Props {
  aberto: boolean;
  onAberto: (aberto: boolean) => void;
  /** Conta em edição; ausente = nova conta. */
  conta?: ContaFinanceira | null;
  contas: ContaFinanceira[];
}

export function ContaDialog({ aberto, onAberto, conta, contas }: Props) {
  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{conta ? 'Editar conta' : 'Nova conta'}</DialogTitle>
          <DialogDescription>
            {conta ? 'Altere os dados da conta ou do cartão.' : 'Cadastre uma conta bancária, carteira ou cartão de crédito.'}
          </DialogDescription>
        </DialogHeader>
        <FormularioConta conta={conta ?? null} contas={contas} aoConcluir={() => onAberto(false)} />
      </DialogContent>
    </Dialog>
  );
}

function FormularioConta({ conta, contas, aoConcluir }: { conta: ContaFinanceira | null; contas: ContaFinanceira[]; aoConcluir: () => void }) {
  const { toast } = useToast();
  const salvar = useSalvarConta();
  const [nome, setNome] = useState(conta?.nome ?? '');
  const [tipo, setTipo] = useState<TipoConta>(conta?.tipo ?? 'corrente');
  const [saldo, setSaldo] = useState(conta ? formatarNumeroBR(conta.saldo_inicial) : '0,00');
  const [dataSaldo, setDataSaldo] = useState(conta?.data_saldo_inicial ?? hojeISO());
  const [limite, setLimite] = useState(conta?.limite != null ? formatarNumeroBR(conta.limite) : '');
  const [fechamento, setFechamento] = useState(conta?.dia_fechamento?.toString() ?? '');
  const [vencimento, setVencimento] = useState(conta?.dia_vencimento?.toString() ?? '');
  const [pagamentoId, setPagamentoId] = useState(conta?.conta_pagamento_id ?? SEM_CONTA);
  const [erro, setErro] = useState<string | null>(null);

  const cartao = tipo === 'cartao_credito';
  // Só contas que não são cartão e não estão arquivadas; se a atual deixou de valer, volta para "Nenhuma".
  const opcoesPagamento = contasDePagamento(contas);
  const pagamentoAtual = pagamentoId !== SEM_CONTA && opcoesPagamento.some((c) => c.id === pagamentoId) ? pagamentoId : SEM_CONTA;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    const nomeLimpo = nome.trim();
    if (!nomeLimpo) return setErro('Informe o nome da conta.');

    if (cartao) {
      const dia = (t: string) => (/^\d{1,2}$/.test(t.trim()) ? Number(t) : NaN);
      const diaFechamento = dia(fechamento);
      const diaVencimento = dia(vencimento);
      if (!(diaFechamento >= 1 && diaFechamento <= 31)) return setErro('O dia de fechamento deve ser de 1 a 31.');
      if (!(diaVencimento >= 1 && diaVencimento <= 31)) return setErro('O dia de vencimento deve ser de 1 a 31.');
      const valorLimite = limite.trim() ? interpretarValor(limite) : null;
      if (limite.trim() && (valorLimite === null || valorLimite < 0)) return setErro('Informe um limite válido, como 5.000,00.');
      await gravar({
        nome: nomeLimpo, tipo, limite: valorLimite, dia_fechamento: diaFechamento, dia_vencimento: diaVencimento,
        conta_pagamento_id: pagamentoAtual === SEM_CONTA ? null : pagamentoAtual,
        saldo_inicial: 0, data_saldo_inicial: null,
      });
      return;
    }

    const valorSaldo = interpretarValor(saldo);
    if (valorSaldo === null) return setErro('Informe um saldo inicial válido, como 1.500,00.');
    if (!dataSaldo) return setErro('Informe a data do saldo inicial.');
    await gravar({
      nome: nomeLimpo, tipo, saldo_inicial: valorSaldo, data_saldo_inicial: dataSaldo,
      limite: null, dia_fechamento: null, dia_vencimento: null, conta_pagamento_id: null,
    });
  };

  const gravar = async (campos: Parameters<typeof salvar.mutateAsync>[0]) => {
    try {
      await salvar.mutateAsync({ ...campos, id: conta?.id });
      toast({ title: conta ? 'Conta atualizada' : 'Conta criada', description: campos.nome });
      aoConcluir();
    } catch (e) {
      // A mensagem já vem traduzida pela camada de dados.
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a conta.');
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="conta-nome">Nome</Label>
        <Input id="conta-nome" className={CAMPO} value={nome} maxLength={60} placeholder="Ex.: Nubank, Carteira" onChange={(e) => setNome(e.target.value)} required />
      </div>

      <div className="space-y-2">
        <Label htmlFor="conta-tipo">Tipo</Label>
        <Select value={tipo} onValueChange={(v) => setTipo(v as TipoConta)} disabled={!!conta}>
          <SelectTrigger id="conta-tipo" className={CAMPO}><SelectValue /></SelectTrigger>
          <SelectContent>
            {TIPOS_DE_CONTA.map((t) => <SelectItem key={t} value={t}>{ROTULO_TIPO_CONTA[t]}</SelectItem>)}
          </SelectContent>
        </Select>
        {conta && <p className="text-xs text-muted-foreground">O tipo não pode ser alterado depois de criada.</p>}
      </div>

      {cartao ? (
        <>
          <div className="space-y-2">
            <Label htmlFor="conta-limite">Limite do cartão (R$)</Label>
            <Input id="conta-limite" className={CAMPO} inputMode="decimal" value={limite} placeholder="Opcional, ex.: 5.000,00" onChange={(e) => setLimite(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="conta-fechamento">Dia de fechamento</Label>
              <Input id="conta-fechamento" className={CAMPO} inputMode="numeric" maxLength={2} value={fechamento} placeholder="1 a 31" onChange={(e) => setFechamento(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="conta-vencimento">Dia de vencimento</Label>
              <Input id="conta-vencimento" className={CAMPO} inputMode="numeric" maxLength={2} value={vencimento} placeholder="1 a 31" onChange={(e) => setVencimento(e.target.value)} required />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="conta-pagamento">Conta de pagamento</Label>
            <Select value={pagamentoAtual} onValueChange={setPagamentoId}>
              <SelectTrigger id="conta-pagamento" className={CAMPO}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM_CONTA}>Nenhuma</SelectItem>
                {opcoesPagamento.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Conta sugerida ao pagar a fatura.</p>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="conta-saldo">Saldo inicial (R$)</Label>
            <Input id="conta-saldo" className={CAMPO} inputMode="decimal" value={saldo} onChange={(e) => setSaldo(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="conta-data-saldo">Data do saldo inicial</Label>
            <Input id="conta-data-saldo" className={CAMPO} type="date" value={dataSaldo} onChange={(e) => setDataSaldo(e.target.value)} />
          </div>
        </div>
      )}

      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoConcluir}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={salvar.isPending}>{salvar.isPending ? 'Salvando...' : 'Salvar'}</Button>
      </DialogFooter>
    </form>
  );
}
