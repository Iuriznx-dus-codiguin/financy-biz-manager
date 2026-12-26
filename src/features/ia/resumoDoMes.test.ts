import { describe, expect, it } from 'vitest';
import { mesDoResumo, planosComRecurso, planosQueIncluem, situacaoDoErro } from './resumoDoMes';

describe('mesDoResumo', () => {
  it('dá o dia 1 do mês atual ou do anterior, virando o ano', () => {
    expect(mesDoResumo('atual', '2027-01-10')).toBe('2027-01-01');
    expect(mesDoResumo('anterior', '2027-01-10')).toBe('2026-12-01');
    expect(mesDoResumo('anterior', '2026-03-31')).toBe('2026-02-01');
  });
});

describe('situacaoDoErro', () => {
  it('separa o bloqueio pelo plano e o limite diário dos outros erros', () => {
    expect(situacaoDoErro('RECURSO_DO_PLANO')).toBe('bloqueado');
    expect(situacaoDoErro('LIMITE_ATINGIDO')).toBe('limite');
    expect(situacaoDoErro('IA_SOBRECARREGADA')).toBe('erro');
    expect(situacaoDoErro(undefined)).toBe('erro');
  });
});

describe('planosComRecurso', () => {
  it('lista os nomes das famílias do catálogo', () => {
    expect(planosComRecurso('ia_avancada')).toEqual(['Pessoal Plus', 'Empresa Pro']);
    expect(planosComRecurso('ia_avancada', 'business')).toEqual(['Empresa Pro']);
  });
});

describe('planosQueIncluem', () => {
  it('usa o singular quando só um plano inclui o recurso', () => {
    expect(planosQueIncluem('ia_avancada', 'business')).toBe('do plano Empresa Pro');
    expect(planosQueIncluem('ia_avancada')).toBe('dos planos Pessoal Plus e Empresa Pro');
  });
});
