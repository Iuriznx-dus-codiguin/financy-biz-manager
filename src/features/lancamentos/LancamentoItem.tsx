// Uma linha da lista de lançamentos: valor com sinal (texto + ícone), selos de situação e ações.
import { Check, Clock, HandCoins, MessageCircle, MoreVertical, TrendingDown, TrendingUp, Undo2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { Lancamento } from '@/features/financeiro/modelo';
import { formatarBRL } from '@/shared/lib/dinheiro';

const SELO = 'gap-1 whitespace-nowrap font-medium';

export interface LancamentoItemProps {
  lancamento: Lancamento;
  hoje: string;
  nomeCategoria: string;
  nomeConta: string | null;
  /** Está numa conta de cartão: compra no cartão é sempre paga (spec §5.3), então não volta para pendente. */
  noCartao: boolean;
  naoClassificada: boolean;
  rotuloTipo: string;
  aoMarcarComoPago: () => void;
  aoVoltarParaPendente: () => void;
  aoEditar: () => void;
  aoExcluir: () => void;
}

export function LancamentoItem({
  lancamento: l, hoje, nomeCategoria, nomeConta, noCartao, naoClassificada, rotuloTipo,
  aoMarcarComoPago, aoVoltarParaPendente, aoEditar, aoExcluir,
}: LancamentoItemProps) {
  const receita = l.tipo === 'receita';
  const pendente = l.status === 'pendente';
  const vencida = pendente && l.data < hoje;
  const Icone = receita ? TrendingUp : TrendingDown;

  return (
    <li className="space-y-2 p-3 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <Icone aria-hidden="true" className={cn('mt-0.5 h-5 w-5 shrink-0', receita ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400')} />
          <div className="min-w-0">
            <p className="break-words font-medium">{l.descricao}</p>
            <p className="text-sm text-muted-foreground">
              {nomeCategoria}{nomeConta ? ` · ${nomeConta}` : ''}{l.contraparte ? ` · ${l.contraparte}` : ''}
            </p>
          </div>
        </div>
        <p className={cn('shrink-0 text-right font-semibold tabular-nums', receita ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400')}>
          <span className="sr-only">{rotuloTipo}: </span>
          {receita ? '+' : '−'} {formatarBRL(l.valor)}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 pl-8">
        {vencida && (
          <Badge variant="outline" className={cn(SELO, 'border-red-600 text-red-700 dark:border-red-400 dark:text-red-300')}>
            <Clock aria-hidden="true" className="h-3 w-3" />Vencida
          </Badge>
        )}
        {pendente && !vencida && (
          <Badge variant="outline" className={cn(SELO, 'border-amber-700 text-amber-800 dark:border-amber-400 dark:text-amber-300')}>
            <Clock aria-hidden="true" className="h-3 w-3" />Pendente
          </Badge>
        )}
        {l.origem === 'whatsapp' && (
          <Badge variant="outline" className={SELO}><MessageCircle aria-hidden="true" className="h-3 w-3" />via WhatsApp</Badge>
        )}
        {l.vinculoId && (
          <Badge variant="outline" className={SELO}><HandCoins aria-hidden="true" className="h-3 w-3" />Retirada</Badge>
        )}
        {l.parcela && (
          <Badge variant="outline" className={cn(SELO, 'tabular-nums')}>
            <span aria-hidden="true">{l.parcela.numero}/{l.parcela.total}</span>
            <span className="sr-only">Parcela {l.parcela.numero} de {l.parcela.total}</span>
          </Badge>
        )}
        {naoClassificada && (
          <Badge variant="outline" className={cn(SELO, 'border-amber-700 text-amber-800 dark:border-amber-400 dark:text-amber-300')}>Não classificado</Badge>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 pl-8">
        {pendente && (
          <Button variant="outline" className="h-11 sm:h-9" onClick={aoMarcarComoPago}>
            <Check aria-hidden="true" className="mr-2 h-4 w-4" />
            {receita ? 'Marcar como recebido' : 'Marcar como pago'}
            <span className="sr-only">: {l.descricao}</span>
          </Button>
        )}
        {naoClassificada && (
          <Button variant="outline" className="h-11 sm:h-9" onClick={aoEditar}>
            Reclassificar<span className="sr-only">: {l.descricao}</span>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-9 sm:w-9" aria-label={`Mais ações: ${l.descricao}`}>
              <MoreVertical aria-hidden="true" className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem className="min-h-11 sm:min-h-0" onSelect={aoEditar}>Editar</DropdownMenuItem>
            {!pendente && !noCartao && (
              <DropdownMenuItem className="min-h-11 sm:min-h-0" onSelect={aoVoltarParaPendente}>
                <Undo2 aria-hidden="true" className="mr-2 h-4 w-4" />Voltar para pendente
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-11 text-red-600 focus:text-red-600 dark:text-red-400 sm:min-h-0" onSelect={aoExcluir}>Excluir</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
