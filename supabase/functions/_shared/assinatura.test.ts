import { describe, expect, it } from 'vitest';
import {
  acessoAte, assinaturaAtiva, avisoDaAssinatura, destinatariosDoLembrete, emCarencia, limiteDeDashboards, limitesDePerfis, planoDaAssinatura, podeCriarDashboard, podeCriarPerfil,
  recusaMantemAcesso, recursoLiberado, situacaoAssinatura, statusAposRecusa, temRecurso, textoDoAviso,
} from './assinatura';
import { PLANOS, PLANOS_A_VENDA, planoPorId } from './planos';

const agora = new Date('2026-09-27T12:00:00Z');
const ativa = (plan_id: string, extra: Record<string, unknown> = {}) => ({
  status: 'active', subscription_type: planoPorId(plan_id)!.tipo, expires_at: '2026-10-27T12:00:00Z',
  plan_id, plan_name: planoPorId(plan_id)!.nomeCompleto, features: planoPorId(plan_id)!.limites, ...extra,
});

describe('catálogo de planos', () => {
  it('vende 12 planos novos e ainda reconhece os 10 antigos', () => {
    expect(PLANOS_A_VENDA).toHaveLength(12);
    expect(PLANOS).toHaveLength(22);
    expect(planoPorId('business_enterprise_yearly')).toMatchObject({ preco: 1170, duracaoDias: 365 });
    expect(planoPorId('personal_plus_monthly')?.ofertasCakto).toContain('gbmkspq');
  });
});

describe('assinaturaAtiva (mesma regra do bloqueio do front)', () => {
  it('ativa dentro do prazo', () => {
    expect(assinaturaAtiva(ativa('personal_plus_monthly'), null, agora)).toBe(true);
  });
  it('bloqueia expirada, pendente, atrasada há mais que a carência, cancelada e inexistente', () => {
    expect(assinaturaAtiva(ativa('personal_plus_monthly', { expires_at: '2026-09-01T00:00:00Z' }), null, agora)).toBe(false);
    expect(assinaturaAtiva({ status: 'pending_payment', subscription_type: 'pending', expires_at: null }, null, agora)).toBe(false);
    expect(assinaturaAtiva(ativa('personal_plus_monthly', { status: 'past_due', expires_at: '2026-09-01T00:00:00Z' }), null, agora)).toBe(false);
    expect(assinaturaAtiva(ativa('personal_plus_monthly', { status: 'cancelled' }), null, agora)).toBe(false);
    expect(assinaturaAtiva(null, null, agora)).toBe(false);
  });
  it('desenvolvedor nunca expira (pelo registro ou pela tabela legada subscribers)', () => {
    expect(assinaturaAtiva({ status: 'active', subscription_type: 'developer', expires_at: null }, null, agora)).toBe(true);
    expect(assinaturaAtiva(null, { subscription_tier: 'developer', subscribed: true }, agora)).toBe(true);
  });
  it('descreve a situação', () => {
    expect(situacaoAssinatura({ status: 'past_due', subscription_type: 'business', expires_at: null }, null, agora)).toBe('pagamento_atrasado');
    expect(situacaoAssinatura({ status: 'pending_payment', subscription_type: 'pending', expires_at: null }, null, agora)).toBe('pagamento_pendente');
    expect(situacaoAssinatura(ativa('pessoal_plus_yearly', { expires_at: '2020-01-01T00:00:00Z' }), null, agora)).toBe('expirada');
  });
});

