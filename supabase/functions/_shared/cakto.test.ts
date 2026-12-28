import { describe, expect, it } from 'vitest';
import {
  categoryFor, efeitoDoCancelamento, eventoDeOutraAssinatura, identifyPlan, idsDaAssinatura, idsDoEvento, isRefundEvent,
  metadadosDoEvento, normalizePayload, redactPayload, rotaDoEvento, tierFromPlan, valorPago,
} from './cakto';

const evento = (dados: Record<string, unknown>, event = 'purchase_approved') => normalizePayload({ event, data: dados });

describe('cakto: identificação do plano', () => {
  it('reconhece o plan_id enviado nos metadados (novo e antigo)', () => {
    expect(identifyPlan(evento({ metadata: { plan_id: 'empresa_pro_quarterly' } }))?.plan_id).toBe('empresa_pro_quarterly');
    expect(identifyPlan(evento({ metadata: { plan_id: 'pessoal_mais_trimestral' } }))?.plan_id).toBe('pessoal_plus_quarterly');
    expect(identifyPlan(evento({ metadata: { plan_id: 'pessoal_plus_mensal' } }))?.plan_id).toBe('personal_plus_monthly');
    expect(identifyPlan(evento({ metadata: { plan_id: 'personal_plus_annual' } }))?.plan_id).toBe('personal_plus_yearly');
  });

  it('"annual" no lugar de "anual" é o mesmo Pessoal Plus', () => {
    // Nome do produto com outro período: a chave dos metadados precisa valer, sem cair no palpite pelo nome.
    const id = (plan_id: string) =>
      identifyPlan(evento({ metadata: { plan_id }, product: { name: 'Pessoal Plus - Mensal' } }))?.plan_id;
    expect(id('pessoal_mais_anual')).toBe('pessoal_plus_yearly');
    expect(id('pessoal_mais_annual')).toBe('pessoal_plus_yearly');
  });

  it('nome "Financy Empresa Pro - Trimestral" é trimestral de 90 dias', () => {
    expect(identifyPlan(evento({ product: { name: 'Financy Empresa Pro - Trimestral' } }))).toMatchObject({
      plan_id: 'empresa_pro_quarterly', billing_period: 'quarterly', duration_days: 90, subscription_type: 'business',
    });
  });

  it('reconhece o nome exato de plano novo e de plano antigo', () => {
    expect(identifyPlan(evento({ product: { name: 'Pessoal - Mensal' } }))?.plan_id).toBe('pessoal_monthly');
    expect(identifyPlan(evento({ product: { name: 'Super Company - Anual' } }))).toMatchObject({
      plan_id: 'business_enterprise_yearly', plan_name: 'Super Company - Anual', features: { max_empresas: 3 },
    });
    // nome exato antigo vence a regra por palavras ("Plus Pessoal" por palavras seria Pessoal Plus)
    expect(identifyPlan(evento({ product: { name: 'Plus Pessoal - Mensal' } }))).toMatchObject({
      plan_id: 'personal_plus_monthly', features: { max_perfis_pessoais: 1, max_empresas: 0 },
    });
  });

  it('reconhece a oferta antiga pelo id ou pela URL e devolve os limites do plano equivalente', () => {
    expect(identifyPlan(evento({ offer: { id: 'izhudpq' } }))).toMatchObject({
      plan_id: 'business_plus_monthly', features: { max_perfis_pessoais: 1, max_empresas: 1, max_dashboards: 2 },
    });
    expect(identifyPlan(evento({ offer: { id: 'gbmkspq_506803' } }))).toMatchObject({
      plan_id: 'personal_plus_monthly', features: { max_perfis_pessoais: 1, max_empresas: 0, max_dashboards: 1 },
    });
    expect(identifyPlan(evento({ checkoutUrl: 'https://pay.cakto.com.br/t2cpi2a_590702' }))?.plan_id).toBe('business_enterprise_yearly');
  });

  it('plano novo sem link não é identificado por oferta vazia', () => {
    expect(identifyPlan(evento({ offer: { id: '' }, checkoutUrl: '' }))).toBeNull();
  });

  it('corrigido (A-12): "Plano Plus Mensal" é mensal — "plano" não é "ano"', () => {
    expect(identifyPlan(evento({ product: { name: 'Plano Plus Mensal' } }))?.plan_id).toBe('pessoal_plus_monthly');
  });

  it('corrigido (A-12): "Produto … Mensal" não é Pro — "produto" não é "pro"', () => {
    expect(identifyPlan(evento({ product: { name: 'Produto Financy Pessoal Mensal' } }))?.plan_id).toBe('pessoal_monthly');
    expect(identifyPlan(evento({ product: { name: 'Produto Financy Plus Mensal' } }))?.plan_id).toBe('pessoal_plus_monthly');
  });

  it('identifica período anual e plano empresarial por palavras', () => {
    expect(identifyPlan(evento({ offer: { name: 'Financy PRO Empresarial Anual' } }))?.plan_id).toBe('empresa_pro_yearly');
    expect(identifyPlan(evento({ offer: { name: 'Financy Empresa Anual' } }))?.plan_id).toBe('empresa_yearly');
  });

  it('devolve limites e duração do catálogo', () => {
    const plano = identifyPlan(evento({ metadata: { plan_id: 'empresa_pro_mensal' } }));
    expect(plano).toMatchObject({
      duration_days: 30, price: 119.9, features: { max_dashboards: 4, max_perfis_pessoais: 1, max_empresas: 3 },
    });
  });

  it('não chuta quando não reconhece', () => {
    expect(identifyPlan(evento({ product: { name: 'Curso de Excel' } }))).toBeNull();
  });
});

