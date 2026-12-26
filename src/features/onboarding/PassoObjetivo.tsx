// Passo 3, "Seu primeiro objetivo" (só no perfil pessoal; em branco = pular).
import { Target } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Campo, TituloDoPasso } from './comuns';
import { PRAZOS_DO_OBJETIVO, type ErrosDoPasso, type PrazoDoObjetivo, type RespostasDoOnboarding } from './tipos';

interface Props {
  respostas: RespostasDoOnboarding;
  mudar: (parte: Partial<RespostasDoOnboarding>) => void;
  erros: ErrosDoPasso;
}

export function PassoObjetivo({ respostas, mudar, erros }: Props) {
  const { objetivo } = respostas;
  const mudarObjetivo = (parte: Partial<typeof objetivo>) => mudar({ objetivo: { ...objetivo, ...parte } });
  return (
    <div className="space-y-5 sm:space-y-6">
      <TituloDoPasso icone={<Target className="w-6 h-6" />} titulo="Seu primeiro objetivo" descricao="Opcional: deixe em branco para pular." />

      <div className="space-y-4 max-w-md mx-auto">
        <Campo
          id="objetivoTitulo"
          rotulo="Título"
          value={objetivo.titulo}
          onChange={(e) => mudarObjetivo({ titulo: e.target.value })}
          maxLength={200}
          placeholder="Ex.: Reserva de emergência"
          erro={erros.objetivoTitulo}
        />
        <Campo
          id="objetivoValor"
          rotulo="Valor (R$)"
          value={objetivo.valor}
          onChange={(e) => mudarObjetivo({ valor: e.target.value })}
          inputMode="decimal"
          placeholder="0,00"
          erro={erros.objetivoValor}
        />
        <div className="space-y-1.5">
          <Label htmlFor="objetivoPrazo" className="text-sm font-medium">Prazo</Label>
          <Select value={objetivo.prazo} onValueChange={(prazo) => mudarObjetivo({ prazo: prazo as PrazoDoObjetivo })}>
            <SelectTrigger id="objetivoPrazo" className="h-11 sm:h-12"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PRAZOS_DO_OBJETIVO.map((p) => <SelectItem key={p.valor} value={p.valor}>{p.rotulo}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