describe('limites e recursos por plan_id (corrige A-05/A-06)', () => {
  it.each([
    ['pessoal_monthly', 1],
    ['pessoal_plus_quarterly', 3],
    ['empresa_monthly', 2],
    ['empresa_pro_yearly', 4],
    // planos antigos recebem os limites do equivalente
    ['personal_plus_monthly', 1],
    ['business_pro_yearly', 4],
  ])('%s permite %d dashboard(s) no total', (planId, limite) => {
    expect(limiteDeDashboards(ativa(planId), null, agora)).toBe(limite);
  });
  it('prefere o limite gravado pelo webhook e usa o catálogo para registros antigos', () => {
    expect(limiteDeDashboards(ativa('pessoal_monthly', { features: { max_dashboards: 4 } }), null, agora)).toBe(4);
    expect(limiteDeDashboards({ status: 'active', subscription_type: 'business', expires_at: null, plan_name: 'Empresa Pro - Mensal' }, null, agora)).toBe(4);
    // registro gravado antes da mudança: plan_name antigo → limites do plano novo equivalente
    expect(limiteDeDashboards({ status: 'active', subscription_type: 'business', expires_at: null, plan_name: 'PRO Empresarial - Mensal' }, null, agora)).toBe(4);
  });
  it('desenvolvedor é ilimitado e bloqueado não cria dashboards', () => {
    expect(limiteDeDashboards(null, { subscription_tier: 'developer', subscribed: true }, agora)).toBe(-1);
    expect(limiteDeDashboards({ status: 'pending_payment', subscription_type: 'pending', expires_at: null }, null, agora)).toBe(0);
    expect(podeCriarDashboard(9, -1)).toBe(true);
    expect(podeCriarDashboard(1, 1)).toBe(false);
  });
  it('IA avançada: Pessoal Plus e Empresa Pro; exportação para o contador: só Empresa Pro', () => {
    expect(temRecurso('ia_avancada', ativa('pessoal_plus_monthly'), null, agora)).toBe(true);
    expect(temRecurso('ia_avancada', ativa('pessoal_monthly'), null, agora)).toBe(false);
    expect(temRecurso('ia_avancada', ativa('empresa_monthly'), null, agora)).toBe(false);
    expect(temRecurso('ia_avancada', ativa('empresa_pro_monthly'), null, agora)).toBe(true);
    expect(temRecurso('exportacao_contador', ativa('empresa_pro_quarterly'), null, agora)).toBe(true);
    expect(temRecurso('exportacao_contador', ativa('pessoal_plus_yearly'), null, agora)).toBe(false);
  });
  it('sem assinatura ativa não há recurso; desenvolvedor tem todos', () => {
    expect(temRecurso('ia_avancada', ativa('pessoal_plus_monthly', { status: 'cancelled' }), null, agora)).toBe(false);
    expect(temRecurso('exportacao_contador', null, { subscription_tier: 'developer', subscribed: true }, agora)).toBe(true);
  });
  it('recurso só com assinatura ativa e no plano', () => {
    const libera = (linha: ReturnType<typeof ativa>) => recursoLiberado(linha, null, 'ia_avancada', agora);
    expect(libera(ativa('pessoal_monthly'))).toBe(false);
    expect(libera(ativa('pessoal_plus_monthly'))).toBe(true);
    expect(libera(ativa('pessoal_plus_monthly', { expires_at: '2026-09-01T00:00:00Z' }))).toBe(false);
    expect(libera(ativa('business_plus_monthly'))).toBe(true);
  });
  it('encontra o plano pelo plan_id ou pelo plan_name antigo', () => {
    expect(planoDaAssinatura({ status: 'active', subscription_type: 'personal', expires_at: null, plan_name: 'Pro Pessoal - Anual' })?.id).toBe('personal_pro_yearly');
    expect(planoDaAssinatura({ status: 'active', subscription_type: 'personal', expires_at: null, plan_name: 'Pro Pessoal - Anual' })?.equivalente).toBe('pessoal_plus_yearly');
  });
});

