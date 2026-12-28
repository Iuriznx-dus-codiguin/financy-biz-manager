import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const { validateAndNormalizePhone } = await import('./evolutionPhoneValidation');
const normalizado = (entrada: string) => validateAndNormalizePhone(entrada).normalized;

describe('validateAndNormalizePhone com o DDD 55 (RS)', () => {
  it('celular: o DDD não é confundido com o código do país duplicado', () => {
    expect(validateAndNormalizePhone('+5555999998888')).toMatchObject({
      isValid: true, normalized: '+5555999998888', corrections: [],
    });
  });
  it('fixo', () => {
    expect(normalizado('555533334444')).toBe('+555533334444');
  });
  it('código do país duplicado continua sendo normalizado', () => {
    expect(normalizado('+55551199998888')).toBe('+551199998888');
    expect(normalizado('+555555999998888')).toBe('+5555999998888');
  });
  it('número comum fica intacto', () => {
    expect(normalizado('5511999998888')).toBe('+5511999998888');
  });
});
