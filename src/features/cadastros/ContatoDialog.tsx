// Cadastro e edição de cliente ou fornecedor.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { ROTULOS_TIPO_CONTATO, type Contato } from './modelo';
import { useSalvarContato } from './useContatos';

interface ContatoDialogProps {
  aberto: boolean;
  aoFechar: () => void;
  /** Nulo para um cadastro novo. */
  atual: Contato | null;
}

export function ContatoDialog({ aberto, aoFechar, atual }: ContatoDialogProps) {
  const salvar = useSalvarContato();
  // Durante o envio o diálogo não fecha (Cancelar, Esc, X ou clique fora): o erro se perderia sem aviso.
  return (
    <Dialog open={aberto} onOpenChange={(a) => { if (!a && !salvar.isPending) aoFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{atual ? 'Editar contato' : 'Novo contato'}</DialogTitle>
          <DialogDescription>Cliente ou fornecedor da empresa.</DialogDescription>
        </DialogHeader>
        {/* Só existe com o diálogo aberto, então sempre começa com o que está gravado. */}
        <Formulario atual={atual} aoFechar={aoFechar} salvar={salvar} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ atual, aoFechar, salvar }: {
  atual: Contato | null; aoFechar: () => void; salvar: ReturnType<typeof useSalvarContato>;
}) {
  const { toast } = useToast();
  const [nome, setNome] = useState(atual?.nome ?? '');
  const [tipo, setTipo] = useState<Contato['tipo']>(atual?.tipo ?? 'cliente');
  const [documento, setDocumento] = useState(atual?.documento ?? '');
  const [email, setEmail] = useState(atual?.email ?? '');
  const [telefone, setTelefone] = useState(atual?.telefone ?? '');
  const [erro, setErro] = useState<string | null>(null);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!nome.trim()) return setErro('Informe o nome.');
    try {
      await salvar.mutateAsync({
        id: atual?.id, nome: nome.trim(), tipo,
        documento: documento.trim() || null, email: email.trim() || null, telefone: telefone.trim() || null,
      });
      toast({ title: 'Contato salvo' });
      aoFechar();
    } catch (err) {
      // A mensagem já vem traduzida pelo hook.
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar o contato.');
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="contato-nome">Nome</Label>
        <Input id="contato-nome" className="h-11 sm:h-10" maxLength={120} required value={nome} onChange={(e) => { setNome(e.target.value); setErro(null); }} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="contato-tipo">Tipo</Label>
        <Select value={tipo} onValueChange={(v) => setTipo(v as Contato['tipo'])}>
          <SelectTrigger id="contato-tipo" className="h-11 sm:h-10"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(ROTULOS_TIPO_CONTATO).map(([v, r]) => <SelectItem key={v} value={v} className="min-h-11 sm:min-h-9">{r}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="contato-documento">Documento (CPF ou CNPJ)</Label>
        <Input id="contato-documento" className="h-11 sm:h-10" value={documento} onChange={(e) => setDocumento(e.target.value)} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contato-email">E-mail</Label>
          <Input id="contato-email" type="email" className="h-11 sm:h-10" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contato-telefone">Telefone</Label>
          <Input id="contato-telefone" type="tel" className="h-11 sm:h-10" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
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
