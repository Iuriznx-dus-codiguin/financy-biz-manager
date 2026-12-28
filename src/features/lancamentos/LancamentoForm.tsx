// Formulário de lançamento (entrada ou gasto): campos curtos e "Mais opções" com parcelas, recorrência,
// competência, cliente/fornecedor e forma de pagamento.
import { useMemo, useState, type FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useContatos } from '@/features/cadastros/useContatos';
import { useContas } from '@/features/contas/useContas';
import { ehCartao } from '@/features/contas/tipos';
import { CategorySelector } from '@/features/categorias/CategorySelector';
import { categoriaParaGravar } from '@/features/categorias/opcoes';
import { useCategoriasPersonalizadas } from '@/features/categorias/useCategoriasPersonalizadas';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { formaPagamentoPadrao, statusNaConta, type NovoLancamento } from '@/features/financeiro/modelo';
import { planoDeParcelas } from '@/shared/lib/cartao';
import { formatarData, hojeISO } from '@/shared/lib/datas';
import { formatarBRL, formatarNumeroBR, interpretarValor } from '@/shared/lib/dinheiro';
import { getLabel } from '@/shared/lib/nomenclature';
import { ROTULOS_RECORRENCIA, TIPOS_RECORRENCIA, ehTipoRecorrencia, recorrenciaDoLancamento } from '@/shared/lib/recorrencia';
import { SeletorDeContato } from './SeletorDeContato';
import { useSalvarLancamento } from './useLancamentos';

const CAMPO = 'h-11 sm:h-10';
const SEM_RECORRENCIA = 'nao';
const FORMAS: { valor: string; rotulo: string }[] = [
  { valor: 'pix', rotulo: 'PIX' },
  { valor: 'dinheiro', rotulo: 'Dinheiro' },
  { valor: 'cartao_credito', rotulo: 'Cartão de crédito' },
  { valor: 'cartao', rotulo: 'Cartão de débito' },
  { valor: 'transferencia', rotulo: 'Transferência' },
  { valor: 'boleto', rotulo: 'Boleto' },
];

export interface LancamentoFormProps {
  aberto: boolean;
  aoFechar: () => void;
  /** Valores iniciais; com `id` o formulário edita esse lançamento. */
  inicial?: Partial<NovoLancamento> & { id?: number };
}