describe('limites por tipo de perfil', () => {
  it('lê max_perfis_pessoais e max_empresas de features', () => {
    expect(limitesDePerfis(ativa('empresa_monthly'), null, agora)).toEqual({ pessoais: 1, empresas: 1 });
    expect(limitesDePerfis(ativa('empresa_pro_yearly'), null, agora)).toEqual({ pessoais: 1, empresas: 3 });
    expect(limitesDePerfis(ativa('pessoal_plus_monthly'), null, agora)).toEqual({ pessoais: 3, empresas: 0 });
  });
  it('null em registro antigo sem as chaves novas', () => {
    expect(limitesDePerfis(ativa('business_pro_monthly', { features: { max_dashboards: 2 } }), null, agora)).toBeNull();
    expect(limitesDePerfis(ativa('pessoal_monthly', { features: null }), null, agora)).toBeNull();
  });
  it('desenvolvedor sem limite; sem assinatura nenhum', () => {
    expect(limitesDePerfis(null, { subscription_tier: 'developer', subscribed: true }, agora)).toEqual({ pessoais: -1, empresas: -1 });
    expect(limitesDePerfis(null, null, agora)).toEqual({ pessoais: 0, empresas: 0 });
    expect(limitesDePerfis(ativa('empresa_monthly', { status: 'past_due', expires_at: '2026-09-01T00:00:00Z' }), null, agora))
      .toEqual({ pessoais: 0, empresas: 0 });
  });
  it('podeCriarPerfil conta por tipo; sem limites por tipo usa o total', () => {
    expect(podeCriarPerfil('business', { pessoais: 1, empresas: 0 }, { pessoais: 1, empresas: 0 }, 1)).toBe(false);
    expect(podeCriarPerfil('business', { pessoais: 1, empresas: 0 }, { pessoais: 1, empresas: 1 }, 2)).toBe(true);
    expect(podeCriarPerfil('business', { pessoais: 1, empresas: 1 }, { pessoais: 1, empresas: 1 }, 2)).toBe(false);
    expect(podeCriarPerfil('personal', { pessoais: 1, empresas: 1 }, { pessoais: 1, empresas: 1 }, 2)).toBe(false);
    expect(podeCriarPerfil('personal', { pessoais: 1, empresas: 0 }, { pessoais: 3, empresas: 0 }, 3)).toBe(true);
    expect(podeCriarPerfil('business', { pessoais: 5, empresas: 5 }, { pessoais: -1, empresas: -1 }, -1)).toBe(true);
    expect(podeCriarPerfil('personal', { pessoais: 1, empresas: 0 }, null, 1)).toBe(false);
    expect(podeCriarPerfil('business', { pessoais: 0, empresas: 1 }, null, 3)).toBe(true);
  });
  it('podeCriarPerfil respeita o teto do total e libera o primeiro perfil', () => {
    // Pessoal {1,0} cujo único perfil é empresa: o total já está no teto.
    expect(podeCriarPerfil('personal', { pessoais: 0, empresas: 1 }, { pessoais: 1, empresas: 0 }, 1)).toBe(false);
    // Empresa {1,1}: com uma empresa o pessoal cabe; com os dois, um terceiro não.
    expect(podeCriarPerfil('personal', { pessoais: 0, empresas: 1 }, { pessoais: 1, empresas: 1 }, 2)).toBe(true);
    expect(podeCriarPerfil('personal', { pessoais: 1, empresas: 1 }, { pessoais: 1, empresas: 1 }, 2)).toBe(false);
    expect(podeCriarPerfil('business', { pessoais: 1, empresas: 1 }, { pessoais: 1, empresas: 1 }, 2)).toBe(false);
    // Primeiro perfil sempre permitido, mesmo sem assinatura.
    expect(podeCriarPerfil('business', { pessoais: 0, empresas: 0 }, { pessoais: 0, empresas: 0 }, 0)).toBe(true);
    // -1 em uma das chaves: sem teto do total, só o limite do tipo.
    expect(podeCriarPerfil('personal', { pessoais: 1, empresas: 9 }, { pessoais: 3, empresas: -1 }, -1)).toBe(true);
  });
});

describe('planoDaAssinatura com plan_name antigo', () => {
  it('reconhece o plano pelas palavras do nome quando não há plan_id nem nome exato', () => {
    const linha = (tipo: string, plan_name: string) => ({ status: 'active', subscription_type: tipo, expires_at: null, plan_name });
    expect(planoDaAssinatura(linha('personal', 'Pessoal Plus Mensal'))?.id).toBe('pessoal_plus_monthly');
    expect(planoDaAssinatura(linha('business', 'Plano PRO Empresarial Trimestral'))?.id).toBe('empresa_pro_quarterly');
    expect(planoDaAssinatura(linha('business', 'Super Company'))?.id).toBe('empresa_pro_monthly');
    expect(planoDaAssinatura(linha('personal', 'Produto qualquer'))).toBeNull();
  });
  it('o nome exato de um plano antigo vence a regra por palavras', () => {
    const linha = { status: 'active', subscription_type: 'personal', expires_at: null, plan_name: 'Plus Pessoal - Mensal' };
    expect(planoDaAssinatura(linha)?.id).toBe('personal_plus_monthly');
  });
});

