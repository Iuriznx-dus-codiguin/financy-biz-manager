// Cadastro e edição de um membro da folha. Quem cria e ajusta a conta a pagar é o banco.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { formatarNumeroBR, interpretarValor } from '@/shared/lib/dinheiro';
import { ROTULOS_RECORRENCIA } from '@/shared/lib/recorrencia';
import { AVISO_DA_CONTA_A_PAGAR, ROTULOS_TIPO_MEMBRO, type MembroFolha } from './modelo';
import { validarMembro } from './saldos';
import { useSalvarMembroFolha } from './useFolha';

const PERIODICIDADES: MembroFolha['periodicidade'][] = ['mensal', 'quinzenal', 'semanal'];

interface MembroDialogProps {
  aberto: boolean;
  aoFechar: () => void;
  /** Nulo para um cadastro novo. */
  atual: MembroFolha | null;
}

export function MembroDialog({ aberto, aoFechar, atual }: MembroDialogProps) {
  const salvar = useSalvarMembroFolha();
  // Durante o envio o diálogo não fecha (Cancelar, Esc, X ou clique fora): o erro se perderia sem aviso.
  return (
    <Dialog open={aberto} onOpenChange={(a) => { if (!a && !salvar.isPending) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{atual ? 'Editar pessoa da folha' : 'Nova pessoa na folha'}</DialogTitle>
          <DialogDescription>{AVISO_DA_CONTA_A_PAGAR}</DialogDescription>
        </DialogHeader>
        {/* Só existe com o diálogo aberto, então sempre começa com o que está gravado. */}
        <Formulario atual={atual} aoFechar={aoFechar} salvar={salvar} />
      </DialogContent>
    </Dialog>
  );
}

type Erros = ReturnType<typeof validarMembro>;

function Formulario({ atual, aoFechar, salvar }: {
  atual: MembroFolha | null; aoFechar: () => void; salvar: ReturnType<typeof useSalvarMembroFolha>;
}) {
  const { toast } = useToast();
  const [nome, setNome] = useState(atual?.nome ?? '');
  const [tipo, setTipo] = useState<MembroFolha['tipo']>(atual?.tipo ?? 'funcionario');
  const [valor, setValor] = useState(atual ? formatarNumeroBR(atual.valor) : '');
  const [periodicidade, setPeriodicidade] = useState<MembroFolha['periodicidade']>(atual?.periodicidade ?? 'mensal');
  const [dia, setDia] = useState(String(atual?.diaPagamento ?? 5));
  const [erros, setErros] = useState<Erros>({});
  const [erro, setErro] = useState<string | null>(null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    const membro = {
      nome: nome.trim(), tipo, valor: interpretarValor(valor) ?? NaN, periodicidade,
      diaPagamento: Number(dia), ativo: atual?.ativo ?? true,
    };
    const novos = validarMembro(membro);
    setErros(novos);
    if (Object.keys(novos).length) return;
    try {
      await salvar.mutateAsync({ ...membro, id: atual?.id });
      toast({ title: 'Folha salva' });
      aoFechar();
    } catch (err) {
      // A mensagem já vem traduzida pelo hook.
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
  };

  // O erro de um campo some assim que ele é mexido; o próximo envio valida de novo.
  const limpar = (chave: keyof Erros) => setErros((atuais) => ({ ...atuais, [chave]: undefined }));
  const campo = (id: string, chave: keyof Erros) => ({
    id, 'aria-invalid': !!erros[chave], 'aria-describedby': erros[chave] ? `${id}-erro` : undefined,
  });
  const mensagem = (id: string, chave: keyof Erros) => erros[chave] && (
    <p id={`${id}-erro`} role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erros[chave]}</p>
  );

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="folha-nome">Pessoa</Label>
        <Input {...campo('folha-nome', 'nome')} className="h-11 sm:h-10" maxLength={120} required value={nome} onChange={(e) => { setNome(e.target.value); limpar('nome'); }} />
        {mensagem('folha-nome', 'nome')}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="folha-tipo">Tipo</Label>
          <Select value={tipo} onValueChange={(v) => setTipo(v as MembroFolha['tipo'])}>
            <SelectTrigger id="folha-tipo" className="h-11 sm:h-10"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(ROTULOS_TIPO_MEMBRO).map(([v, r]) => <SelectItem key={v} value={v} className="min-h-11 sm:min-h-9">{r}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="folha-valor">Valor (R$)</Label>
          <Input {...campo('folha-valor', 'valor')} className="h-11 sm:h-10" inputMode="decimal" placeholder="0,00" required value={valor} onChange={(e) => { setValor(e.target.value); limpar('valor'); }} />
          {mensagem('folha-valor', 'valor')}
        </div>
        <div className="space-y-2">
          <Label htmlFor="folha-periodicidade">Periodicidade</Label>
          <Select value={periodicidade} onValueChange={(v) => setPeriodicidade(v as MembroFolha['periodicidade'])}>
            <SelectTrigger id="folha-periodicidade" className="h-11 sm:h-10"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PERIODICIDADES.map((p) => <SelectItem key={p} value={p} className="min-h-11 sm:min-h-9">{ROTULOS_RECORRENCIA[p]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="folha-dia">Dia de pagamento</Label>
          <Input {...campo('folha-dia', 'diaPagamento')} type="number" min={1} max={31} className="h-11 sm:h-10" required value={dia} onChange={(e) => { setDia(e.target.value); limpar('diaPagamento'); }} />
          {mensagem('folha-dia', 'diaPagamento')}
        </div>
      </div>
      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}
      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" disabled={salvar.isPending} onClick={aoFechar}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={salvar.isPending}>{salvar.isPending ? 'Salvando...' : 'Salvar'}</Button>
      </DialogFooter>
    </form>
  );
}
