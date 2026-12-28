
import React, { createContext, useContext, useState, useEffect } from 'react';
import { useAuth } from '@/features/auth/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { OnboardingData } from '@/features/onboarding/tipos';
import { ehFuncaoAusente, mensagemDeErro } from '@/shared/lib/erros';
import { rpcNova, type CorpoDoOnboarding } from '@/shared/lib/rpcNovas';

interface OnboardingContextType {
  isOnboardingComplete: boolean;
  completeOnboarding: (corpo: CorpoDoOnboarding) => Promise<void>;
  loading: boolean;
  onboardingData: OnboardingData | null;
  refetchOnboardingData: () => Promise<void>;
}

const OnboardingContext = createContext<OnboardingContextType | undefined>(undefined);

// Provide default values to prevent context errors
const defaultContextValue: OnboardingContextType = {
  isOnboardingComplete: false,
  completeOnboarding: async () => {},
  loading: true,
  onboardingData: null,
  refetchOnboardingData: async () => {}
};

/** Caminho anterior à migração 20260927120300, usado só se a RPC ainda não existir no banco (sem contas nem cartão). */
async function concluirSemRpc(userId: string, corpo: CorpoDoOnboarding) {
  const nomeDoPerfil = corpo.nome_empresa || corpo.nome_preferido || 'Perfil Principal';
  const { data: existente } = await supabase
    .from('user_dashboards')
    .select('id')
    .eq('user_id', userId)
    .eq('is_default', true)
    .maybeSingle();

  let dashboardId = existente?.id;
  if (!dashboardId) {
    const { data: novo, error } = await supabase
      .from('user_dashboards')
      .insert({
        user_id: userId,
        name: nomeDoPerfil,
        type: corpo.user_type === 'empresarial' ? 'business' : 'personal',
        is_default: true,
      })
      .select('id')
      .single();
    if (error) throw error;
    dashboardId = novo.id;
  } else if (corpo.nome_empresa) {
    await supabase.from('user_dashboards').update({ name: corpo.nome_empresa }).eq('id', dashboardId);
  }

  if (corpo.whatsapp) {
    const { error } = await supabase
      .from('profiles')
      .update({ telefone: corpo.whatsapp, ...(corpo.nome_preferido && { nome_completo: corpo.nome_preferido }) })
      .eq('id', userId);
    if (error) throw new Error(error.code === '23505' ? 'Este número de telefone já está cadastrado' : 'Erro ao salvar telefone');
  }

  const { error: erroOnboarding } = await supabase.from('onboarding_data').upsert({
    user_id: userId,
    user_type: corpo.user_type,
    nome_preferido: corpo.nome_preferido,
    termos_aceitos: corpo.termos_aceitos,
    saldo_conta: corpo.saldo_conta,
  }, { onConflict: 'user_id' });
  if (erroOnboarding) throw erroOnboarding;

  if (corpo.meta_financeira && corpo.valor_meta && corpo.prazo) {
    const { error } = await supabase.from('metas').insert({
      user_id: userId,
      dashboard_id: dashboardId,
      titulo: corpo.meta_financeira,
      categoria: 'Financeira',
      valor_meta: corpo.valor_meta,
      valor_atual: 0,
      prazo: corpo.prazo,
      progresso: 0,
      status: 'em_andamento',
    });
    if (error) console.error('Erro ao salvar objetivo:', error);
  }
}

export const OnboardingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [isOnboardingComplete, setIsOnboardingComplete] = useState(false);
  const [loading, setLoading] = useState(true);
  const [onboardingData, setOnboardingData] = useState<OnboardingData | null>(null);

  useEffect(() => {
    checkOnboardingStatus();
  }, [user]);

  const checkOnboardingStatus = async () => {
    if (!user) {
      setLoading(false);
      setIsOnboardingComplete(false); // Força onboarding se não tem usuário
      return;
    }

    try {
      const { data, error } = await supabase
        .from('onboarding_data')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error) {
        console.error('Erro ao verificar onboarding:', error);
      }

      // Se existe dados de onboarding, considera como completo
      setIsOnboardingComplete(!!data);
      setOnboardingData(data ? { ...data, whatsapp: '' } : null);
    } catch (error) {
      console.error('Erro ao verificar onboarding:', error);
    } finally {
      setLoading(false);
    }
  };

  const completeOnboarding = async (corpo: CorpoDoOnboarding) => {
    if (!user) return;

    try {
      // Uma transação no banco (concluir_onboarding): perfil padrão com o tipo escolhido, telefone, dados do
      // onboarding, saldo da conta principal, cartão e objetivo. Com o paywall no banco, só a RPC pode gravar
      // tudo isso antes do pagamento.
      const { error } = await rpcNova('concluir_onboarding', { p_dados: corpo });
      if (error) {
        if (!ehFuncaoAusente(error)) {
          throw new Error(mensagemDeErro(error, 'Houve um erro ao salvar. Tente novamente.'));
        }
        await concluirSemRpc(user.id, corpo);
      }

      setIsOnboardingComplete(true);
      
      // Boas-vindas pelo n8n (novo-usuario-webhook); falha aqui não impede o uso do app.
      const { error: erroBoasVindas } = await supabase.functions.invoke('novo-usuario-webhook', {
        body: { userId: user.id },
      });
      if (erroBoasVindas) console.error('Erro no webhook de boas-vindas:', erroBoasVindas);

      // Recarregar dados de onboarding após completar
      await checkOnboardingStatus();
    } catch (error) {
      console.error('Erro ao completar onboarding:', error);
      throw error;
    }
  };

  return (
    <OnboardingContext.Provider value={{ 
      isOnboardingComplete, 
      completeOnboarding, 
      loading,
      onboardingData,
      refetchOnboardingData: checkOnboardingStatus
    }}>
      {children}
    </OnboardingContext.Provider>
  );
};

export const useOnboarding = () => {
  const context = useContext(OnboardingContext);
  if (!context) {
    console.error('useOnboarding called outside OnboardingProvider - returning default values');
    return defaultContextValue;
  }
  return context;
};
