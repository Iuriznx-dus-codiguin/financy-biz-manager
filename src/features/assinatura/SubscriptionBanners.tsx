import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Crown, AlertTriangle, CreditCard, CalendarClock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAssinatura } from '@/features/assinatura/useAssinatura';
import { Button } from '@/components/ui/button';

// Intl em vez de date-fns: o aviso está no shell, e date-fns engordaria o chunk principal.
const dataPorExtenso = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });

/**
 * Aviso para quem tem acesso: fica no fluxo da página (não cobre o cabeçalho) e pode ser fechado. Sem botão de ação,
 * o "fechar" cabe na linha do texto também no celular.
 */
const AvisoComAcesso: React.FC<{ texto: string; aoVer?: () => void; aoFechar: () => void }> = ({ texto, aoVer, aoFechar }) => (
  <div
    role="status"
    className={`mx-3 mt-3 flex gap-2 rounded-lg border border-l-4 border-l-orange-500 bg-card p-3 text-card-foreground shadow-sm sm:mx-4 lg:mx-6 ${
      aoVer ? 'flex-col sm:flex-row sm:items-center sm:justify-between' : 'flex-row items-center justify-between'
    }`}
  >
    <div className="flex min-w-0 items-start gap-3">
      <CalendarClock aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-orange-600 dark:text-orange-400" />
      <p className="text-sm font-medium">{texto}</p>
    </div>
    <div className="flex shrink-0 items-center justify-end gap-2">
      {aoVer && (
        <Button onClick={aoVer} size="sm" className="min-h-11 sm:min-h-9">
          Ver assinatura
        </Button>
      )}
      <Button variant="ghost" size="icon" onClick={aoFechar} aria-label="Fechar aviso" className="h-11 w-11 shrink-0 sm:h-9 sm:w-9">
        <X aria-hidden="true" className="h-4 w-4" />
      </Button>
    </div>
  </div>
);

export const SubscriptionBanners: React.FC = () => {
  const {
    assinatura, situacao, carregando, ativa, emCarencia, cancelamentoAgendado, acessoAte, diasParaExpirar: daysRemaining,
  } = useAssinatura();
  // Guarda qual aviso foi fechado: fechar o de renovação não esconde o que vier depois.
  const [fechado, setFechado] = useState<string | null>(null);
  const navigate = useNavigate();

  if (carregando) return null;

  const handleNavigateToSubscription = () => {
    navigate('/assinatura');
  };

  if (ativa) {
    const ate = acessoAte ? dataPorExtenso.format(acessoAte) : '';
    let texto: string | null = null;
    let temBotao = true;
    if (cancelamentoAgendado) {
      texto = `Assinatura cancelada. Seu acesso continua até ${ate}.`;
    } else if (emCarencia) {
      texto = `Não recebemos a renovação. Seu acesso continua até ${ate}.`;
    } else if (assinatura?.status !== 'past_due' && daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 3) {
      // A renovação é automática: sem botão de pagamento, para não pagar em dobro (D-17).
      texto = `Sua assinatura renova em ${daysRemaining} ${daysRemaining === 1 ? 'dia' : 'dias'}.`;
      temBotao = false;
    }
    if (!texto || fechado === texto) return null;
    const aviso = texto;
    return <AvisoComAcesso texto={aviso} aoVer={temBotao ? handleNavigateToSubscription : undefined} aoFechar={() => setFechado(aviso)} />;
  }

  // Sem assinatura, cancelada ou em atraso contam como "assine"; expirada, como "renove".
  const expired = situacao === 'expirada';
  const isPending = ['pagamento_pendente', 'sem_assinatura', 'cancelada', 'pagamento_atrasado'].includes(situacao);

  if (!isPending && !expired) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -50 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -50 }}
        transition={{ duration: 0.5 }}
        className="fixed top-4 left-4 right-4 z-50"
      >
        <div className="rounded-lg shadow-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-l-4 bg-destructive/10 border-red-500 dark:bg-red-950/30">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="rounded-full p-2 shrink-0 bg-destructive/10">
              {isPending ? (
                <CreditCard className="h-4 w-4 sm:h-5 sm:w-5 text-destructive" />
              ) : (
                <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5 text-destructive" />
              )}
            </div>
            
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-lg leading-tight text-red-900 dark:text-red-100">
                {isPending && '🚀 Assine para Começar!'}
                {!isPending && '🚨 Assinatura Expirada!'}
              </h3>
              <p className="text-xs sm:text-sm mt-0.5 text-destructive">
                {isPending && 'Escolha um plano para desbloquear todas as funcionalidades!'}
                {!isPending && 'Renove sua assinatura para continuar usando.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {expired && daysRemaining !== null && daysRemaining < 0 && (
              <div className="hidden sm:block text-xs px-3 py-1 rounded-full font-semibold bg-destructive/10 text-red-800 dark:bg-destructive/10 dark:text-red-200">
                Expirou há {Math.abs(daysRemaining)} {Math.abs(daysRemaining) === 1 ? 'dia' : 'dias'}
              </div>
            )}

            <Button
              onClick={handleNavigateToSubscription}
              size="sm"
              className="shadow-lg hover:shadow-xl transition-all w-full sm:w-auto bg-red-600 hover:bg-red-700 text-white"
            >
              <Crown className="h-4 w-4 mr-1.5" />
              {isPending ? 'Ver Planos' : 'Renovar Agora'}
            </Button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