describe('carência e cancelamento agendado (D-11, D-12)', () => {
  const venceu = (expires_at: string, cancelled_at: string | null = null) =>
    ativa('pessoal_plus_monthly', { expires_at, cancelled_at });
  const ha2Dias = '2026-09-25T12:00:00Z';
  const ha4Dias = '2026-09-23T12:00:00Z';

  it('vencida há 2 dias sem cancelamento: ativa, em carência e com acesso', () => {
    const linha = venceu(ha2Dias);
    expect(assinaturaAtiva(linha, null, agora)).toBe(true);
    expect(emCarencia(linha, agora)).toBe(true);
    expect(situacaoAssinatura(linha, null, agora)).toBe('ativa');
    expect(acessoAte(linha)?.toISOString()).toBe('2026-09-28T12:00:00.000Z');
    expect(limiteDeDashboards(linha, null, agora)).toBe(3);
    expect(temRecurso('ia_avancada', linha, null, agora)).toBe(true);
  });
  it('a carência começa no vencimento e termina 3 dias depois, sem incluir o instante final', () => {
    expect(emCarencia(venceu('2026-09-27T12:00:00Z'), agora)).toBe(true);
    expect(emCarencia(venceu('2026-09-27T12:00:01Z'), agora)).toBe(false);
    expect(assinaturaAtiva(venceu('2026-09-24T12:00:00Z'), null, agora)).toBe(false);
  });
  it('vencida há 4 dias: bloqueada e expirada', () => {
    const linha = venceu(ha4Dias);
    expect(assinaturaAtiva(linha, null, agora)).toBe(false);
    expect(emCarencia(linha, agora)).toBe(false);
    expect(situacaoAssinatura(linha, null, agora)).toBe('expirada');
  });
  it('cancelada com vencimento no futuro: ativa, sem carência e acesso até o vencimento', () => {
    const linha = venceu('2026-10-27T12:00:00Z', '2026-09-20T00:00:00Z');
    expect(assinaturaAtiva(linha, null, agora)).toBe(true);
    expect(emCarencia(linha, agora)).toBe(false);
    expect(situacaoAssinatura(linha, null, agora)).toBe('ativa');
    expect(acessoAte(linha)?.toISOString()).toBe('2026-10-27T12:00:00.000Z');
  });
  it('cancelada e vencida há 1 hora: sem acesso e situação cancelada', () => {
    const linha = venceu('2026-09-27T11:00:00Z', '2026-09-20T00:00:00Z');
    expect(assinaturaAtiva(linha, null, agora)).toBe(false);
    expect(emCarencia(linha, agora)).toBe(false);
    expect(situacaoAssinatura(linha, null, agora)).toBe('cancelada');
  });
  it('sem expiração não há data de fim nem carência', () => {
    const linha = { status: 'active', subscription_type: 'personal', expires_at: null };
    expect(acessoAte(linha)).toBeNull();
    expect(acessoAte(null)).toBeNull();
    expect(assinaturaAtiva(linha, null, agora)).toBe(true);
    expect(emCarencia(linha, agora)).toBe(false);
  });
});

describe('renovação recusada (past_due) também tem a carência (R-F4-10)', () => {
  const recusada = (expires_at: string | null) => ativa('pessoal_plus_monthly', { status: 'past_due', expires_at });

  it('2 dias depois do vencimento: ativa e em carência', () => {
    const linha = recusada('2026-09-25T12:00:00Z');
    expect(assinaturaAtiva(linha, null, agora)).toBe(true);
    expect(emCarencia(linha, agora)).toBe(true);
    expect(situacaoAssinatura(linha, null, agora)).toBe('ativa');
    expect(limiteDeDashboards(linha, null, agora)).toBe(3);
  });
  it('4 dias depois do vencimento: bloqueada, com pagamento em atraso', () => {
    const linha = recusada('2026-09-23T12:00:00Z');
    expect(assinaturaAtiva(linha, null, agora)).toBe(false);
    expect(emCarencia(linha, agora)).toBe(false);
    expect(situacaoAssinatura(linha, null, agora)).toBe('pagamento_atrasado');
  });
  it('antes do vencimento: ativa, sem carência', () => {
    const linha = recusada('2026-10-27T12:00:00Z');
    expect(assinaturaAtiva(linha, null, agora)).toBe(true);
    expect(emCarencia(linha, agora)).toBe(false);
    expect(situacaoAssinatura(linha, null, agora)).toBe('ativa');
  });
  it('sem data de vencimento não há acesso', () => {
    expect(assinaturaAtiva(recusada(null), null, agora)).toBe(false);
  });
});

