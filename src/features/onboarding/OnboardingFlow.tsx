// Onboarding em 3 passos: Seu perfil, Seu dinheiro hoje e Seu primeiro objetivo (a empresa tem só os dois primeiros).
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import financyLogoLight from '@/assets/financy-logo-light.png';
import financyLogoDark from '@/assets/financy-logo-new-dark.png';
import { useAssinatura } from '@/features/assinatura/useAssinatura';
import { useAuth } from '@/features/auth/useAuth';
import { useTheme } from '@/features/configuracoes/useTheme';
import { requestGeneralTour } from '@/features/onboarding/tour/ProductTour';
import { hojeISO } from '@/shared/lib/datas';
import { textoDoErro } from '@/shared/lib/erros';
import { savePhoneCorrection, validateAndNormalizePhone } from '@/shared/lib/evolutionPhoneValidation';
import { checkPhoneDuplicate } from '@/shared/lib/phoneValidation';
import type { CorpoDoOnboarding } from '@/shared/lib/rpcNovas';
import { PassoDinheiro } from './PassoDinheiro';
import { PassoObjetivo } from './PassoObjetivo';
import { PassoPerfil } from './PassoPerfil';
import {
  dadosParaRpc, passosDoTipo, primeiraFalha, RESPOSTAS_INICIAIS, tiposPermitidos,
  type ErrosDoPasso, type RespostasDoOnboarding,
} from './tipos';

interface OnboardingFlowProps {
  onComplete: (corpo: CorpoDoOnboarding) => Promise<void>;
}

// Rascunho do onboarding em localStorage para sobreviver a fechar/abrir a aba.
const DRAFT_KEY = 'financy-onboarding-draft';
const CELEBRATE_FLAG = 'financy-onboarding-celebrate';

interface Rascunho {
  versao: 2;
  passo: number;
  respostas: RespostasDoOnboarding;
}

