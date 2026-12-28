import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import type { NivelOrcamento } from '@/shared/lib/orcamento';

// A cor nunca é o único sinal: o texto ao lado da barra diz o percentual e quanto falta ou passou.
const COR_DA_BARRA: Record<NivelOrcamento, string> = {
  ok: '[&>div]:bg-primary dark:[&>div]:bg-green-500',
  atencao: '[&>div]:bg-amber-700 dark:[&>div]:bg-amber-400',
  estourado: '[&>div]:bg-red-600 dark:[&>div]:bg-red-400',
};

interface Props { nome: string; percentual: number; nivel: NivelOrcamento; texto: string }

export function BarraDoOrcamento({ nome, percentual, nivel, texto }: Props) {
  const preenchido = Math.min(percentual, 100);
  return (
    <Progress
      value={preenchido}
      aria-label={nome}
      aria-valuenow={preenchido}
      aria-valuetext={texto}
      className={cn('h-2.5 motion-reduce:[&>div]:transition-none', COR_DA_BARRA[nivel])}
    />
  );
}
