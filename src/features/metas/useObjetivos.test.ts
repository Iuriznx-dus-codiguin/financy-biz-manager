import { describe, expect, it, vi } from 'vitest';
import { deLinhaAporte, deLinhaObjetivo } from './useObjetivos';

// Só os mapeadores são testados: o cliente real exige as variáveis de ambiente.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const meta = {
  id: 'm1', titulo: 'Viagem', valor_meta: '5000.00', valor_atual: '1250.75', prazo: '2027-06-30',
  conta_id: 'c1', created_at: '2026-12-01T12:00:00+00:00',
};

const aporte = { id: 'a1', meta_id: 'm1', valor: '-35.90', data: '2026-12-10', transferencia_id: 't1' };

describe('deLinhaObjetivo', () => {
  it('converte os valores em texto para número e mantém a conta', () => {
    expect(deLinhaObjetivo(meta)).toEqual({
      id: 'm1', titulo: 'Viagem', valor_meta: 5000, valor_atual: 1250.75, prazo: '2027-06-30', conta_id: 'c1',
      created_at: '2026-12-01T12:00:00+00:00',
    });
  });

  it('conta ausente ou nula vira null', () => {
    const { conta_id: _conta, ...semConta } = meta;
    void _conta;
    expect(deLinhaObjetivo(semConta).conta_id).toBeNull();
    expect(deLinhaObjetivo({ ...meta, conta_id: null }).conta_id).toBeNull();
  });
});

describe('deLinhaAporte', () => {
  it('converte o valor (resgate é negativo) e mantém a transferência', () => {
    expect(deLinhaAporte(aporte)).toEqual({
      id: 'a1', meta_id: 'm1', valor: -35.9, data: '2026-12-10', transferencia_id: 't1',
    });
  });

  it('sem transferência, fica null', () => {
    expect(deLinhaAporte({ ...aporte, transferencia_id: null }).transferencia_id).toBeNull();
  });
});