describe('cakto: tier da tabela legada', () => {
  it('planos novos por família e antigos como antes', () => {
    expect(tierFromPlan('pessoal_quarterly')).toBe('plus');
    expect(tierFromPlan('empresa_yearly')).toBe('plus');
    expect(tierFromPlan('pessoal_plus_monthly')).toBe('premium');
    expect(tierFromPlan('empresa_pro_quarterly')).toBe('enterprise');
    expect(tierFromPlan('personal_plus_monthly')).toBe('plus');
    expect(tierFromPlan('business_pro_yearly')).toBe('premium');
  });
});

describe('cakto: valor', () => {
  it('reais continuam reais', () => {
    expect(valorPago(19.9, 19.9)).toBe(19.9);
    expect(valorPago('97.00', 97)).toBe(97);
  });

  it('corrigido (A-12): R$ 1.170,00 não vira R$ 11,70', () => {
    expect(valorPago(1170, 1170)).toBe(1170);
    expect(valorPago('1.170,00', 1170)).toBe(1170);
  });

  it('centavos são convertidos pelo preço de referência', () => {
    expect(valorPago(117000, 1170)).toBe(1170);
    expect(valorPago(4490, 44.9)).toBe(44.9);
  });

  it('valor com cupom continua na unidade certa', () => {
    expect(valorPago(15.92, 19.9)).toBe(15.92);
  });

  it('sem referência trata como reais; inválido vira 0', () => {
    expect(valorPago(250)).toBe(250);
    expect(valorPago('abc', 19.9)).toBe(0);
  });
});

describe('cakto: normalização e categoria', () => {
  it('corrigido (A-12): lê paymentMethod em camelCase', () => {
    expect(evento({ paymentMethod: 'pix' }).paymentMethod).toBe('pix');
  });

  it('categoriza os eventos do contrato', () => {
    expect(categoryFor(evento({}, 'purchase_approved'))).toBe('approved');
    expect(categoryFor(evento({}, 'subscription_renewed'))).toBe('approved');
    expect(categoryFor(evento({}, 'chargeback'))).toBe('cancellation');
    expect(categoryFor(evento({}, 'pix_gerado'))).toBe('pending');
    expect(categoryFor(evento({}, 'subscription_renewal_refused'))).toBe('failed');
    expect(categoryFor(evento({}, 'initiate_checkout'))).toBe('funnel');
    expect(isRefundEvent(evento({}, 'purchase_refunded'))).toBe(true);
    expect(isRefundEvent(evento({}, 'subscription_canceled'))).toBe(false);
  });
});

