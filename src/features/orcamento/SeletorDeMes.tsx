import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { somarMeses } from '@/shared/lib/datas';
import { nomeDoMes } from './apresentacao';

export function SeletorDeMes({ mes, aoMudar }: { mes: string; aoMudar: (mes: string) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 sm:justify-end">
      <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Mês anterior" onClick={() => aoMudar(somarMeses(mes, -1))}>
        <ChevronLeft aria-hidden="true" className="h-4 w-4" />
      </Button>
      <p className="min-w-44 text-center font-medium" aria-live="polite">{nomeDoMes(mes)}</p>
      <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Próximo mês" onClick={() => aoMudar(somarMeses(mes, 1))}>
        <ChevronRight aria-hidden="true" className="h-4 w-4" />
      </Button>
    </div>
  );
}