/** Rascunhos do fluxo antigo (sem versão) são ignorados. */
function lerRascunho(): Rascunho | null {
  try {
    const rascunho = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Rascunho | null;
    return rascunho?.versao === 2 ? rascunho : null;
  } catch {
    return null;
  }
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({ onComplete }) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const { resolvedTheme } = useTheme();
  const financyLogo = resolvedTheme === 'dark' ? financyLogoDark : financyLogoLight;
  const { ativa, plano } = useAssinatura();
  const semAnimacao = useReducedMotion();
  const [rascunho] = useState(lerRascunho);
  const [passoSalvo, setPasso] = useState(rascunho?.passo ?? 1);
  const [salvas, setRespostas] = useState<RespostasDoOnboarding>({ ...RESPOSTAS_INICIAIS, ...rascunho?.respostas });
  const [erros, setErros] = useState<ErrosDoPasso>({});
  const [telefoneEmUso, setTelefoneEmUso] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  // Campo a focar quando a etapa para onde se voltou terminar de montar (a anterior sai antes, animada).
  const focoPendente = useRef<string | null>(null);

  // Com assinatura ativa, só os tipos que o plano permite (um rascunho de antes pode trazer o outro).
  const tipos = tiposPermitidos(ativa ? plano : null);
  const tipo = tipos.length === 1 ? tipos[0] : salvas.tipo;
  const respostas = { ...salvas, tipo };
  const totalDePassos = passosDoTipo(tipo).length;
  const passo = Math.min(passoSalvo, totalDePassos);

  // WhatsApp opcional: só o "+55" do campo vazio não conta.
  const telefone = respostas.whatsapp.length > 3 ? validateAndNormalizePhone(respostas.whatsapp) : null;
  const e164 = telefone?.isValid ? telefone.normalized! : '';
  const correcoes = telefone?.isValid ? telefone.corrections : [];

  useEffect(() => {
    try {
      const conteudo: Rascunho = { versao: 2, passo: passoSalvo, respostas: salvas };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(conteudo));
    } catch {
      /* storage cheio/desabilitado — ignorar */
    }
  }, [passoSalvo, salvas]);

  const mudar = (parte: Partial<RespostasDoOnboarding>) => {
    setRespostas((atuais) => ({ ...atuais, ...parte }));
    setErros({});
    if (parte.whatsapp !== undefined) setTelefoneEmUso(null);
  };

  const irPara = (novo: number) => {
    setErros({});
    setPasso(novo);
  };

  const focar = (id: string) => document.getElementById(id)?.focus();

  const focarAoMontar = (etapa: HTMLDivElement | null) => {
    const campo = focoPendente.current && etapa?.querySelector<HTMLElement>(`#${focoPendente.current}`);
    if (!campo) return;
    focoPendente.current = null;
    campo.focus();
  };

  const telefoneJaUsado = async () => {
    const { isDuplicate, error } = await checkPhoneDuplicate(e164);
    if (error) {
      toast({ title: 'Erro', description: error, variant: 'destructive' });
      return true;
    }
    if (isDuplicate) {
      setTelefoneEmUso('Este número já está cadastrado em outra conta');
      focar('whatsapp');
    }
    return isDuplicate;
  };

  const concluir = async () => {
    // Sinalizar para o layout disparar os confetes APÓS a página atualizar.
    try { sessionStorage.setItem(CELEBRATE_FLAG, '1'); } catch { /* ignore */ }

    await onComplete(dadosParaRpc(respostas, { hoje: hojeISO(), whatsapp: e164 }));

    if (user && correcoes.length > 0) {
      await savePhoneCorrection(user.id, respostas.whatsapp, e164, correcoes, 'onboarding');
    }
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }

    requestGeneralTour();
    const nome = (respostas.tipo === 'business' ? respostas.nomeEmpresa : respostas.nomePreferido).trim();
    toast({ title: '🎉 Bem-vindo ao Financy!', description: `Olá, ${nome}! Vamos começar.` });
  };

  const enviar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    // Antes de concluir, todas as etapas são conferidas de novo (o rascunho pode ter vindo direto para a última).
    const passos = passo < totalDePassos ? [passo] : passosDoTipo(tipo);
    const falha = primeiraFalha(passos, respostas, telefone?.isValid !== false);
    if (falha && falha.passo !== passo) {
      focoPendente.current = falha.campo;
      setPasso(falha.passo);
    }
    setErros(falha?.erros ?? {});
    if (falha) return falha.passo === passo ? focar(falha.campo) : undefined;

    setSalvando(true);
    try {
      if (passo === 1 && e164 && (await telefoneJaUsado())) return;
      if (passo < totalDePassos) return irPara(passo + 1);
      await concluir();
    } catch (error) {
      console.error('Erro ao completar onboarding:', error);
      const mensagem = textoDoErro(error, 'Houve um erro ao salvar. Tente novamente.');
      // O banco é quem garante o telefone único: volta ao passo do campo.
      if (mensagem.includes('telefone já está cadastrado')) {
        setTelefoneEmUso(mensagem);
        irPara(1);
      }
      toast({ title: 'Erro', description: mensagem, variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-background via-background to-primary/5 flex flex-col">
      {/* Top bar com logo + progresso */}
      <header className="w-full px-4 sm:px-6 pt-5 pb-3 max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-3">
          <img src={financyLogo} alt="Financy" className="h-8 sm:h-10 object-contain" />
          <span aria-live="polite" className="text-xs sm:text-sm font-medium text-muted-foreground">
            Etapa {passo} de {totalDePassos}
          </span>
        </div>
        <Progress value={(passo / totalDePassos) * 100} aria-label="Progresso do cadastro" className="h-1.5" />
      </header>

      <main className="flex-1 w-full px-4 sm:px-6 py-4 sm:py-8 max-w-3xl mx-auto">
        <Card className="border-border/60 shadow-lg rounded-2xl overflow-visible">
          <CardContent className="p-5 sm:p-8 md:p-10 overflow-visible">
            <form onSubmit={enviar} noValidate>
              <AnimatePresence mode="wait">
                <motion.div
                  key={passo}
                  ref={focarAoMontar}
                  initial={semAnimacao ? false : { opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={semAnimacao ? undefined : { opacity: 0, x: -24 }}
                  transition={{ duration: semAnimacao ? 0 : 0.25 }}
                >
                  {passo === 1 && (
                    <PassoPerfil
                      respostas={respostas}
                      mudar={mudar}
                      erros={erros}
                      tipos={tipos}
                      erroDoTelefone={telefoneEmUso ?? undefined}
                    />
                  )}
                  {passo === 2 && <PassoDinheiro respostas={respostas} mudar={mudar} erros={erros} />}
                  {passo === 3 && <PassoObjetivo respostas={respostas} mudar={mudar} erros={erros} />}
                </motion.div>
              </AnimatePresence>

              <div className="flex items-center justify-between gap-3 pt-6 mt-6 sm:pt-8 sm:mt-8 border-t border-border/60">
                {passo > 1 && (
                  <Button type="button" variant="ghost" onClick={() => irPara(passo - 1)} disabled={salvando} className="h-11 px-3 sm:px-5">
                    <ChevronLeft className="w-4 h-4 mr-1" />
                    Voltar
                  </Button>
                )}
                <Button type="submit" disabled={salvando} className="h-11 ml-auto min-w-[160px] sm:min-w-[180px]">
                  {passo < totalDePassos ? 'Continuar' : salvando ? 'Finalizando...' : 'Começar a usar'}
                  {passo < totalDePassos && <ChevronRight className="w-4 h-4 ml-1" />}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground mt-4 sm:mt-6 px-4">
          Suas informações são criptografadas e usadas apenas para personalizar sua experiência.
        </p>
      </main>
    </div>
  );
};
