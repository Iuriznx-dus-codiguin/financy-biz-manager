// Lançamento rápido: o usuário digita uma frase ("almoço 35 no pix") ou fotografa um comprovante, a IA monta um
// rascunho e o LancamentoForm abre preenchido para confirmar. Nada é salvo antes da confirmação.
import { useId, useRef, useState, type FormEvent } from 'react';
import { Camera, Loader2, Plus, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { supabase } from '@/integrations/supabase/client';
import { erroDaFunction } from '@/shared/lib/erros';
import { LIMITE_TEXTO, type RascunhoLancamento } from '@/shared/lib/rascunho';
import { LancamentoForm } from './LancamentoForm';
import { reduzirImagem } from './imagem';
import { inicialDeFallback, rascunhoParaFormulario, type InicialDoFormulario } from './rascunhoParaFormulario';

const AVISO_FALLBACK = 'Não foi possível interpretar agora. Preencha o lançamento manualmente.';
/** Falhas da IA ou de capacidade: o usuário segue com o formulário manual. */
const CODIGOS_DE_FALLBACK = new Set(['LIMITE_ATINGIDO', 'LIMITE_INDISPONIVEL', 'CONFIGURACAO_AUSENTE']);

function devePreencherManualmente(status: number | null, codigo: string | null): boolean {
  if (status === null || status === 429 || status >= 500) return true;
  return codigo !== null && (codigo.startsWith('IA_') || CODIGOS_DE_FALLBACK.has(codigo));
}

export interface LancamentoRapidoProps {
  variante: 'barra' | 'flutuante';
  /** Só na variante flutuante: deixa quem renderiza abrir e fechar a folha (o "+" da barra inferior no celular). */
  aberto?: boolean;
  onAbertoChange?: (aberto: boolean) => void;
  /** Só na variante flutuante: `false` esconde o botão "+ Lançar" (a folha segue abrindo por `aberto`). */
  gatilho?: boolean;
  /** Só na variante flutuante: chamado quando a folha termina de fechar, para devolver o foco. */
  onCloseAutoFocus?: (evento: Event) => void;
}

export function LancamentoRapido({ variante, aberto, onAbertoChange, gatilho = true, onCloseAutoFocus }: LancamentoRapidoProps) {
  const { currentDashboard } = useDashboard();
  const [inicial, setInicial] = useState<InicialDoFormulario | null>(null);
  const [aviso, setAviso] = useState('');
  const [sheetInterno, setSheetInterno] = useState(false);
  const sheetAberto = aberto ?? sheetInterno;
  const setSheetAberto = onAbertoChange ?? setSheetInterno;

  const interpretar = async (texto: string, foto: File | null): Promise<string | null> => {
    if (!currentDashboard) return 'Nenhum perfil selecionado.';
    setAviso('');
    let imagem: string | undefined;
    if (foto) {
      try {
        imagem = await reduzirImagem(foto);
      } catch {
        // Foto ilegível (ex.: HEIC no Chrome): avisa na barra, mantém o texto e não abre o formulário.
        return 'Não foi possível ler esta foto. Use uma imagem JPEG ou PNG, ou remova a foto e tente de novo.';
      }
    }
    try {
      const { data, error } = await supabase.functions.invoke('interpretar-lancamento', {
        body: { dashboard_id: currentDashboard.id, texto: texto || undefined, imagem },
      });
      if (error) {
        const { mensagem, codigo, status } = await erroDaFunction(error, AVISO_FALLBACK);
        if (!devePreencherManualmente(status, codigo)) return mensagem;
        setAviso(AVISO_FALLBACK);
        setInicial(inicialDeFallback(texto));
      } else {
        setInicial(rascunhoParaFormulario((data as { rascunho: RascunhoLancamento }).rascunho));
      }
    } catch {
      // Falha de rede: o texto digitado ainda vale.
      setAviso(AVISO_FALLBACK);
      setInicial(inicialDeFallback(texto));
    }
    setSheetAberto(false);
    return null;
  };

  const formulario = (
    <LancamentoForm
      key={inicial ? JSON.stringify(inicial) : 'fechado'}
      aberto={inicial !== null}
      aoFechar={() => { setInicial(null); setAviso(''); }}
      inicial={inicial ?? undefined}
    />
  );
  const regiaoDeAviso = (
    <p aria-live="polite" role="status" className={aviso ? 'text-xs text-muted-foreground' : 'sr-only'}>{aviso}</p>
  );

  if (variante === 'barra') {
    return (
      <div className="space-y-1">
        <BarraDeEntrada aoEnviar={interpretar} />
        {regiaoDeAviso}
        {formulario}
      </div>
    );
  }

  return (
    <>
      <Sheet open={sheetAberto} onOpenChange={setSheetAberto}>
        {gatilho && (
          <SheetTrigger asChild>
            {/* Só no desktop (no celular o "+" fica na barra inferior); à esquerda do botão de suporte, que ocupa o canto. */}
            <Button data-tutorial="lancar-flutuante" className="fixed bottom-5 right-[5.5rem] z-40 hidden h-12 gap-2 rounded-full px-5 shadow-lg md:inline-flex">
              <Plus className="h-5 w-5" aria-hidden="true" />
              Lançar
            </Button>
          </SheetTrigger>
        )}
        <SheetContent side="bottom" className="rounded-t-xl" onCloseAutoFocus={onCloseAutoFocus}>
          <SheetHeader>
            <SheetTitle>Lançamento rápido</SheetTitle>
            <SheetDescription>Descreva em uma frase ou fotografe o comprovante.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 pb-2">
            <BarraDeEntrada aoEnviar={interpretar} />
          </div>
        </SheetContent>
      </Sheet>
      <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 max-w-[16rem] rounded-md bg-background/95 px-2 py-1 md:bottom-20 md:right-[5.5rem]">{regiaoDeAviso}</div>
      {formulario}
    </>
  );
}

function BarraDeEntrada({ aoEnviar }: { aoEnviar: (texto: string, foto: File | null) => Promise<string | null> }) {
  const id = useId();
  const arquivoRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLButtonElement>(null);
  const [texto, setTexto] = useState('');
  const [foto, setFoto] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const removerFoto = () => {
    setFoto(null);
    setErro(null);
    if (arquivoRef.current) arquivoRef.current.value = '';
    // O botão "Remover foto" some junto com a foto: o foco vai para o botão da câmera em vez de cair no corpo da página.
    cameraRef.current?.focus();
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    if (!texto.trim() && !foto) return setErro('Digite o lançamento ou escolha uma foto.');
    setErro(null);
    setEnviando(true);
    const mensagem = await aoEnviar(texto.trim(), foto);
    setEnviando(false);
    if (mensagem) return setErro(mensagem);
    setTexto('');
    setFoto(null);
    if (arquivoRef.current) arquivoRef.current.value = '';
  };

  return (
    <form onSubmit={enviar} className="space-y-2" noValidate>
      <Label htmlFor={`${id}-texto`} className="sr-only">Lançar: ex. almoço 35 no pix</Label>
      <div className="flex gap-2">
        <Input
          id={`${id}-texto`}
          className="h-11 flex-1 sm:h-10"
          placeholder="Lançar: ex. almoço 35 no pix"
          maxLength={LIMITE_TEXTO}
          value={texto}
          onChange={(e) => { setTexto(e.target.value); setErro(null); }}
          disabled={enviando}
          autoComplete="off"
        />
        <input
          ref={arquivoRef}
          id={`${id}-foto`}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-label="Foto do comprovante"
          onChange={(e) => { setFoto(e.target.files?.[0] ?? null); setErro(null); }}
        />
        <Button
          ref={cameraRef}
          type="button"
          variant="outline"
          className="h-11 w-11 shrink-0 p-0 sm:h-10 sm:w-10"
          onClick={() => arquivoRef.current?.click()}
          disabled={enviando}
          aria-label={foto ? `Foto anexada: ${foto.name}. Trocar foto` : 'Anexar foto do comprovante'}
        >
          <Camera className="h-5 w-5" aria-hidden="true" />
        </Button>
        <Button type="submit" className="h-11 shrink-0 gap-2 sm:h-10" disabled={enviando}>
          {enviando ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
          {enviando ? 'Interpretando…' : 'Enviar'}
        </Button>
      </div>
      {foto && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">Foto anexada: {foto.name}</span>
          <Button type="button" variant="ghost" className="h-11 shrink-0 gap-1 px-3 text-xs sm:h-10" onClick={removerFoto} disabled={enviando}>
            <X className="h-4 w-4" aria-hidden="true" />
            Remover foto
          </Button>
        </div>
      )}
      <p role="alert" className={erro ? 'text-sm text-destructive' : 'sr-only'}>{erro ?? ''}</p>
    </form>
  );
}