describe('pagamento recusado não tira o acesso (R-F4-13)', () => {
  const linha = (status: string, expires_at: string, cancelled_at: string | null = null) =>
    ativa('pessoal_monthly', { status, expires_at, cancelled_at });
  const compra = 'purchase_refused';

  it('compra recusada mantém quem ainda tem acesso, inclusive em carência', () => {
    expect(recusaMantemAcesso(compra, linha('active', '2026-10-27T12:00:00Z'), agora)).toBe(true);
    expect(recusaMantemAcesso(compra, linha('active', '2026-09-25T12:00:00Z'), agora)).toBe(true);
    expect(recusaMantemAcesso(compra, linha('past_due', '2026-09-25T12:00:00Z'), agora)).toBe(true);
    expect(recusaMantemAcesso(compra, linha('active', '2026-10-27T12:00:00Z', '2026-09-20T00:00:00Z'), agora)).toBe(true);
  });
  it('sem acesso, a recusa segue para aguardando pagamento', () => {
    expect(recusaMantemAcesso(compra, linha('past_due', '2026-09-23T12:00:00Z'), agora)).toBe(false);
    expect(recusaMantemAcesso(compra, linha('active', '2026-09-27T11:00:00Z', '2026-09-20T00:00:00Z'), agora)).toBe(false);
    expect(recusaMantemAcesso(compra, null, agora)).toBe(false);
  });
  it('renovação recusada sempre marca past_due', () => {
    expect(recusaMantemAcesso('subscription_renewal_refused', linha('active', '2026-10-27T12:00:00Z'), agora)).toBe(false);
  });
});

describe('quem nunca pagou não tem carência (R-F4-14)', () => {
  // Cadastro: tipo 'pending' e expires_at = created_at.
  const nunca = (status: string) => ({
    status, subscription_type: 'pending', expires_at: '2026-09-26T12:00:00Z', cancelled_at: null,
  });

  it('linha pending com past_due 1 dia depois do cadastro: sem acesso', () => {
    for (const status of ['past_due', 'active']) {
      expect(assinaturaAtiva(nunca(status), null, agora)).toBe(false);
      expect(emCarencia(nunca(status), agora)).toBe(false);
      expect(limiteDeDashboards(nunca(status), null, agora)).toBe(0);
    }
    expect(situacaoAssinatura(nunca('past_due'), null, agora)).toBe('pagamento_atrasado');
  });
  it('renovação recusada só vira past_due em linha active ou past_due', () => {
    const renovacao = 'subscription_renewal_refused';
    expect(statusAposRecusa(renovacao, { ...nunca('active'), subscription_type: 'personal' })).toBe('past_due');
    expect(statusAposRecusa(renovacao, { ...nunca('past_due'), subscription_type: 'personal' })).toBe('past_due');
    for (const status of ['pending_payment', 'cancelled', 'refunded', 'expired']) {
      expect(statusAposRecusa(renovacao, nunca(status))).toBe('pending_payment');
    }
    expect(statusAposRecusa(renovacao, null)).toBe('pending_payment');
    expect(statusAposRecusa('purchase_refused', { ...nunca('active'), subscription_type: 'personal' })).toBe('pending_payment');
  });
});

describe('destinatários do lembrete diário (D-13)', () => {
  const perfil = (id: string, telefone: string | null = '5511999990000') => ({ id, telefone });
  const assinatura = (user_id: string, expires_at: string, extra: Record<string, unknown> = {}) =>
    ({ user_id, ...ativa('pessoal_monthly', { expires_at, ...extra }) });

  it('só quem tem assinatura ativa (com carência e desenvolvedor) e telefone', () => {
    const perfis = [
      perfil('ativo'), perfil('carencia'), perfil('cancelada-no-prazo'), perfil('dev'), perfil('dev-pelo-registro'),
      perfil('sem-telefone', null), perfil('telefone-vazio', '  '), perfil('sem-assinatura'), perfil('vencido'),
      perfil('cancelada-vencida'),
    ];
    const assinaturas = [
      assinatura('ativo', '2026-10-27T12:00:00Z'),
      assinatura('carencia', '2026-09-25T12:00:00Z'),
      assinatura('cancelada-no-prazo', '2026-10-27T12:00:00Z', { cancelled_at: '2026-09-20T00:00:00Z' }),
      assinatura('dev-pelo-registro', '2020-01-01T00:00:00Z', { subscription_type: 'developer' }),
      assinatura('sem-telefone', '2026-10-27T12:00:00Z'),
      assinatura('telefone-vazio', '2026-10-27T12:00:00Z'),
      assinatura('vencido', '2026-09-23T12:00:00Z'),
      assinatura('cancelada-vencida', '2026-09-27T11:00:00Z', { cancelled_at: '2026-09-20T00:00:00Z' }),
    ];
    const assinantes = [{ user_id: 'dev', subscription_tier: 'developer', subscribed: true }];
    expect(destinatariosDoLembrete(perfis, assinaturas, assinantes, agora).map((p) => p.id))
      .toEqual(['ativo', 'carencia', 'cancelada-no-prazo', 'dev', 'dev-pelo-registro']);
  });
});

