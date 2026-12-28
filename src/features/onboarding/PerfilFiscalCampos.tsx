// Perfil fiscal opcional no passo 2 da empresa. "Ainda não sei" não grava nada e esconde os demais campos.
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ANEXOS, ATIVIDADES, REGIMES, UFS } from '@/features/impostos/opcoesFiscais';
import type { AnexoSimples, AtividadeMei, Regime } from '@/shared/lib/fiscal';
import { Campo, ErroDoCampo } from './comuns';
import type { ErrosDoPasso, RespostasDoOnboarding } from './tipos';

/** O Select não aceita item com valor vazio. */
const NAO_SEI = 'nao_sei';

interface Props {
  respostas: RespostasDoOnboarding;
  mudar: (parte: Partial<RespostasDoOnboarding>) => void;
  erros: ErrosDoPasso;
}

function Escolha({ id, rotulo, valor, opcoes, erro, aoMudar }: {
  id: string; rotulo: string; valor: string; opcoes: [string, string][]; erro?: string; aoMudar: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">{rotulo}</Label>
      <Select value={valor} onValueChange={aoMudar}>
        <SelectTrigger id={id} className="h-11 sm:h-12" aria-invalid={!!erro} aria-describedby={erro ? `${id}-erro` : undefined}>
          <SelectValue placeholder="Escolha" />
        </SelectTrigger>
        <SelectContent>
          {opcoes.map(([v, r]) => <SelectItem key={v} value={v} className="min-h-11 sm:min-h-9">{r}</SelectItem>)}
        </SelectContent>
      </Select>
      <ErroDoCampo id={`${id}-erro`} erro={erro} />
    </div>
  );
}

export function PerfilFiscalCampos({ respostas, mudar, erros }: Props) {
  const fiscal = respostas.perfilFiscal;
  const mudarFiscal = (parte: Partial<typeof fiscal>) => mudar({ perfilFiscal: { ...fiscal, ...parte } });
  return (
    <fieldset className="space-y-4 rounded-xl border border-border/60 p-4">
      <legend className="px-1 text-sm font-semibold">Perfil fiscal (opcional)</legend>
      <Escolha
        id="regime"
        rotulo="Regime"
        valor={fiscal.regime || NAO_SEI}
        opcoes={[[NAO_SEI, 'Ainda não sei'], ...REGIMES]}
        // Anexo e atividade são de um regime só.
        aoMudar={(v) => mudarFiscal({ regime: v === NAO_SEI ? '' : (v as Regime), anexo: '', atividade: '' })}
      />
      {fiscal.regime === 'simples' && (
        <Escolha
          id="anexo" rotulo="Anexo do Simples" valor={fiscal.anexo} opcoes={ANEXOS} erro={erros.anexo}
          aoMudar={(v) => mudarFiscal({ anexo: v as AnexoSimples })}
        />
      )}
      {fiscal.regime === 'mei' && (
        <Escolha
          id="atividade" rotulo="Atividade" valor={fiscal.atividade} opcoes={ATIVIDADES} erro={erros.atividade}
          aoMudar={(v) => mudarFiscal({ atividade: v as AtividadeMei })}
        />
      )}
      {fiscal.regime && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Escolha id="uf" rotulo="UF" valor={fiscal.uf} opcoes={UFS.map((u) => [u, u])} aoMudar={(uf) => mudarFiscal({ uf })} />
          <Campo
            id="inicio" rotulo="Início da atividade" type="date" value={fiscal.inicio} erro={erros.inicio}
            onChange={(e) => mudarFiscal({ inicio: e.target.value })}
          />
        </div>
      )}
    </fieldset>
  );
}
