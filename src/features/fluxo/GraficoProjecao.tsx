// Saldo previsto dia a dia. Apoio visual (aria-hidden): o aviso e a tabela semanal trazem os mesmos números.
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatarData } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import type { DiaProjecao } from '@/shared/lib/fluxoCaixa';

const EIXO = { fontSize: 12, fill: 'hsl(var(--muted-foreground))' };
const reaisCurtos = (valor: number) => new Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(valor);
const diaCurto = (data: string) => formatarData(data).slice(0, 5);

export function GraficoProjecao({ dias, altura = 260 }: { dias: DiaProjecao[]; altura?: number }) {
  return (
    <div aria-hidden="true">
      <ResponsiveContainer width="100%" height={altura}>
        <LineChart data={dias} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="data" tickFormatter={diaCurto} tick={EIXO} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis width={56} tickFormatter={reaisCurtos} tick={EIXO} axisLine={false} tickLine={false} />
          <Tooltip
            formatter={(valor: number | string) => formatarBRL(Number(valor))}
            labelFormatter={(data) => formatarData(String(data))}
            contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8 }}
            labelStyle={{ color: 'hsl(var(--popover-foreground))' }}
            itemStyle={{ color: 'hsl(var(--popover-foreground))' }}
          />
          <ReferenceLine y={0} stroke="currentColor" className="text-red-600 dark:text-red-400" strokeDasharray="4 4" ifOverflow="extendDomain" />
          <Line type="stepAfter" dataKey="saldo" name="Saldo" stroke="hsl(var(--foreground))" strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
