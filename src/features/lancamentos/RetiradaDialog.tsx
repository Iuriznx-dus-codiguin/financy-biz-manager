// Retirada do sócio (pró-labore ou distribuição de lucros): despesa na empresa e entrada no perfil pessoal.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/features/auth/useAuth';
import { useMembrosFolha } from '@/features/cadastros/useFolha';
import { ehCartao } from '@/features/contas/tipos';
import { useContas } from '@/features/contas/useContas';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { hojeISO } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { argsDaRetirada, proLaboreJaNaFolha, validarRetirada, type FormRetirada } from './retirada';
import { useRegistrarRetirada } from './useRetirada';

const CAMPO = 'h-11 sm:h-10';
const ITEM = 'min-h-11 sm:min-h-9';
const NAO_LANCAR = 'nao';
const TIPOS: { valor: FormRetirada['tipo']; rotulo: string }[] = [
  { valor: 'pro_labore', rotulo: 'Pró-labore' },
  { valor: 'distribuicao_lucros', rotulo: 'Distribuição de lucros' },
];

interface RetiradaDialogProps {
  aberto: boolean;
  aoFechar: () => void;
}

export function RetiradaDialog({ aberto, aoFechar }: RetiradaDialogProps) {
  const registrar = useRegistrarRetirada();
  // Durante o envio o diálogo não fecha: cada envio cria um par novo, e reabrir às cegas gravaria em dobro.
  return (
    <Dialog open={aberto} onOpenChange={(a) => { if (!a && !registrar.isPending) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Retirada do sócio</DialogTitle>
          <DialogDescription>Cria a despesa na empresa e, se você escolher um perfil pessoal, a entrada nele. Excluir uma apaga a outra.</DialogDescription>
        </DialogHeader>
        {/* Só existe com o diálogo aberto, então sempre começa "limpo". */}
        <Formulario aoFechar={aoFechar} registrar={registrar} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ aoFechar, registrar }: { aoFechar: () => void; registrar: ReturnType<typeof useRegistrarRetirada> }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const { nomePreferido } = useUserContext();
  const { currentDashboard, dashboards } = useDashboard();
  const contas = (useContas().data ?? []).filter((c) => !ehCartao(c) && !c.arquivada);
  const pessoais = dashboards.filter((d) => d.type === 'personal');
  const folha = useMembrosFolha().data;
  const [tipo, setTipo] = useState<FormRetirada['tipo']>('pro_labore');
  const [valor, setValor] = useState('');
  const [data, setData] = useState(hojeISO());
  const [contaEscolhida, setContaEscolhida] = useState('');
  const [destino, setDestino] = useState(() => (pessoais.find((d) => d.isDefault) ?? pessoais[0])?.id ?? NAO_LANCAR);
  const [socio, setSocio] = useState(
    () => nomePreferido || String(user?.user_metadata?.nome_completo || user?.user_metadata?.full_name || ''),
  );
  const [erros, setErros] = useState<ReturnType<typeof validarRetirada>>({});
  const [erro, setErro] = useState<string | null>(null);

  const contaId = contaEscolhida || (contas.find((c) => c.principal) ?? contas[0])?.id || '';

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (registrar.isPending) return;
    setErro(null);
    if (!currentDashboard) return setErro('Nenhum perfil selecionado.');
    const form: FormRetirada = {
      tipo, valor, data, socio, contaEmpresaId: contaId || null,
      perfilPessoalId: destino === NAO_LANCAR ? null : destino,
    };
    const novos = validarRetirada(form);
    setErros(novos);
    if (Object.keys(novos).length) return;
    const args = argsDaRetirada(form, currentDashboard.id);
    try {
      await registrar.mutateAsync(args);
      toast({ title: 'Retirada registrada', description: formatarBRL(args.p_valor) });
      aoFechar();
    } catch (err) {
      // A mensagem já vem traduzida pelo hook.
      setErro(err instanceof Error ? err.message : 'Não foi possível registrar a retirada.');
    }
  };

  // O erro de um campo some assim que ele é mexido; o próximo envio valida de novo.
  const limpar = (chave: keyof typeof erros) => setErros((atuais) => ({ ...atuais, [chave]: undefined }));
  const campo = (id: string, chave: keyof typeof erros) => ({
    id, 'aria-invalid': !!erros[chave], 'aria-describedby': erros[chave] ? `${id}-erro` : undefined,
  });
  const mensagem = (id: string, chave: keyof typeof erros) => erros[chave] && (
    <p id={`${id}-erro`} role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erros[chave]}</p>
  );

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Tipo</legend>
        <RadioGroup value={tipo} onValueChange={(v) => setTipo(v as FormRetirada['tipo'])} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {TIPOS.map((t) => (
            <Label key={t.valor} htmlFor={`ret-tipo-${t.valor}`} className="flex h-11 cursor-pointer items-center gap-2 rounded-md border px-3 font-normal has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring sm:h-10">
              <RadioGroupItem id={`ret-tipo-${t.valor}`} value={t.valor} />
              {t.rotulo}
            </Label>
          ))}
        </RadioGroup>
      </fieldset>

      {proLaboreJaNaFolha(tipo, folha) && (
        <p role="status" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          O pró-labore já está na Folha e gera uma conta a pagar todo mês. Registrar aqui lança outra despesa de
          pró-labore: para não contar duas vezes, dê baixa na conta da Folha ou desligue o pró-labore em Cadastros.
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="ret-valor">Valor (R$)</Label>
          <Input {...campo('ret-valor', 'valor')} className={CAMPO} inputMode="decimal" placeholder="0,00" required value={valor} onChange={(e) => { setValor(e.target.value); limpar('valor'); }} />
          {mensagem('ret-valor', 'valor')}
        </div>
        <div className="space-y-2">
          <Label htmlFor="ret-data">Data</Label>
          <Input {...campo('ret-data', 'data')} type="date" className={CAMPO} required value={data} onChange={(e) => { setData(e.target.value); limpar('data'); }} />
          {mensagem('ret-data', 'data')}
        </div>
      </div>

      {contas.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="ret-conta">Conta da empresa</Label>
          <Select value={contaId} onValueChange={setContaEscolhida}>
            <SelectTrigger id="ret-conta" className={CAMPO}><SelectValue placeholder="Escolha a conta" /></SelectTrigger>
            <SelectContent>
              {contas.map((c) => <SelectItem key={c.id} value={c.id} className={ITEM}>{c.nome}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="ret-destino">Perfil pessoal de destino</Label>
        <Select value={destino} onValueChange={setDestino}>
          <SelectTrigger id="ret-destino" className={CAMPO} aria-describedby={pessoais.length ? undefined : 'ret-destino-dica'}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {pessoais.map((d) => <SelectItem key={d.id} value={d.id} className={ITEM}>{d.name}</SelectItem>)}
            <SelectItem value={NAO_LANCAR} className={ITEM}>Não lançar no pessoal</SelectItem>
          </SelectContent>
        </Select>
        {!pessoais.length && (
          <p id="ret-destino-dica" className="text-xs text-muted-foreground">Crie um perfil pessoal para lançar a entrada lá.</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="ret-socio">Nome de quem recebe</Label>
        <Input id="ret-socio" className={CAMPO} maxLength={120} value={socio} onChange={(e) => setSocio(e.target.value)} />
      </div>

      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className={CAMPO} disabled={registrar.isPending} onClick={aoFechar}>Cancelar</Button>
        <Button type="submit" className={CAMPO} disabled={registrar.isPending}>{registrar.isPending ? 'Registrando...' : 'Registrar'}</Button>
      </DialogFooter>
    </form>
  );
}
