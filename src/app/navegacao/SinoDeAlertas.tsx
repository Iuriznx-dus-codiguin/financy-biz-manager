// Sino de alertas (spec §9.3): os mesmos alertas do Início, na barra do celular e no canto do conteúdo no desktop.
import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ListaDeAlertas } from '@/features/inicio/ListaDeAlertas';
import { useAlertas } from '@/features/inicio/useAlertas';

const rotuloDaContagem = (n: number) => (n === 0 ? 'Sem alertas' : `${n} ${n === 1 ? 'alerta' : 'alertas'}`);

export function SinoDeAlertas({ className }: { className?: string }) {
  const { alertas, carregando, erro } = useAlertas();
  const [aberto, setAberto] = useState(false);
  const [anuncio, setAnuncio] = useState('');
  const total = alertas.length;
  const contagem = carregando || erro ? null : total;
  const anterior = useRef<number | null>(null);

  // Só anuncia mudança: a primeira contagem carregada já está no nome do botão.
  useEffect(() => {
    if (contagem === null) return;
    if (anterior.current !== null && anterior.current !== contagem) setAnuncio(rotuloDaContagem(contagem));
    anterior.current = contagem;
  }, [contagem]);

  const nome = carregando ? 'Carregando alertas' : erro ? 'Alertas indisponíveis' : rotuloDaContagem(total);

  return (
    <div className={className}>
      <Popover open={aberto} onOpenChange={setAberto}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="relative h-11 w-11" aria-label={nome}>
            <Bell aria-hidden="true" className="h-5 w-5" />
            {contagem !== null && contagem > 0 && (
              <span
                aria-hidden="true"
                className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-bold leading-none text-background"
              >
                {contagem}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label="Alertas"
          className="max-h-[70vh] w-80 max-w-[calc(100vw-1.5rem)] space-y-3 overflow-y-auto motion-reduce:animate-none"
        >
          <h2 className="font-display text-base font-semibold">Alertas</h2>
          {carregando ? (
            <p className="text-sm text-muted-foreground">Carregando...</p>
          ) : erro ? (
            <p className="text-sm text-muted-foreground">Não foi possível carregar os alertas.</p>
          ) : total === 0 ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-green-700 dark:text-green-400" />
              Tudo em dia
            </p>
          ) : (
            <ListaDeAlertas alertas={alertas} aoEscolher={() => setAberto(false)} />
          )}
        </PopoverContent>
      </Popover>
      <p className="sr-only" aria-live="polite">{anuncio}</p>
    </div>
  );
}
