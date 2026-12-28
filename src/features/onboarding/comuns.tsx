// Peças comuns aos três passos: título que recebe o foco, erro ligado ao campo e campo de texto com rótulo.
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** h1 do passo: recebe o foco quando o passo aparece, para o leitor de tela anunciar a mudança. */
export function TituloDoPasso({ icone, titulo, descricao }: { icone: ReactNode; titulo: string; descricao: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="text-center space-y-2">
      <div aria-hidden className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-primary/10 mb-1 text-primary">
        {icone}
      </div>
      <h1 ref={ref} tabIndex={-1} className="font-display text-xl sm:text-2xl font-semibold tracking-tight focus:outline-none">
        {titulo}
      </h1>
      <p className="text-sm text-muted-foreground max-w-md mx-auto">{descricao}</p>
    </div>
  );
}

export function ErroDoCampo({ id, erro }: { id: string; erro?: string }) {
  if (!erro) return null;
  return <p id={id} className="text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>;
}

type CampoProps = ComponentProps<typeof Input> & { id: string; rotulo: ReactNode; erro?: string; ajuda?: string };

export function Campo({ id, rotulo, erro, ajuda, ...props }: CampoProps) {
  const descricao = [erro && `${id}-erro`, ajuda && `${id}-ajuda`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">{rotulo}</Label>
      <Input id={id} className="h-11 sm:h-12" aria-invalid={!!erro} aria-describedby={descricao} {...props} />
      {ajuda && <p id={`${id}-ajuda`} className="text-xs text-muted-foreground">{ajuda}</p>}
      <ErroDoCampo id={`${id}-erro`} erro={erro} />
    </div>
  );
}
