// Lançamentos que formam uma linha da DRE no mês. "Editar" abre o formulário: é assim que se reclassifica.
import { useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { CategoriaPersonalizada } from '@/features/categorias/useCategoriasPersonalizadas';
import { paraFormulario, paraLancamentoDre, type Lancamento } from '@/features/financeiro/modelo';
import { LancamentoForm } from '@/features/lancamentos/LancamentoForm';
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import type { GrupoDre, TipoLancamento } from '@/shared/lib/categorias';
import { formatarData } from '@/shared/lib/datas';
import { formatarBRL, somarCampo } from '@/shared/lib/dinheiro';
import { lancamentosDaLinha } from '@/shared/lib/dre';

export interface LinhaAberta {
  rotulo: string;
  grupo: GrupoDre;
  /** Só entradas ou só saídas (bloco abaixo da linha). */
  tipo?: TipoLancamento;
}

interface DetalheDaLinhaProps {
  linha: LinhaAberta | null;
  competencia: string;
  lancamentos: Lancamento[];
  personalizadas: CategoriaPersonalizada[];
  aoFechar: () => void;
  /** Chamado quando o formulário fecha. */
  aoEditar: () => void;
}

const situacao = (l: Lancamento) => {
  if (l.status === 'pendente') return 'Pendente';
  return l.tipo === 'receita' ? 'Recebida' : 'Paga';
};

export function DetalheDaLinha({ linha, competencia, lancamentos, personalizadas, aoFechar, aoEditar }: DetalheDaLinhaProps) {
  const [editando, setEditando] = useState<Lancamento | null>(null);
  // Os diálogos são controlados, sem gatilho do Radix: o foco volta à mão para quem abriu.
  const quemAbriu = useRef<HTMLElement | null>(null);
  const botaoEditar = useRef<HTMLButtonElement | null>(null);
  const itens = linha
    ? lancamentosDaLinha(
      lancamentos.filter((l) => !linha.tipo || l.tipo === linha.tipo).map((l) => ({ ...paraLancamentoDre(l), original: l })),
      competencia, linha.grupo, personalizadas,
    ).map((i) => i.original).sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id)
    : [];
  const entradas = somarCampo(itens.filter((l) => l.tipo === 'receita'), (l) => l.valor);
  const saidas = somarCampo(itens.filter((l) => l.tipo === 'despesa'), (l) => l.valor);

  const fecharFormulario = () => {
    setEditando(null);
    aoEditar();
    // Depois que o formulário desmonta; se o item saiu da linha, o foco fica no diálogo.
    setTimeout(() => { if (botaoEditar.current?.isConnected) botaoEditar.current.focus(); }, 50);
  };

  return (
    <Dialog open={linha !== null} onOpenChange={(a) => { if (!a) aoFechar(); }}>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
        onOpenAutoFocus={() => { quemAbriu.current = document.activeElement as HTMLElement | null; }}
        onCloseAutoFocus={(e) => { e.preventDefault(); quemAbriu.current?.focus(); }}
      >
        <DialogHeader>
          <DialogTitle>{linha?.rotulo}</DialogTitle>
          <DialogDescription>
            {nomeDoMes(competencia)} · {itens.length === 1 ? '1 lançamento' : `${itens.length} lançamentos`}
            {entradas !== 0 && ` · entradas ${formatarBRL(entradas)}`}
            {saidas !== 0 && ` · saídas ${formatarBRL(saidas)}`}
          </DialogDescription>
        </DialogHeader>
        {itens.length === 0 ? (
          <p className="text-sm">Nenhum lançamento nesta linha em {nomeDoMes(competencia)}.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {itens.map((l) => (
              <li key={`${l.tipo}-${l.id}`} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{l.descricao}</p>
                  <p className="text-sm text-muted-foreground">{formatarData(l.data)} · {situacao(l)}</p>
                </div>
                <span className={`whitespace-nowrap text-sm font-medium tabular-nums ${l.tipo === 'receita' ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                  <span className="sr-only">{l.tipo === 'receita' ? 'Entrada: ' : 'Saída: '}</span>
                  {l.tipo === 'receita' ? '+' : '−'}{formatarBRL(l.valor)}
                </span>
                <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Editar ${l.descricao}`} onClick={(e) => { botaoEditar.current = e.currentTarget; setEditando(l); }}>
                  <Pencil aria-hidden="true" className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {editando && (
          <LancamentoForm key={editando.id} aberto aoFechar={fecharFormulario} inicial={paraFormulario(editando)} />
        )}
      </DialogContent>
    </Dialog>
  );
}
