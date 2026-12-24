// Regime e dados fiscais da empresa. Campos que não são do regime escolhido são gravados vazios.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import type { AnexoSimples, AtividadeMei, PerfilFiscal, Regime } from '@/shared/lib/fiscal';
import { useSalvarPerfilFiscal } from './usePerfilFiscal';

const REGIMES: [Regime, string][] = [
  ['mei', 'MEI'], ['simples', 'Simples Nacional'], ['presumido', 'Lucro Presumido'], ['real', 'Lucro Real'],
];
const ANEXOS: [AnexoSimples, string][] = [
  ['I', 'Anexo I — comércio'],
  ['II', 'Anexo II — indústria'],
  ['III', 'Anexo III — serviços em geral'],
  ['IV', 'Anexo IV — obras, limpeza, vigilância, advocacia'],
  ['V', 'Anexo V — serviços intelectuais e técnicos'],
];
const ATIVIDADES: [AtividadeMei, string][] = [
  ['comercio_industria', 'Comércio ou indústria'], ['servicos', 'Serviços'], ['ambos', 'Comércio e serviços'],
];
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

interface PerfilFiscalDialogProps {
  aberto: boolean;
  aoFechar: () => void;
  atual: PerfilFiscal | null;
}

export function PerfilFiscalDialog({ aberto, aoFechar, atual }: PerfilFiscalDialogProps) {
  return (
    <Dialog open={aberto} onOpenChange={(a) => { if (!a) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Perfil fiscal</DialogTitle>
          <DialogDescription>Define quais ferramentas e estimativas aparecem para a empresa.</DialogDescription>
        </DialogHeader>
        {/* Só existe com o diálogo aberto, então sempre começa com o que está gravado. */}
        <Formulario atual={atual} aoFechar={aoFechar} />
      </DialogContent>
    </Dialog>
  );
}

function Escolha({ id, rotulo, valor, opcoes, aoMudar }: {
  id: string; rotulo: string; valor: string; opcoes: [string, string][]; aoMudar: (v: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{rotulo}</Label>
      <Select value={valor} onValueChange={aoMudar}>
        <SelectTrigger id={id} className="h-11 sm:h-10"><SelectValue placeholder="Escolha" /></SelectTrigger>
        <SelectContent>
          {opcoes.map(([v, r]) => <SelectItem key={v} value={v} className="min-h-11 sm:min-h-9">{r}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function Formulario({ atual, aoFechar }: { atual: PerfilFiscal | null; aoFechar: () => void }) {
  const { toast } = useToast();
  const salvar = useSalvarPerfilFiscal();
  const [regime, setRegime] = useState<string>(atual?.regime ?? '');
  const [anexo, setAnexo] = useState<string>(atual?.anexo_simples ?? '');
  const [atividade, setAtividade] = useState<string>(atual?.atividade_mei ?? '');
  const [uf, setUf] = useState(atual?.uf ?? '');
  const [inicio, setInicio] = useState(atual?.inicio_atividade ?? '');
  const [erro, setErro] = useState<string | null>(null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!regime) return setErro('Escolha o regime da empresa.');
    if (regime === 'simples' && !anexo) return setErro('Escolha o anexo do Simples.');
    if (regime === 'mei' && !atividade) return setErro('Escolha a atividade do MEI.');
    try {
      await salvar.mutateAsync({
        regime: regime as Regime,
        anexo_simples: regime === 'simples' ? (anexo as AnexoSimples) : null,
        atividade_mei: regime === 'mei' ? (atividade as AtividadeMei) : null,
        uf: uf || null,
        inicio_atividade: inicio || null,
      });
      toast({ title: 'Perfil fiscal salvo' });
      aoFechar();
    } catch (err) {
      // A mensagem já vem traduzida pelo hook.
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar o perfil fiscal.');
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <Escolha id="fiscal-regime" rotulo="Regime" valor={regime} opcoes={REGIMES} aoMudar={setRegime} />
      {regime === 'simples' && <Escolha id="fiscal-anexo" rotulo="Anexo do Simples" valor={anexo} opcoes={ANEXOS} aoMudar={setAnexo} />}
      {regime === 'mei' && <Escolha id="fiscal-atividade" rotulo="Atividade" valor={atividade} opcoes={ATIVIDADES} aoMudar={setAtividade} />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Escolha id="fiscal-uf" rotulo="UF" valor={uf} opcoes={UFS.map((u) => [u, u])} aoMudar={setUf} />
        <div className="space-y-2">
          <Label htmlFor="fiscal-inicio">Início da atividade</Label>
          <Input id="fiscal-inicio" type="date" className="h-11 sm:h-10" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </div>
      </div>
      {erro && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}
      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" className="h-11 sm:h-10" onClick={aoFechar}>Cancelar</Button>
        <Button type="submit" className="h-11 sm:h-10" disabled={salvar.isPending}>{salvar.isPending ? 'Salvando...' : 'Salvar'}</Button>
      </DialogFooter>
    </form>
  );
}