describe('aviso da assinatura: quem vê os planos (R-F4-16)', () => {
  const linha = (status: string, expires_at: string, cancelled_at: string | null = null) =>
    ativa('pessoal_plus_monthly', { status, expires_at, cancelled_at });
  const ontem = '2026-09-26T12:00:00Z';
  const daqui10Dias = '2026-10-07T12:00:00Z';

  it('active em carência: aguardando a renovação, sem planos (a Cakto pode só estar atrasada)', () => {
    const aviso = avisoDaAssinatura(linha('active', ontem), null, agora);
    expect(aviso).toEqual({ tipo: 'aguardando_renovacao', planos: false, acessoAte: new Date('2026-09-29T12:00:00Z'), dias: null });
  });
  it('past_due antes e durante a carência: atualizar o pagamento na Cakto, sem planos', () => {
    expect(avisoDaAssinatura(linha('past_due', daqui10Dias), null, agora))
      .toEqual({ tipo: 'renovacao_recusada', planos: false, acessoAte: new Date('2026-10-10T12:00:00Z'), dias: null });
    expect(avisoDaAssinatura(linha('past_due', ontem), null, agora))
      .toEqual({ tipo: 'renovacao_recusada', planos: false, acessoAte: new Date('2026-09-29T12:00:00Z'), dias: null });
  });
  it('cancelamento agendado: mostra os planos e o fim do acesso', () => {
    expect(avisoDaAssinatura(linha('active', daqui10Dias, '2026-09-20T00:00:00Z'), null, agora))
      .toEqual({ tipo: 'cancelamento_agendado', planos: true, acessoAte: new Date(daqui10Dias), dias: null });
  });
  it('sem acesso: mostra os planos', () => {
    for (const sem of [
      linha('active', '2026-09-20T12:00:00Z'),
      linha('past_due', '2026-09-20T12:00:00Z'),
      linha('active', ontem, '2026-09-20T00:00:00Z'),
      { status: 'pending_payment', subscription_type: 'pending', expires_at: null },
      null,
    ]) {
      expect(avisoDaAssinatura(sem, null, agora)).toEqual({ tipo: 'sem_acesso', planos: true, acessoAte: null, dias: null });
    }
  });
  it('a até 3 dias do vencimento: renova em N dias, sem planos; antes disso, nenhum aviso', () => {
    expect(avisoDaAssinatura(linha('active', '2026-09-29T12:00:00Z'), null, agora))
      .toEqual({ tipo: 'renova_em', planos: false, acessoAte: null, dias: 2 });
    expect(avisoDaAssinatura(linha('active', daqui10Dias), null, agora))
      .toEqual({ tipo: 'nenhum', planos: false, acessoAte: null, dias: null });
  });
  it('desenvolvedor não vê aviso', () => {
    expect(avisoDaAssinatura({ status: 'active', subscription_type: 'developer', expires_at: null }, null, agora).tipo).toBe('nenhum');
    expect(avisoDaAssinatura(null, { subscription_tier: 'developer', subscribed: true }, agora).tipo).toBe('nenhum');
  });
  it('textos: neutro em carência, Cakto na recusa, fim do acesso no cancelamento', () => {
    const data = '29 de setembro de 2026';
    expect(textoDoAviso(avisoDaAssinatura(linha('active', ontem), null, agora), data))
      .toBe('Aguardando a confirmação da renovação. Seu acesso continua até 29 de setembro de 2026.');
    expect(textoDoAviso(avisoDaAssinatura(linha('past_due', ontem), null, agora), data))
      .toBe('Não recebemos a renovação. Seu acesso continua até 29 de setembro de 2026. '
        + 'Atualize a forma de pagamento na Cakto, pelo link do e-mail da compra.');
    expect(textoDoAviso(avisoDaAssinatura(linha('active', daqui10Dias, '2026-09-20T00:00:00Z'), null, agora), data))
      .toBe('Assinatura cancelada. Seu acesso continua até 29 de setembro de 2026.');
    expect(textoDoAviso(avisoDaAssinatura(linha('active', '2026-09-28T12:00:00Z'), null, agora), data))
      .toBe('Sua assinatura renova em 1 dia.');
    expect(textoDoAviso(avisoDaAssinatura(linha('active', daqui10Dias), null, agora), data)).toBeNull();
    expect(textoDoAviso(avisoDaAssinatura(null, null, agora), data)).toBeNull();
  });
});