describe('cakto: log sem dados pessoais', () => {
  it('mascara segredo, documento, telefone, nome e e-mail do cliente; mantém produto e oferta', () => {
    const limpo = redactPayload({
      secret: 's3gr3d0',
      data: {
        customer: { name: 'Maria Souza', email: 'maria@exemplo.com', phone: '11999999999', docNumber: '12345678900' },
        product: { name: 'Plus Pessoal - Mensal' },
        offer: { id: 'gbmkspq', name: 'Plus Mensal' },
        amount: 19.9,
      },
    });
    expect(limpo.secret).toBe('***');
    expect(limpo.data.customer).toEqual({ name: '***', email: 'ma***@exemplo.com', phone: '***', docNumber: '***' });
    expect(limpo.data.product.name).toBe('Plus Pessoal - Mensal');
    expect(limpo.data.offer).toEqual({ id: 'gbmkspq', name: 'Plus Mensal' });
    expect(limpo.data.amount).toBe(19.9);
  });
});

describe('cakto: efeito do cancelamento (D-11)', () => {
  const agora = new Date('2026-09-27T12:00:00Z');
  const futuro = '2026-10-27T12:00:00Z';

  it('estorno e chargeback cortam na hora', () => {
    for (const nome of ['purchase_refunded', 'chargeback']) {
      expect(efeitoDoCancelamento(evento({}, nome), futuro, agora)).toEqual({
        status: 'refunded', cancelled_at: '2026-09-27T12:00:00.000Z', expires_at: '2026-09-27T12:00:00.000Z',
      });
    }
  });
  it('cancelamento simples com período pago mantém o acesso', () => {
    expect(efeitoDoCancelamento(evento({}, 'subscription_canceled'), futuro, agora))
      .toEqual({ status: 'active', cancelled_at: '2026-09-27T12:00:00.000Z' });
  });
  it('cancelamento simples sem vencimento ou vencido encerra', () => {
    for (const expiraEm of [null, '2026-09-26T12:00:00Z', '2026-09-27T12:00:00Z']) {
      expect(efeitoDoCancelamento(evento({}, 'subscription_canceled'), expiraEm, agora))
        .toEqual({ status: 'cancelled', cancelled_at: '2026-09-27T12:00:00.000Z' });
    }
  });
});

describe('cakto: evento de outra assinatura (D-18)', () => {
  it('só quando os dois lados têm ids e nenhum coincide', () => {
    expect(eventoDeOutraAssinatura([], [])).toBe(false);
    expect(eventoDeOutraAssinatura([], ['sub-1'])).toBe(false);
    expect(eventoDeOutraAssinatura(['sub-1'], [])).toBe(false);
    expect(eventoDeOutraAssinatura(['sub-2', 'tx-9'], ['sub-1', 'tx-9'])).toBe(false);
    expect(eventoDeOutraAssinatura(['sub-2', 'tx-9'], ['sub-1', 'tx-1'])).toBe(true);
  });
});

