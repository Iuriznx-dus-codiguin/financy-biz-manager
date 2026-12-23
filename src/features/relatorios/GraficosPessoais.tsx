// Gráficos dos relatórios pessoais. São um apoio visual (aria-hidden): os mesmos números estão na lista e na tabela.
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dataLocal } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import type { MesEvolucao } from '@/shared/lib/relatorios';

// Verde para entrada e vermelho para saída. Os tons diferem também em luminosidade, para quem não distingue as cores.
const COR_ENTRADA = 'text-green-600 dark:text-green-500';
const COR_GASTO = 'text-red-700 dark:text-red-600';

const EIXO = { fontSize: 12, fill: 'hsl(var(--muted-foreground))' };
const DICA = {
  formatter: (valor: number | string) => formatarBRL(Number(valor)),
  contentStyle: { background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8 },
  labelStyle: { color: 'hsl(var(--popover-foreground))' },
  itemStyle: { color: 'hsl(var(--popover-foreground))' },
  cursor: { fill: 'hsl(var(--muted))', opacity: 0.5 },
};
const reaisCurtos = (valor: number) => new Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(valor);
const mesCurto = (mes: string) => new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(dataLocal(mes)).replace('.', '');

export function GraficoDeGastos({ dados }: { dados: { nome: string; valor: number }[] }) {
  return (
    <div aria-hidden="true">
      <ResponsiveContainer width="100%" height={dados.length * 36 + 32}>
        <BarChart data={dados} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid horizontal={false} stroke="hsl(var(--border))" />
          <XAxis type="number" tick={EIXO} tickFormatter={reaisCurtos} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="nome" width={112} tick={EIXO} axisLine={false} tickLine={false} interval={0} />
          <Tooltip {...DICA} />
          <Bar dataKey="valor" name="Gasto" fill="currentColor" className={COR_GASTO} barSize={18} radius={[0, 4, 4, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GraficoDeEvolucao({ dados }: { dados: MesEvolucao[] }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <li className="flex items-center gap-2"><span className={`h-3 w-3 rounded-sm bg-current ${COR_ENTRADA}`} />Entradas</li>
        <li className="flex items-center gap-2"><span className={`h-3 w-3 rounded-sm bg-current ${COR_GASTO}`} />Gastos</li>
        <li className="flex items-center gap-2"><span className="h-0.5 w-4 bg-foreground" />Sobrou</li>
      </ul>
      <ResponsiveContainer width="100%" height={260}>
        <ComposedChart data={dados} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="mes" tickFormatter={mesCurto} tick={EIXO} axisLine={false} tickLine={false} />
          <YAxis width={56} tickFormatter={reaisCurtos} tick={EIXO} axisLine={false} tickLine={false} />
          <Tooltip {...DICA} labelFormatter={(mes) => mesCurto(String(mes))} />
          <Bar dataKey="receitas" name="Entradas" fill="currentColor" className={COR_ENTRADA} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="despesas" name="Gastos" fill="currentColor" className={COR_GASTO} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Line dataKey="resultado" name="Sobrou" stroke="hsl(var(--foreground))" strokeWidth={2} dot={{ r: 4, fill: 'hsl(var(--foreground))' }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
