
import React, { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { 
  CreditCard, 
  Check, 
  Calendar, 
  Crown, 
  Sparkles, 
  Bot, 
  User, 
  Building2,
  Star,
  Flame,
  MessageCircle,
  Users,
  TrendingUp,
  Shield,
  Zap,
  
  ArrowRight,
  CalendarClock,
  CheckCircle2
} from 'lucide-react';
import { useAuth } from '@/features/auth/useAuth';

import { useAssinatura } from '@/features/assinatura/useAssinatura';
import {
  economiaDoPeriodo, FAMILIAS, type FamiliaId, PERIODOS, type PeriodoPlano, planoDaFamilia, PLANOS_A_VENDA, textoDoAviso,
} from '@/features/assinatura/regras';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

const Assinatura: React.FC = () => {
  const [periodo, setPeriodo] = useState<PeriodoPlano>('monthly');
  const [tipoEscolhido, setPlanType] = useState<'personal' | 'business' | null>(null);
  
  const { user } = useAuth();
  const {
    assinatura: subscription, carregando: loading, ativa, plano, nomePlano, situacao, limiteDashboards, limitesPerfis,
    podeCriarEmpresa, temRecurso, cancelamentoAgendado, acessoAte, aviso,
  } = useAssinatura();
  // Sem escolha do usuário, começa no tipo do plano atual (quem regulariza não cai no tipo errado).
  const planType = tipoEscolhido ?? plano?.tipo ?? 'personal';
  const mesesDoPeriodo = PERIODOS.find((p) => p.id === periodo)?.meses ?? 1;
  const textoDoPeriodo = (p: PeriodoPlano | string | null | undefined) =>
    p === 'yearly' ? 'Anual' : p === 'quarterly' ? 'Trimestral' : 'Mensal';
  const unidadeDoPeriodo = (p: PeriodoPlano | string | null | undefined) =>
    p === 'yearly' ? 'ano' : p === 'quarterly' ? 'trimestre' : 'mês';
  // Maior desconto entre os planos à venda (selo do banner), calculado do catálogo.
  const maiorEconomia = Math.max(0, ...PLANOS_A_VENDA.map(economiaDoPeriodo));

  // Links de checkout do catálogo único (os mesmos que o webhook reconhece).
  const handlePayment = (familiaId: FamiliaId) => {
    const url = planoDaFamilia(familiaId, periodo)?.checkoutUrl;
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      toast({ title: 'Erro', description: 'URL de pagamento para este plano não está configurada ainda.', variant: 'destructive' });
    }
  };

  const icones: Record<FamiliaId, React.ReactNode> = {
    pessoal: <TrendingUp className="h-6 w-6" />,
    pessoal_plus: <Flame className="h-6 w-6" />,
    empresa: <Sparkles className="h-6 w-6" />,
    empresa_pro: <Shield className="h-6 w-6" />,
  };

  // Cards montados do catálogo (supabase/functions/_shared/planos.ts): preços e textos em um lugar só.
  const cardsDoTipo = (tipo: 'personal' | 'business') =>
    FAMILIAS.filter((familia) => familia.tipo === tipo).map((familia) => {
      const planoDoPeriodo = planoDaFamilia(familia.id, periodo);
      const preco = planoDoPeriodo?.preco ?? 0;
      return {
        id: familia.id,
        name: familia.titulo,
        price: preco,
        monthlyEquivalent: preco / mesesDoPeriodo,
        monthlyPrice: planoDaFamilia(familia.id, 'monthly')?.preco ?? 0,
        economia: planoDoPeriodo ? economiaDoPeriodo(planoDoPeriodo) : 0,
        emBreve: !planoDoPeriodo?.checkoutUrl,
        icon: icones[familia.id],
        description: familia.descricao,
        badge: familia.selo,
        recommended: familia.destaque === 'recomendado',
        popular: familia.destaque === 'popular',
        features: familia.itens.map((item) => ({ name: item.nome, value: item.valor })),
      };
    });

  const personalPlans = cardsDoTipo('personal');
  const businessPlans = cardsDoTipo('business');

  const currentPlans = planType === 'personal' ? personalPlans : businessPlans;



  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  const seletores = (
    <>
      {/* Toggle Pessoal/Empresarial */}
      <div className="flex items-center justify-center space-x-2">
        <Button
          variant={planType === 'personal' ? 'default' : 'outline'}
          onClick={() => setPlanType('personal')}
          className="flex items-center gap-2 px-6 py-3 rounded-lg transition-all duration-300"
        >
          <User className="h-4 w-4" />
          Planos Pessoais
        </Button>
        <Button
          variant={planType === 'business' ? 'default' : 'outline'}
          onClick={() => setPlanType('business')}
          className="flex items-center gap-2 px-6 py-3 rounded-lg transition-all duration-300"
        >
          <Building2 className="h-4 w-4" />
          Planos Empresariais
        </Button>
      </div>

      {/* Toggle Mensal/Trimestral/Anual */}
      <div
        role="group"
        aria-label="Período de cobrança"
        className="flex flex-wrap items-center justify-center gap-2 sm:gap-4 bg-muted/50 rounded-lg p-4 max-w-md mx-auto"
      >
        {PERIODOS.map((p) => (
          <Button
            key={p.id}
            type="button"
            aria-pressed={periodo === p.id}
            variant={periodo === p.id ? 'default' : 'ghost'}
            onClick={() => setPeriodo(p.id)}
            className="font-medium min-h-[44px]"
          >
            {p.rotulo}
          </Button>
        ))}
      </div>
    </>
  );

  const cartoes = (
    <>
      {/* Cards dos Planos */}
      <div className={`grid grid-cols-1 ${currentPlans.length === 2 ? 'md:grid-cols-2 max-w-3xl mx-auto' : 'md:grid-cols-3'} gap-6`}>
        {currentPlans.map((plan) => {
          const comDesconto = periodo !== 'monthly';

          return (
            <Card 
              key={plan.id} 
              className={`relative transition-all duration-300 hover:shadow-xl ${
                plan.popular || plan.recommended ? 'border-primary shadow-lg scale-105' : ''
              }`}
            >
              {(plan.popular || plan.recommended) && (
                <div className="absolute -top-3 left-1/2 transform -translate-x-1/2 z-10">
                  <Badge className={`px-3 py-1 rounded-full text-white ${
                    plan.popular ? 'bg-orange-500' : 'bg-purple-600'
                  }`}>
                    {plan.popular && <Flame className="h-3 w-3 mr-1" />}
                    {plan.recommended && <Star className="h-3 w-3 mr-1" />}
                    {plan.badge}
                  </Badge>
                </div>
              )}

              <CardHeader className="text-center pb-4">
                <div className="w-12 h-12 mx-auto bg-primary/10 rounded-xl flex items-center justify-center text-primary mb-4">
                  {plan.icon}
                </div>
                <CardTitle className="text-xl">{plan.name}</CardTitle>
                <CardDescription>{plan.description}</CardDescription>

                <div className="space-y-2 pt-4">
                  {comDesconto && (
                    <div className="text-sm text-muted-foreground line-through">
                      {formatarBRL(plan.monthlyPrice)}/mês
                    </div>
                  )}
                  <div className="text-2xl sm:text-3xl font-bold text-foreground font-display tracking-tight">
                    {formatarBRL(plan.monthlyEquivalent)}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    /mês
                    {comDesconto && (
                      <div className="text-xs mt-1">
                        Total {textoDoPeriodo(periodo).toLowerCase()}: {formatarBRL(plan.price)}
                      </div>
                    )}
                  </div>
                  {plan.economia > 0 && (
                    <Badge className="bg-green-700 text-white">economize {plan.economia}%</Badge>
                  )}
                </div>

                {plan.emBreve ? (
                  <Button disabled className="w-full mt-4">
                    Em breve
                  </Button>
                ) : (
                  <Button
                    onClick={() => handlePayment(plan.id)}
                    className="w-full mt-4 transition-all duration-300 bg-green-700 hover:bg-green-800 text-white shadow-lg"
                  >
                    <Zap className="mr-2 h-4 w-4" />
                    Assinar Agora
                  </Button>
                )}
              </CardHeader>

              <CardContent className="space-y-3">
                {plan.features.map((feature, index) => (
                  <div key={index} className="flex items-center gap-3">
                    <Check className="h-4 w-4 text-green-500 flex-shrink-0" />
                    <div className="flex-1">
                      <span className="text-sm font-medium text-foreground">
                        {feature.name}
                      </span>
                      <div className="text-xs text-muted-foreground">
                        {feature.value}
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );

  // Carência (aguardando a renovação) ou renovação recusada: aviso no lugar dos planos.
  const renovacaoPendente = aviso.tipo === 'aguardando_renovacao' || aviso.tipo === 'renovacao_recusada';
  const textoDaRenovacao = renovacaoPendente && aviso.acessoAte
    ? textoDoAviso(aviso, format(aviso.acessoAte, "dd 'de' MMMM 'de' yyyy", { locale: ptBR }))
    : null;

  // Se usuário tem plano ativo (antes só aparecia para tipos 'premium'/'enterprise', que o webhook nunca grava)
  if (ativa && subscription) {
    return (
      <div className="space-y-8">
        <Card className="border-2 border-primary/20 bg-gradient-to-br from-background via-primary/5 to-background">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-primary/10 rounded-xl">
                  <Crown className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-2xl">Sua Assinatura Atual</CardTitle>
                  <CardDescription>Plano ativo e recursos disponíveis</CardDescription>
                </div>
              </div>
              <Badge className="bg-green-700 text-white px-4 py-2 text-sm">
                <CheckCircle2 className="h-4 w-4 mr-2" />
                Ativo
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">Plano Atual</p>
                <p className="text-2xl sm:text-3xl font-bold text-foreground font-display tracking-tight">{plano?.nome ?? nomePlano}</p>
                <Badge variant="outline" className="mt-2">
                  {textoDoPeriodo(plano?.periodo ?? subscription.billing_period)}
                </Badge>
              </div>
              
              {subscription.expires_at && (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    {cancelamentoAgendado ? `Acesso até` : renovacaoPendente ? 'Vencimento' : 'Próxima Renovação'}
                  </p>
                  <div className="flex items-center gap-2">
                    <Calendar className="h-5 w-5 text-primary" />
                    <p className="text-lg font-semibold text-foreground">
                      {format(
                        cancelamentoAgendado && acessoAte ? acessoAte : new Date(subscription.expires_at),
                        "dd 'de' MMMM 'de' yyyy",
                        { locale: ptBR },
                      )}
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {cancelamentoAgendado
                      ? 'Assinatura cancelada'
                      : renovacaoPendente ? 'Renovação ainda não recebida' : 'Renovação automática'}
                  </p>
                </div>
              )}
              
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">Valor</p>
                <p className="text-2xl sm:text-3xl font-bold text-foreground font-display tracking-tight">
                  {formatarBRL(subscription.amount || plano?.preco || 0)}
                </p>
                <p className="text-xs text-muted-foreground">
                  /{unidadeDoPeriodo(plano?.periodo ?? subscription.billing_period)}
                </p>
              </div>
            </div>

            <div className="border-t pt-6">
              <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" />
                Recursos do Seu Plano
              </h3>
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(
                  <>
                    {limiteDashboards !== 0 && (
                      <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                        <Check className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="font-medium">{limitesPerfis ? 'Perfis' : 'Perfis/Empresas'}</p>
                          <p className="text-sm text-muted-foreground">
                            {limitesPerfis
                              ? `Perfis pessoais: ${limitesPerfis.pessoais === -1 ? 'sem limite' : limitesPerfis.pessoais} · Empresas: ${limitesPerfis.empresas === -1 ? 'sem limite' : limitesPerfis.empresas}`
                              : limiteDashboards === -1 ? 'Sem limite' : `Até ${limiteDashboards}`}
                          </p>
                        </div>
                      </div>
                    )}
                    <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                      <Check className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium">WhatsApp</p>
                        <p className="text-sm text-muted-foreground">Lance por texto, áudio ou foto</p>
                      </div>
                    </div>
                    {temRecurso('ia_avancada') && (
                      <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                        <Check className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="font-medium">IA avançada</p>
                          <p className="text-sm text-muted-foreground">Resumo do mês e insights</p>
                        </div>
                      </div>
                    )}
                    {temRecurso('exportacao_contador') && (
                      <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                        <Check className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="font-medium">Exportação para o contador</p>
                          <p className="text-sm text-muted-foreground">Planilha do mês + PDF da DRE</p>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Carência ou renovação recusada: só o aviso, sem checkout — uma nova compra abriria uma segunda assinatura
            na Cakto, cobrando junto com a atual (R-F4-16). */}
        {textoDaRenovacao && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-lg border border-l-4 border-l-orange-500 bg-card p-4 text-card-foreground shadow-sm"
          >
            <CalendarClock aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-orange-600 dark:text-orange-400" />
            <p className="text-sm font-medium">{textoDaRenovacao}</p>
          </div>
        )}

        {/* Cancelamento agendado: o checkout volta a aparecer; a nova compra estende do fim do período atual. */}
        {aviso.planos && (
          <section aria-labelledby="titulo-planos" className="space-y-6">
            <div className="space-y-2 text-center">
              <h2 id="titulo-planos" className="text-2xl font-bold text-foreground">Assine novamente</h2>
              <p className="text-muted-foreground">Escolha um plano para continuar depois dessa data.</p>
            </div>
            <div className="space-y-4 text-center">{seletores}</div>
            {cartoes}
          </section>
        )}

        {!renovacaoPendente && !cancelamentoAgendado && !podeCriarEmpresa && (
          <Card className="border-2 border-blue-500/20 bg-gradient-to-br from-blue-50/50 via-purple-50/50 to-blue-50/50 dark:from-blue-950/20 dark:via-purple-950/20 dark:to-blue-950/20">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="p-3 bg-blue-500/10 rounded-xl">
                  <Building2 className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-xl text-blue-900 dark:text-blue-100">
                    Faça Upgrade para Plano Empresarial
                  </CardTitle>
                  <CardDescription className="text-primary">
                    Gerencie suas finanças pessoais E empresariais em um único plano
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <Button 
                onClick={() => setPlanType('business')}
                className="w-full bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white text-lg py-6"
              >
                Ver Planos Empresariais
                <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5" />
              Precisa de Ajuda?
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground mb-4">
              Entre em contato com nosso suporte para dúvidas sobre sua assinatura.
            </p>
            <Button variant="outline" className="w-full" onClick={() => window.open('https://wa.me/5587999083662', '_blank')}>
              <MessageCircle className="mr-2 h-4 w-4" />
              Falar com Suporte
            </Button>
          </CardContent>
        </Card>

      </div>
    );
  }

  // Tela de seleção de planos
  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="text-center space-y-6">
        <h1 className="text-4xl font-bold text-foreground">Escolha seu Plano</h1>
        <p className="text-xl text-muted-foreground max-w-3xl mx-auto">
          Gestão financeira inteligente para pessoas físicas e empresas. 
          Transforme sua relação com o dinheiro com nossa plataforma completa.
        </p>

        {/* Banner de Desconto Anual */}
        <div className="relative overflow-hidden bg-gradient-to-r from-green-700 via-emerald-700 to-green-700 rounded-2xl p-6 shadow-2xl max-w-4xl mx-auto">
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent animate-shimmer"></div>
          <div className="relative z-10 flex flex-col md:flex-row items-center justify-center gap-4">
            <div className="flex items-center gap-3">
              <Sparkles className="h-10 w-10 text-white animate-bounce" />
              <div className="text-left">
                <div className="text-3xl md:text-4xl font-black text-white leading-tight">
                  ECONOMIZE ATÉ {maiorEconomia}%
                </div>
                <div className="text-sm md:text-base text-white/90 font-medium">
                  nos planos trimestrais e anuais
                </div>
              </div>
            </div>
            <div className="hidden md:block w-px h-12 bg-white/30"></div>
            <div className="text-white/95 text-center md:text-left">
              <div className="text-lg font-semibold">Pague menos por mês</div>
              <div className="text-sm text-white">Escolha o período do plano</div>
            </div>
          </div>
        </div>

        {seletores}
      </div>

      {cartoes}

      {/* Status da Assinatura */}
      <Card className="rounded-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Status da Assinatura Atual
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="bg-gradient-to-r from-blue-50 to-purple-50 dark:from-blue-900/20 dark:to-purple-900/20 border border-primary/30 rounded-xl p-6">
            <div className="flex items-center gap-3 mb-3">
              <CreditCard className="h-5 w-5 text-primary" />
              <span className="font-semibold text-primary">
                {situacao === 'expirada' ? 'Assinatura expirada' : situacao === 'cancelada' ? 'Assinatura cancelada' : situacao === 'pagamento_atrasado' ? 'Pagamento em atraso' : 'Aguardando pagamento'}
              </span>
            </div>
            <p className="text-sm text-primary mb-4">
              Escolha um plano acima para desbloquear todas as funcionalidades do Financy.
            </p>
          </div>

          {/* Acesso Desenvolvedor removido da página pública — disponível em Configurações */}

        </CardContent>
      </Card>

      {/* FAQ */}
      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5" />
            Perguntas Frequentes
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h4 className="font-semibold mb-2 flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-primary" />
                Como funciona o pagamento?
              </h4>
              <p className="text-sm text-muted-foreground">
                Após escolher o plano, você será redirecionado para o checkout seguro. Após a confirmação, o acesso é liberado imediatamente.
              </p>
            </div>
            <div>
              <h4 className="font-semibold mb-2 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                Posso trocar de plano depois?
              </h4>
              <p className="text-sm text-muted-foreground">
                Sim, você pode mudar de plano a qualquer momento sem perder seus dados.
              </p>
            </div>
            <div>
              <h4 className="font-semibold mb-2 flex items-center gap-2">
                <Bot className="h-4 w-4 text-primary" />
                IA significa que um humano vai me atender?
              </h4>
              <p className="text-sm text-muted-foreground">
                Não. IA significa Inteligência Artificial treinada para guiar você financeiramente.
              </p>
            </div>
            <div>
              <h4 className="font-semibold mb-2 flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                E se eu for uma empresa mas assinar o plano pessoal?
              </h4>
              <p className="text-sm text-muted-foreground">
                Você pode, mas não terá acesso aos recursos tributários e gestão de equipe disponíveis nos planos empresariais.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>


    </div>
  );
};

export default Assinatura;

