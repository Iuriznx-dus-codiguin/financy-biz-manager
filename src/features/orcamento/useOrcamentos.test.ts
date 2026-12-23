import { describe, expect, it, vi } from 'vitest';
import { deLinhaOrcamento } from './useOrcamentos';

// Só o mapeador é testado: o cliente real exige as variáveis de ambiente.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const linha = {
  id: 'o1', dashboard_id: 'd1', categoria: 'outros', categoria_personalizada: 'Pets', valor_mensal: '250.50',
};

describe('deLinhaOrcamento', () => {
  it('converte o valor em texto para número', () => {
    expect(deLinhaOrcamento(linha)).toEqual({
      id: 'o1', dashboard_id: 'd1', categoria: 'outros', categoria_personalizada: 'Pets', valor_mensal: 250.5,
    });
  });

  it("categoria personalizada nula vira ''", () => {
    expect(deLinhaOrcamento({ ...linha, categoria_personalizada: null }).categoria_personalizada).toBe('');
  });
});
