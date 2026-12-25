// Cliente ou fornecedor do lançamento: escolhe um contato do cadastro, cria um novo ou deixa o texto livre (o banco
// liga pelo nome). Sem a tabela de contatos, fica o campo de texto.
import { useState, type KeyboardEvent } from 'react';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Contato } from '@/features/cadastros/modelo';
import { useContatos, useSalvarContato } from '@/features/cadastros/useContatos';
import { cn } from '@/lib/utils';
import { normalizarNome } from '@/shared/lib/contatos';

const ITEM = 'min-h-11 cursor-pointer gap-2 sm:min-h-9';

interface SeletorDeContatoProps {
  id: string;
  tipo: 'receita' | 'despesa';
  valor: { nome: string; contatoId: string | null };
  aoMudar: (v: { nome: string; contatoId: string | null }) => void;
}

export function SeletorDeContato({ id, tipo, valor, aoMudar }: SeletorDeContatoProps) {
  const contatos = useContatos();
  const criar = useSalvarContato();
  const [aberto, setAberto] = useState(false);

  if (contatos.indisponivel || contatos.isError) {
    return (
      <Input id={id} className="h-11 sm:h-10" maxLength={120} value={valor.nome}
        onChange={(e) => aoMudar({ nome: e.target.value, contatoId: null })} />
    );
  }

  const tipoDoContato: Contato['tipo'] = tipo === 'receita' ? 'cliente' : 'fornecedor';
  const rotulo = tipo === 'receita' ? 'cliente' : 'fornecedor';
  const todos = contatos.data ?? [];
  const texto = valor.nome.trim();
  const chave = normalizarNome(texto);
  const doTipo = (c: Contato) => c.tipo === tipoDoContato || c.tipo === 'ambos';
  // O nome é único no perfil: um igual do outro tipo aparece para ser usado, em vez de "Criar".
  const igual = chave ? todos.find((c) => normalizarNome(c.nome) === chave) : undefined;
  const filtro = valor.contatoId ? '' : chave;
  const opcoes = todos.filter((c) => (doTipo(c) && normalizarNome(c.nome).includes(filtro)) || (!!filtro && c === igual));

  const escolher = (c: Contato) => {
    // Contato do outro tipo vai só pelo nome: o banco liga e o marca como cliente e fornecedor.
    aoMudar({ nome: c.nome, contatoId: doTipo(c) ? c.id : null });
    setAberto(false);
  };

  const criarContato = () => {
    if (criar.isPending) return;
    criar.mutate({ nome: texto, tipo: tipoDoContato, documento: null, email: null, telefone: null }, {
      onSuccess: (c) => { aoMudar({ nome: c.nome, contatoId: c.id }); setAberto(false); },
    });
  };

  const abrirComSeta = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAberto(true);
    }
  };

  return (
    // modal: dentro do diálogo, a rolagem da lista precisa funcionar. Enquanto cria, não fecha.
    <Popover modal open={aberto} onOpenChange={(a) => { if (a || !criar.isPending) { setAberto(a); criar.reset(); } }}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={aberto} onKeyDown={abrirComSeta}
          className="h-11 w-full justify-between gap-2 px-3 font-normal sm:h-10">
          <span className={cn('truncate', !valor.nome && 'text-muted-foreground')}>{valor.nome || `Escolha ou digite o ${rotulo}`}</span>
          <ChevronsUpDown aria-hidden="true" className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command shouldFilter={false} label={`Buscar ou digitar o ${rotulo}`}>
          <CommandInput maxLength={120} placeholder="Digite o nome" value={valor.nome} disabled={criar.isPending}
            onValueChange={(nome) => aoMudar({ nome, contatoId: null })} />
          <CommandList className="max-h-60">
            <CommandEmpty>{contatos.isLoading ? 'Carregando...' : 'Nenhum contato cadastrado. Digite um nome.'}</CommandEmpty>
            {opcoes.map((c) => (
              <CommandItem key={c.id} value={c.id} className={ITEM} onSelect={() => escolher(c)}>
                <Check aria-hidden="true" className={cn('h-4 w-4 shrink-0', c.id === valor.contatoId ? 'opacity-100' : 'opacity-0')} />
                <span className="break-words">{c.nome}</span>
                {c.id === valor.contatoId && <span className="sr-only">(escolhido)</span>}
              </CommandItem>
            ))}
            {!!chave && !igual && !contatos.isLoading && (
              <CommandItem value="criar" className={ITEM} disabled={criar.isPending} onSelect={criarContato}>
                <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span className="break-words">{criar.isPending ? 'Criando...' : `Criar “${texto}”`}</span>
              </CommandItem>
            )}
          </CommandList>
        </Command>
        {criar.error && <p role="alert" className="border-t p-3 text-sm font-medium text-red-600 dark:text-red-400">{criar.error.message}</p>}
      </PopoverContent>
    </Popover>
  );
}