export function LancamentoForm({ aberto, aoFechar, inicial }: LancamentoFormProps) {
  const editando = inicial?.id !== undefined;
  return (
    <Dialog open={aberto} onOpenChange={(a) => { if (!a) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editando ? 'Editar lançamento' : 'Novo lançamento'}</DialogTitle>
          <DialogDescription>
            {editando ? 'Altere os dados e salve.' : 'Informe o essencial; o restante fica em "Mais opções".'}
          </DialogDescription>
        </DialogHeader>
        {/* Só existe com o diálogo aberto, então sempre começa "limpo". */}
        <Formulario inicial={inicial} aoConcluir={aoFechar} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ inicial, aoConcluir }: { inicial?: LancamentoFormProps['inicial']; aoConcluir: () => void }) {
  const { toast } = useToast();
  const { currentDashboard } = useDashboard();
  const { currentDashboardType: perfil } = useUserContext();
  const contasQ = useContas();
  const personalizadas = useCategoriasPersonalizadas();
  const salvar = useSalvarLancamento();
  const id = inicial?.id;
  const editando = id !== undefined;
  const empresarial = perfil === 'business';
  const contatosQ = useContatos(empresarial);
  const contas = useMemo(() => contasQ.data ?? [], [contasQ.data]);
  const principalId = contas.find((c) => c.principal)?.id ?? '';

  const [tipo, setTipo] = useState<'receita' | 'despesa'>(inicial?.tipo ?? 'despesa');
  const [valor, setValor] = useState(inicial?.valor ? formatarNumeroBR(inicial.valor) : '');
  const [descricao, setDescricao] = useState(inicial?.descricao ?? '');
  const [categoria, setCategoria] = useState(inicial?.categoriaPersonalizada || inicial?.categoria || '');
  const [data, setData] = useState(inicial?.data ?? hojeISO());
  const [contaEscolhida, setContaEscolhida] = useState(inicial?.contaId ?? '');
  const [status, setStatus] = useState<'paga' | 'pendente'>(inicial?.status ?? 'paga');
  const [parcelas, setParcelas] = useState(inicial?.parcelas && inicial.parcelas > 1 ? String(inicial.parcelas) : '1');
  const [recorrencia, setRecorrencia] = useState(inicial?.recorrente && inicial.tipoRecorrencia ? inicial.tipoRecorrencia : SEM_RECORRENCIA);
  const [statusRecorrencia, setStatusRecorrencia] = useState<'paga' | 'pendente'>(inicial?.statusRecorrencia ?? 'pendente');
  const [competencia, setCompetencia] = useState(inicial?.competencia?.slice(0, 7) ?? '');
  const [contraparte, setContraparte] = useState({ nome: inicial?.contraparte ?? '', contatoId: inicial?.contatoId ?? null });
  const [forma, setForma] = useState<string | null>(inicial?.formaPagamento ?? null);
  const [maisOpcoes, setMaisOpcoes] = useState(!!inicial?.parcelas && inicial.parcelas > 1);
  const [erro, setErro] = useState<string | null>(null);

  const contaId = contaEscolhida || principalId;
  const conta = contas.find((c) => c.id === contaId) ?? null;
  const noCartao = !!conta && ehCartao(conta);
  const cartaoComDias = noCartao && conta.dia_fechamento != null && conta.dia_vencimento != null ? conta : null;
  const formaEfetiva = forma ?? formaPagamentoPadrao(conta);
  const receita = tipo === 'receita';
  const numeroParcelas = Math.trunc(Number(parcelas)) || 1;
  const parcelado = !editando && !receita && !!cartaoComDias && numeroParcelas > 1;
  const valorNumerico = interpretarValor(valor);

  const rotulo = (t: 'receita' | 'despesa') => getLabel(t, perfil);
  const opcoesForma = FORMAS.some((f) => f.valor === formaEfetiva) ? FORMAS : [...FORMAS, { valor: formaEfetiva, rotulo: formaEfetiva }];
  const contasEscolha = contas.filter((c) => !c.arquivada || c.id === contaId);

  const previa = useMemo(() => {
    if (!parcelado || !cartaoComDias || !valorNumerico || valorNumerico <= 0 || !data) return null;
    try {
      return planoDeParcelas(
        { valor: valorNumerico, data, parcelas: numeroParcelas },
        { dia_fechamento: cartaoComDias.dia_fechamento as number, dia_vencimento: cartaoComDias.dia_vencimento as number },
      );
    } catch {
      return null;
    }
  }, [parcelado, cartaoComDias, valorNumerico, data, numeroParcelas]);

  const trocarTipo = (novo: string) => {
    setTipo(novo as 'receita' | 'despesa');
    setCategoria('');
    // O contato escolhido era do outro tipo; o nome fica, e o banco liga por ele.
    setContraparte((c) => ({ ...c, contatoId: null }));
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    // O cadastro de categoria é um formulário em portal: o evento dele não é nosso.
    if (e.target !== e.currentTarget) return;
    setErro(null);
    if (!currentDashboard) return setErro('Nenhum perfil selecionado.');
    if (valorNumerico === null || valorNumerico <= 0) return setErro('Informe um valor maior que zero, como 35,90.');
    if (!descricao.trim()) return setErro('Informe a descrição.');
    if (!categoria) return setErro('Escolha a categoria.');
    if (!data) return setErro('Informe a data.');
    if (!!cartaoComDias && !receita && !editando && (numeroParcelas < 1 || numeroParcelas > 48)) return setErro('As parcelas vão de 1 a 48.');

    const gravada = categoriaParaGravar(categoria, perfil, tipo, personalizadas.categorias, editando ? inicial : undefined);
    if (!gravada) return setErro('Escolha a categoria.');
    const recorrente = recorrencia !== SEM_RECORRENCIA && !parcelado && ehTipoRecorrencia(recorrencia);
    const jaRecorria = !!inicial?.recorrente;
    let proximaData: string | null | undefined;
    if (recorrente) {
      // Só recalcula ao ligar a recorrência ou trocar a periodicidade; senão preserva a agenda.
      if (!jaRecorria || inicial?.tipoRecorrencia !== recorrencia) {
        proximaData = recorrenciaDoLancamento(data, true, recorrencia).proxima_data;
      }
    } else if (jaRecorria) {
      proximaData = null;
    }

    const novo: NovoLancamento & { id?: number } = {
      id,
      tipo,
      descricao: descricao.trim(),
      valor: valorNumerico,
      ...gravada,
      data,
      competencia: empresarial && competencia ? `${competencia}-01` : (inicial?.competencia ?? null),
      // No cartão a escolha some da tela e vale "paga" (o estado guarda a escolha para outra conta).
      status: statusNaConta(conta, status),
      contaId: contaId || null,
      contraparte: empresarial ? (contraparte.nome.trim() || null) : (inicial?.contraparte ?? null),
      // Só vai com o cadastro disponível: sem a migração, a coluna contato_id não existe.
      ...(empresarial && contatosQ.data && !contatosQ.indisponivel ? { contatoId: contraparte.contatoId } : {}),
      formaPagamento: formaEfetiva,
      recorrente,
      tipoRecorrencia: recorrente ? recorrencia : null,
      statusRecorrencia: recorrente ? statusNaConta(conta, statusRecorrencia) : null,
      dashboardId: currentDashboard.id,
      parcelas: parcelado ? numeroParcelas : undefined,
      proximaData,
    };
    try {
      await salvar.mutateAsync(novo);
      toast({
        title: editando ? 'Lançamento atualizado' : parcelado ? `Compra em ${numeroParcelas}x registrada` : 'Lançamento salvo',
        description: `${novo.descricao} · ${formatarBRL(novo.valor)}`,
      });
      aoConcluir();
    } catch (err) {
      // A mensagem já vem traduzida pela camada de dados.
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar o lançamento.');
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      {!editando && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Tipo</legend>
          <RadioGroup value={tipo} onValueChange={trocarTipo} className="grid grid-cols-2 gap-2">
            {(['despesa', 'receita'] as const).map((t) => (
              <Label key={t} htmlFor={`lanc-tipo-${t}`} className="flex h-11 cursor-pointer items-center gap-2 rounded-md border px-3 font-normal has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring sm:h-10">
                <RadioGroupItem id={`lanc-tipo-${t}`} value={t} />
                {rotulo(t)}
              </Label>
            ))}
          </RadioGroup>
        </fieldset>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="lanc-valor">Valor (R$)</Label>
          <Input id="lanc-valor" className={CAMPO} inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="lanc-data">Data</Label>
          <Input id="lanc-data" type="date" className={CAMPO} value={data} onChange={(e) => setData(e.target.value)} required />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="lanc-descricao">Descrição</Label>
        <Input id="lanc-descricao" className={CAMPO} maxLength={120} placeholder={receita ? 'Ex.: Venda, salário' : 'Ex.: Mercado, aluguel'} value={descricao} onChange={(e) => setDescricao(e.target.value)} required />
      </div>

      <CategorySelector key={tipo} tipo={tipo} value={categoria} onChange={setCategoria} personalizadas={personalizadas} />

      {contas.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="lanc-conta">Conta</Label>
          <Select value={contaId} onValueChange={setContaEscolhida}>
            <SelectTrigger id="lanc-conta" className={CAMPO}><SelectValue placeholder="Escolha a conta" /></SelectTrigger>
            <SelectContent>
              {contasEscolha.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}{ehCartao(c) ? ' (cartão)' : ''}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      {noCartao ? (
        <p className="text-sm text-muted-foreground">
          {receita ? 'No cartão, o crédito já entra como recebido' : 'No cartão, a compra já entra como paga'}, na fatura da data informada.
        </p>
      ) : (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Situação</legend>
          <RadioGroup value={status} onValueChange={(v) => setStatus(v as 'paga' | 'pendente')} className="grid grid-cols-2 gap-2">
            {([['paga', receita ? 'Recebido' : 'Pago'], ['pendente', receita ? 'A receber' : 'A pagar']] as const).map(([v, r]) => (
              <Label key={v} htmlFor={`lanc-status-${v}`} className="flex h-11 cursor-pointer items-center gap-2 rounded-md border px-3 font-normal has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring sm:h-10">
                <RadioGroupItem id={`lanc-status-${v}`} value={v} />
                {r}
              </Label>
            ))}
          </RadioGroup>
        </fieldset>
      )}

      <Collapsible open={maisOpcoes} onOpenChange={setMaisOpcoes}>
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" className="h-11 w-full justify-between sm:h-10" aria-expanded={maisOpcoes}>
            Mais opções
            <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform motion-reduce:transition-none ${maisOpcoes ? 'rotate-180' : ''}`} />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-4 pt-2">
          {!receita && !editando && cartaoComDias && (
            <div className="space-y-2">
              <Label htmlFor="lanc-parcelas">Parcelas (1 a 48)</Label>
              <Input id="lanc-parcelas" type="number" min={1} max={48} className={CAMPO} value={parcelas} onChange={(e) => setParcelas(e.target.value)} />
              {previa && (
                <div className="rounded-md border bg-muted/40 p-3 text-sm" aria-live="polite">
                  <p className="mb-1 font-medium">Prévia das parcelas</p>
                  <ul className="max-h-40 space-y-0.5 overflow-y-auto tabular-nums">
                    {previa.slice(0, 12).map((p) => (
                      <li key={p.numero}>{p.numero}/{p.total} · {formatarBRL(p.valor)} · fatura vence em {formatarData(p.vencimento)}</li>
                    ))}
                    {previa.length > 12 && <li>e mais {previa.length - 12} parcelas</li>}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="lanc-recorrencia">Repetir</Label>
            <Select value={parcelado ? SEM_RECORRENCIA : recorrencia} onValueChange={setRecorrencia} disabled={parcelado}>
              <SelectTrigger id="lanc-recorrencia" className={CAMPO}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM_RECORRENCIA}>Não repete</SelectItem>
                {TIPOS_RECORRENCIA.map((t) => <SelectItem key={t} value={t}>{ROTULOS_RECORRENCIA[t]}</SelectItem>)}
              </SelectContent>
            </Select>
            {parcelado && <p className="text-xs text-muted-foreground">Compra parcelada não se repete.</p>}
            {noCartao && recorrencia !== SEM_RECORRENCIA && !parcelado && (
              <p className="text-xs text-muted-foreground">No cartão, as próximas também entram como pagas.</p>
            )}
          </div>
          {recorrencia !== SEM_RECORRENCIA && !parcelado && !noCartao && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Como gerar as próximas</legend>
              <RadioGroup value={statusRecorrencia} onValueChange={(v) => setStatusRecorrencia(v as 'paga' | 'pendente')} className="grid grid-cols-2 gap-2">
                {([['pendente', receita ? 'A receber (padrão)' : 'A pagar (padrão)'], ['paga', receita ? 'Já recebido' : 'Já pago']] as const).map(([v, r]) => (
                  <Label key={v} htmlFor={`lanc-rec-${v}`} className="flex h-11 cursor-pointer items-center gap-2 rounded-md border px-3 font-normal has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring sm:h-10">
                    <RadioGroupItem id={`lanc-rec-${v}`} value={v} />
                    {r}
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
          )}

          {empresarial && (
            <>
              <div className="space-y-2">
                <Label htmlFor="lanc-competencia">Mês de competência</Label>
                <Input id="lanc-competencia" type="month" className={CAMPO} value={competencia} onChange={(e) => setCompetencia(e.target.value)} />
                <p className="text-xs text-muted-foreground">Em branco, vale o mês da data.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="lanc-contraparte">{receita ? 'Cliente' : 'Fornecedor'}</Label>
                <SeletorDeContato id="lanc-contraparte" tipo={tipo} valor={contraparte} aoMudar={setContraparte} />
              </div>
            </>
          )}

          <div className="space-y-2">
            <Label htmlFor="lanc-forma">Forma de pagamento</Label>
            <Select value={formaEfetiva} onValueChange={setForma}>
              <SelectTrigger id="lanc-forma" className={CAMPO}><SelectValue /></SelectTrigger>
              <SelectContent>{opcoesForma.map((f) => <SelectItem key={f.valor} value={f.valor}>{f.rotulo}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </CollapsibleContent>
      </Collapsible>

      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoConcluir}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={salvar.isPending}>{salvar.isPending ? 'Salvando...' : 'Salvar'}</Button>
      </DialogFooter>
    </form>
  );
}
