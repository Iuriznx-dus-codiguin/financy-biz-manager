// Filtros da tela de Lançamentos (o estado fica na URL; ver filtro.ts).
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TODO_PERIODO } from '@/features/financeiro/modelo';
import { fimDoMes, hojeISO, somarMeses } from '@/shared/lib/datas';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';
import type { FiltroLancamentos } from './filtro';

const TODOS = 'todos';
const CAMPO = 'h-11 sm:h-10';

export interface OpcaoCategoria { valor: string; rotulo: string }

interface Props {
  filtro: FiltroLancamentos;
  aoMudar: (f: FiltroLancamentos) => void;
  contas: ContaFinanceira[];
  categorias: OpcaoCategoria[];
  rotuloReceitas: string;
  rotuloDespesas: string;
  /** Atalhos "A receber" e "A pagar" (empresarial). */
  comAtalhos?: boolean;
}

const ATALHOS = [['receita', 'A receber'], ['despesa', 'A pagar']] as const;

export function FiltrosLancamentos({ filtro, aoMudar, contas, categorias, rotuloReceitas, rotuloDespesas, comAtalhos }: Props) {
  // O texto da busca sobe para a URL com um pequeno atraso, para não regravar a cada tecla.
  const [busca, setBusca] = useState(filtro.busca ?? '');
  useEffect(() => { setBusca(filtro.busca ?? ''); }, [filtro.busca]);
  useEffect(() => {
    if (busca === (filtro.busca ?? '')) return;
    const t = setTimeout(() => aoMudar({ ...filtro, busca: busca.trim() ? busca : undefined }), 300);
    return () => clearTimeout(t);
  }, [busca, filtro, aoMudar]);

  const mes = filtro.inicio.slice(0, 7);
  const irPara = (novoMes: string) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(novoMes)) return;
    const inicio = `${novoMes}-01`;
    aoMudar({ ...filtro, todoPeriodo: undefined, inicio, fim: fimDoMes(inicio) });
  };
  const mover = (n: number) => irPara(somarMeses(filtro.inicio, n, 1).slice(0, 7));
  const mudar = (parcial: Partial<FiltroLancamentos>) => aoMudar({ ...filtro, ...parcial });
  const valorOuTodos = (v?: string) => v ?? TODOS;
  const deTodos = (v: string) => (v === TODOS ? undefined : v);

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" role="search" aria-label="Filtros de lançamentos">
      {comAtalhos && (
        <div role="group" aria-label="Atalhos" className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 sm:col-span-2 sm:flex lg:col-span-3">
          {ATALHOS.map(([tipo, rotulo]) => {
            const ativo = !!filtro.todoPeriodo && filtro.tipo === tipo && filtro.situacao === 'pendente';
            return (
              <Button key={tipo} type="button" variant={ativo ? 'default' : 'outline'} aria-pressed={ativo} className={CAMPO}
                // Começa sem os outros filtros, para nenhuma conta ficar escondida.
                onClick={() => aoMudar({ ...TODO_PERIODO, todoPeriodo: true, tipo, situacao: 'pendente' })}>
                {rotulo}
              </Button>
            );
          })}
        </div>
      )}

      {filtro.todoPeriodo ? (
        // Aberto por um alerta ou pelo "Ver todas" do Início: sem limite de mês, com volta para o mês atual.
        <div role="group" aria-labelledby="filtro-periodo" className="space-y-2">
          {/* span (inline, como o Label dos outros campos) para o título ficar na mesma altura. */}
          <span id="filtro-periodo" className="text-sm font-medium leading-none">Período</span>
          <div className="flex gap-2">
            <p className="flex h-11 min-w-0 flex-1 items-center rounded-md border bg-muted/40 px-3 text-sm sm:h-10">
              Todo o período
            </p>
            <Button type="button" variant="outline" className="h-11 shrink-0 sm:h-10" onClick={() => irPara(hojeISO().slice(0, 7))}>
              Ver por mês
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="filtro-mes">Mês</Label>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 sm:h-10 sm:w-10" aria-label="Mês anterior" onClick={() => mover(-1)}>
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </Button>
            <Input id="filtro-mes" type="month" className={CAMPO} value={mes} onChange={(e) => irPara(e.target.value)} />
            <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 sm:h-10 sm:w-10" aria-label="Próximo mês" onClick={() => mover(1)}>
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="filtro-tipo">Tipo</Label>
        <Select value={valorOuTodos(filtro.tipo)} onValueChange={(v) => mudar({ tipo: deTodos(v) as FiltroLancamentos['tipo'] })}>
          <SelectTrigger id="filtro-tipo" className={CAMPO}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos</SelectItem>
            <SelectItem value="receita">{rotuloReceitas}</SelectItem>
            <SelectItem value="despesa">{rotuloDespesas}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="filtro-situacao">Situação</Label>
        <Select value={valorOuTodos(filtro.situacao)} onValueChange={(v) => mudar({ situacao: deTodos(v) as FiltroLancamentos['situacao'] })}>
          <SelectTrigger id="filtro-situacao" className={CAMPO}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todas</SelectItem>
            <SelectItem value="paga">Pagas ou recebidas</SelectItem>
            <SelectItem value="pendente">Pendentes</SelectItem>
            <SelectItem value="vencida">Vencidas</SelectItem>
            <SelectItem value="proximos_3_dias">Vencem em 3 dias</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="filtro-conta">Conta</Label>
        <Select value={valorOuTodos(filtro.contaId)} onValueChange={(v) => mudar({ contaId: deTodos(v) })}>
          <SelectTrigger id="filtro-conta" className={CAMPO}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todas as contas</SelectItem>
            {contas.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="filtro-categoria">Categoria</Label>
        <Select value={valorOuTodos(filtro.categoria)} onValueChange={(v) => mudar({ categoria: deTodos(v) })}>
          <SelectTrigger id="filtro-categoria" className={CAMPO}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todas as categorias</SelectItem>
            {categorias.map((c) => <SelectItem key={c.valor} value={c.valor}>{c.rotulo}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="filtro-busca">Buscar</Label>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="filtro-busca" type="search" className={`${CAMPO} pl-9`} placeholder="Descrição, categoria ou nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>
    </div>
  );
}