describe('cakto: rota do evento (o tipo conhecido vence o status)', () => {
  it('cancelamento com status paid ou active é parada, não aprovação', () => {
    for (const status of ['paid', 'active', 'approved']) {
      expect(rotaDoEvento(evento({ status }, 'subscription_canceled'))).toBe('cancellation');
      expect(rotaDoEvento(evento({ status }, 'refund'))).toBe('cancellation');
    }
    // status no topo do payload e na assinatura: vale o tipo
    expect(rotaDoEvento(evento({ status: 'paid', subscription: { id: 'sub-1', status: 'canceled' } }, 'subscription_cancelled')))
      .toBe('cancellation');
  });
  it('subscription_created com status active fica no funil, sem ativar', () => {
    expect(rotaDoEvento(evento({ status: 'active' }, 'subscription_created'))).toBe('funnel');
  });
  it('recusa e cobrança pendente seguem o tipo, qualquer que seja o status', () => {
    expect(rotaDoEvento(evento({ status: 'paid' }, 'purchase_refused'))).toBe('failed');
    expect(rotaDoEvento(evento({ status: 'canceled' }, 'subscription_renewal_refused'))).toBe('failed');
    expect(rotaDoEvento(evento({ status: 'paid' }, 'pix_gerado'))).toBe('pending');
    expect(rotaDoEvento(evento({ status: 'paid' }, 'initiate_checkout'))).toBe('funnel');
  });
  it('tipo desconhecido (ou ausente) cai no status', () => {
    expect(rotaDoEvento(evento({ status: 'paid' }, 'evento_novo'))).toBe('approved');
    expect(rotaDoEvento(normalizePayload({ data: { status: 'paid' } }))).toBe('approved');
    expect(rotaDoEvento(evento({ status: 'refunded' }, 'evento_novo'))).toBe('cancellation');
    expect(rotaDoEvento(evento({ status: 'waiting' }, 'evento_novo'))).toBe('unknown');
  });
  it('os eventos do contrato continuam no mesmo caminho', () => {
    expect(rotaDoEvento(evento({}, 'purchase_approved'))).toBe('approved');
    expect(rotaDoEvento(evento({ status: 'canceled' }, 'subscription_renewed'))).toBe('approved');
    expect(rotaDoEvento(evento({}, 'chargeback'))).toBe('cancellation');
    expect(rotaDoEvento(evento({}, 'subscription_expired'))).toBe('cancellation');
  });
  it('a categoria do log é a rota', () => {
    const cancelamentoPago = evento({ status: 'paid' }, 'subscription_canceled');
    expect(categoryFor(cancelamentoPago)).toBe(rotaDoEvento(cancelamentoPago));
    expect(categoryFor(evento({ status: 'active' }, 'subscription_created'))).toBe('funnel');
  });
});

describe('cakto: metadados de cancelamento e recusa (D-18, M14-7)', () => {
  // Assinatura gravada pelo pagamento aprovado: pedido tx-1 da assinatura sub-1.
  const gravada = { cakto_subscription_id: 'sub-1', metadata: { transaction_id: 'tx-1', subscription_id: 'sub-1', offer_id: 'of' } };

  it('o id do evento vai em last_event_transaction_id; transaction_id continua o do pagamento aprovado', () => {
    const cancelamento = evento({ id: 'tx-cancel', status: 'canceled', subscription: { id: 'sub-1' } }, 'subscription_canceled');
    expect(metadadosDoEvento(gravada.metadata, cancelamento, { processed_at: 'agora' })).toEqual({
      transaction_id: 'tx-1', subscription_id: 'sub-1', offer_id: 'of',
      last_event: 'subscription_canceled', last_event_transaction_id: 'tx-cancel', processed_at: 'agora',
    });
    expect(metadadosDoEvento(null, cancelamento)).toEqual({ last_event: 'subscription_canceled', last_event_transaction_id: 'tx-cancel' });
  });
  it('estorno do pedido aprovado sem subscription.id, depois de um cancelamento, ainda é da mesma assinatura', () => {
    const cancelamento = evento({ id: 'tx-cancel', subscription: { id: 'sub-1' } }, 'subscription_canceled');
    const depois = { ...gravada, metadata: metadadosDoEvento(gravada.metadata, cancelamento) };
    const estorno = evento({ id: 'tx-1' }, 'refund');
    expect(idsDoEvento(estorno)).toEqual(['tx-1']);
    expect(idsDaAssinatura(depois)).toEqual(['sub-1', 'tx-1', 'sub-1']);
    expect(eventoDeOutraAssinatura(idsDoEvento(estorno), idsDaAssinatura(depois))).toBe(false);
  });
  it('evento de outra assinatura continua reconhecido', () => {
    const antigo = evento({ id: 'tx-0', subscription: { id: 'sub-0' } }, 'subscription_canceled');
    expect(eventoDeOutraAssinatura(idsDoEvento(antigo), idsDaAssinatura(gravada))).toBe(true);
    expect(idsDaAssinatura({ cakto_subscription_id: null, metadata: null })).toEqual([]);
  });
});
