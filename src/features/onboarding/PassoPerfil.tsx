// Passo 1, "Seu perfil": tipo, nome, WhatsApp (opcional) e aceite dos termos.
import { Building, CheckCircle2, MessageCircle, User } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { BrazilianPhoneInput } from '@/components/ui/BrazilianPhoneInput';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { Campo, ErroDoCampo, TituloDoPasso } from './comuns';
import type { ErrosDoPasso, RespostasDoOnboarding, TipoDePerfil } from './tipos';

const CARTOES = {
  personal: { icone: User, titulo: 'Pessoal', descricao: 'Controle suas finanças do dia a dia' },
  business: { icone: Building, titulo: 'Empresa', descricao: 'Gerencie as finanças do seu negócio' },
} as const;

interface Props {
  respostas: RespostasDoOnboarding;
  mudar: (parte: Partial<RespostasDoOnboarding>) => void;
  erros: ErrosDoPasso;
  tipos: TipoDePerfil[];
  erroDoTelefone?: string;
  avisoDoTelefone?: string;
}

export function PassoPerfil({ respostas, mudar, erros, tipos, erroDoTelefone, avisoDoTelefone }: Props) {
  const empresa = respostas.tipo === 'business';
  return (
    <div className="space-y-5 sm:space-y-6">
      <TituloDoPasso icone={<User className="w-6 h-6" />} titulo="Seu perfil" descricao="Escolha o tipo de perfil e conte como te chamamos." />

      <fieldset aria-describedby={erros.tipo ? 'tipo-erro' : undefined} className="space-y-2">
        <legend className="sr-only">Tipo do perfil</legend>
        <div className={cn('grid grid-cols-1 gap-3 sm:gap-4', tipos.length > 1 && 'sm:grid-cols-2')}>
          {tipos.map((tipo, i) => {
            const { icone: Icone, titulo, descricao } = CARTOES[tipo];
            const ativo = respostas.tipo === tipo;
            return (
              <button
                key={tipo}
                id={i === 0 ? 'tipo' : undefined}
                type="button"
                aria-pressed={ativo}
                onClick={() => mudar({ tipo })}
                className={cn(
                  'relative flex items-start gap-3 text-left p-4 sm:p-5 rounded-xl border-2 transition-colors',
                  ativo ? 'border-primary bg-primary/5 shadow-md' : 'border-border hover:border-primary/40 hover:bg-muted/40',
                )}
              >
                <span aria-hidden className={cn('flex items-center justify-center w-11 h-11 rounded-xl shrink-0',
                  ativo ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
                  <Icone className="w-6 h-6" />
                </span>
                <span className="flex-1 min-w-0 pr-5">
                  <span className="block font-semibold text-base sm:text-lg">{titulo}</span>
                  <span className="block text-xs sm:text-sm text-muted-foreground mt-0.5">{descricao}</span>
                </span>
                {ativo && <CheckCircle2 aria-hidden className="absolute top-3 right-3 w-5 h-5 text-primary" />}
              </button>
            );
          })}
        </div>
        <ErroDoCampo id="tipo-erro" erro={erros.tipo} />
      </fieldset>

      <div className="space-y-4 max-w-md mx-auto">
        <Campo
          id="nome"
          rotulo={empresa ? 'Nome da empresa' : 'Como devemos te chamar?'}
          value={empresa ? respostas.nomeEmpresa : respostas.nomePreferido}
          onChange={(e) => mudar(empresa ? { nomeEmpresa: e.target.value } : { nomePreferido: e.target.value })}
          placeholder={empresa ? 'Ex.: Minha Empresa LTDA' : 'Seu nome preferido'}
          maxLength={120}
          autoComplete={empresa ? 'organization' : 'given-name'}
          required
          erro={erros.nome}
        />

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="whatsapp" className="text-sm font-medium flex items-center gap-2">
              <MessageCircle aria-hidden className="w-4 h-4 text-success" />
              WhatsApp
            </Label>
            <Badge variant="secondary" className="text-[10px] h-5">Opcional</Badge>
          </div>
          <BrazilianPhoneInput
            id="whatsapp"
            className="[&_input]:h-11 sm:[&_input]:h-12"
            value={respostas.whatsapp}
            onChange={(whatsapp) => mudar({ whatsapp })}
            placeholder="Digite seu número (opcional)"
            error={erroDoTelefone}
            showValidationFeedback={respostas.whatsapp.length > 3}
          />
          {avisoDoTelefone && (
            <p className="whitespace-pre-line text-xs text-warning bg-warning/10 border border-warning/20 rounded-md p-2">
              {avisoDoTelefone}
            </p>
          )}
          <p className="text-xs text-muted-foreground">Receba insights e alertas via WhatsApp. Você pode adicionar depois.</p>
        </div>

        <div className="space-y-1.5">
          <div className="rounded-xl border border-border/50 bg-muted/40 p-4 text-sm space-y-2 text-muted-foreground max-h-40 overflow-y-auto" tabIndex={0} role="region" aria-label="Resumo dos termos">
            <p><span aria-hidden>🔐 </span><strong className="text-foreground">Privacidade:</strong> Seus dados financeiros são criptografados e nunca compartilhados.</p>
            <p><span aria-hidden>🛡️ </span><strong className="text-foreground">Segurança:</strong> Seguimos as melhores práticas para proteger suas informações.</p>
            <p><span aria-hidden>🤖 </span><strong className="text-foreground">IA personalizada:</strong> Usamos seus dados apenas para gerar insights para você.</p>
            <p><span aria-hidden>✋ </span><strong className="text-foreground">Controle:</strong> Você pode exportar ou excluir seus dados a qualquer momento.</p>
          </div>
          <Label htmlFor="termos" className="flex min-h-11 items-center gap-3 cursor-pointer text-sm font-normal leading-relaxed">
            <Checkbox
              id="termos"
              checked={respostas.aceitouTermos}
              onCheckedChange={(marcado) => mudar({ aceitouTermos: marcado === true })}
              aria-invalid={!!erros.termos}
              aria-describedby={erros.termos ? 'termos-erro' : undefined}
              aria-required
            />
            <span><strong>Li e aceito</strong> os termos de uso da Financy e a Política de Privacidade.</span>
          </Label>
          <ErroDoCampo id="termos-erro" erro={erros.termos} />
        </div>
      </div>
    </div>
  );
}
