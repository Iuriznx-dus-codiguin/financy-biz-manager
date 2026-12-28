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
const CRIAR = 'criar';
/** Valor que não é de nenhum item: a lista fica sem destaque (com "" o cmdk destacaria o primeiro). */
const NENHUM = 'nenhum';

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
  const [destaque, setDestaque] = useState(NENHUM);
  // Sem texto e sem escolhido, o cmdk destacaria o primeiro item sozinho: só vale o que a pessoa apontar.
  const [apontou, setApontou] = useState(false);
  const [vez, setVez] = useState(0);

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
  const escolhido = valor.contatoId ? todos.find((c) => c.id === valor.contatoId) : undefined;
  // O cmdk destaca o primeiro item a cada texto novo, e o Enter o aciona. Por isso vem primeiro o escolhido ou o de
  // nome igual; sem nenhum dos dois, "Criar": um nome parecido nunca é escolhido sem a pessoa apontar para ele.
  const principal = escolhido ?? igual;
  const podeCriar = !!chave && !principal && !contatos.isLoading;
  const filtro = valor.contatoId ? '' : chave;
  const opcoes = todos
    .filter((c) => c === principal || (doTipo(c) && normalizarNome(c.nome).includes(filtro)))
    .sort((a, b) => Number(b === principal) - Number(a === principal));

  const semApontar = !chave && !valor.contatoId && !apontou;
  const destacar = (item: string) => {
    setDestaque(item || NENHUM);
    // O cmdk 1.0 guarda o item mesmo com `value` controlado; um valor novo sem item o faz voltar a nenhum.
    if (semApontar) setVez((n) => n + 1);
  };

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

  const mudarAberto = (abrir: boolean) => {
    if (!abrir && criar.isPending) return;
    if (abrir) {
      setDestaque(valor.contatoId ?? NENHUM);
      setApontou(false);
    }
    setAberto(abrir);
    criar.reset();
  };

  const digitar = (nome: string) => {
    setApontou(false);
    aoMudar({ nome, contatoId: null });
  };

  const apontar = (e: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) setApontou(true);
  };

  const abrirComSeta = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      mudarAberto(true);
    }
  };

  return (
    // modal: dentro do diálogo, a rolagem da lista precisa funcionar. Enquanto cria, não fecha.
    <Popover modal open={aberto} onOpenChange={mudarAberto}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={aberto} onKeyDown={abrirComSeta}
          className="h-11 w-full justify-between gap-2 px-3 font-normal sm:h-10">
          <span className={cn('truncate', !valor.nome && 'text-muted-foreground')}>{valor.nome || `Escolha ou digite o ${rotulo}`}</span>
          <ChevronsUpDown aria-hidden="true" className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command shouldFilter={false} label={`Buscar ou digitar o ${rotulo}`} onKeyDown={apontar}
          value={semApontar ? `${NENHUM}-${vez}` : destaque} onValueChange={destacar}>
          <CommandInput maxLength={120} placeholder="Digite o nome" value={valor.nome} disabled={criar.isPending}
            onValueChange={digitar} />
          <CommandList className="max-h-60" onPointerMove={() => setApontou(true)}>
            <CommandEmpty>{contatos.isLoading ? 'Carregando...' : 'Nenhum contato cadastrado. Digite um nome.'}</CommandEmpty>
            {podeCriar && (
              <CommandItem value={CRIAR} className={ITEM} disabled={criar.isPending} onSelect={criarContato}>
                <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span className="break-words">{criar.isPending ? 'Criando...' : `Criar “${texto}”`}</span>
              </CommandItem>
            )}
            {opcoes.map((c) => (
              <CommandItem key={c.id} value={c.id} className={ITEM} onSelect={() => escolher(c)}>
                <Check aria-hidden="true" className={cn('h-4 w-4 shrink-0', c.id === valor.contatoId ? 'opacity-100' : 'opacity-0')} />
                <span className="break-words">{c.nome}</span>
                {c.id === valor.contatoId && <span className="sr-only">(escolhido)</span>}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
        {criar.error && <p role="alert" className="border-t p-3 text-sm font-medium text-red-600 dark:text-red-400">{criar.error.message}</p>}
      </PopoverContent>
    </Popover>
  );
}
