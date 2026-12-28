import { describe, expect, it } from 'vitest';
import {
  economiaDoPeriodo, familiasComRecurso, FAMILIAS, listaEmPortugues, NOMES_DOS_RECURSOS, nomeComercial, PERIODOS, planoDaFamilia, planoPorId, PLANOS,
  PLANOS_A_VENDA, planoPorNomeAproximado, planoPorNomeCompleto, resumoDosPlanos,
} from './planos';

const preco = (id: string) => planoPorId(id)!.preco;

describe('catálogo novo', () => {
  it('vende 12 planos com os preços aprovados (spec §6.2)', () => {
    expect(PLANOS_A_VENDA).toHaveLength(12);
    expect(PLANOS_A_VENDA.map((p) => [p.id, p.preco])).toEqual([
      ['pessoal_monthly', 24.9], ['pessoal_quarterly', 59.9], ['pessoal_yearly', 179.9],
      ['pessoal_plus_monthly', 39.9], ['pessoal_plus_quarterly', 97.9], ['pessoal_plus_yearly', 299.9],
      ['empresa_monthly', 59.9], ['empresa_quarterly', 149.9], ['empresa_yearly', 499.9],
      ['empresa_pro_monthly', 119.9], ['empresa_pro_quarterly', 299.9], ['empresa_pro_yearly', 999.9],
    ]);
  });

  it('durações de 30, 90 e 365 dias e chaves da Cakto sem colidir com as legadas', () => {
    expect(PERIODOS.map((p) => [p.id, p.meses])).toEqual([['monthly', 1], ['quarterly', 3], ['yearly', 12]]);
    expect(PLANOS_A_VENDA.filter((p) => p.periodo === 'monthly').every((p) => p.duracaoDias === 30)).toBe(true);
    expect(PLANOS_A_VENDA.filter((p) => p.periodo === 'quarterly').every((p) => p.duracaoDias === 90)).toBe(true);
    expect(PLANOS_A_VENDA.filter((p) => p.periodo === 'yearly').every((p) => p.duracaoDias === 365)).toBe(true);
    expect(planoPorId('pessoal_plus_quarterly')?.chaveCakto).toBe('pessoal_mais_trimestral');
    const chaves = PLANOS.map((p) => p.chaveCakto);
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it('limites por tipo de perfil; max_dashboards é a soma', () => {
    const limites = (id: string) => planoPorId(id)!.limites;
    expect(limites('pessoal_monthly')).toMatchObject({ max_perfis_pessoais: 1, max_empresas: 0, max_dashboards: 1, team_members: 1 });
    expect(limites('pessoal_plus_yearly')).toMatchObject({ max_perfis_pessoais: 3, max_empresas: 0, max_dashboards: 3 });
    expect(limites('empresa_quarterly')).toMatchObject({ max_perfis_pessoais: 1, max_empresas: 1, max_dashboards: 2, team_members: -1 });
    expect(limites('empresa_pro_monthly')).toMatchObject({
      max_perfis_pessoais: 1, max_empresas: 3, max_dashboards: 4, ai_requests_per_month: -1, whatsapp_integration: true,
    });
  });

  it('recursos por família', () => {
    const recursos = (id: string) => planoPorId(id)!.recursos;
    expect(recursos('pessoal_monthly')).toEqual([]);
    expect(recursos('pessoal_plus_monthly')).toEqual(['ia_avancada']);
    expect(recursos('empresa_monthly')).toEqual([]);
    expect(recursos('empresa_pro_monthly')).toEqual(['ia_avancada', 'exportacao_contador']);
    expect(familiasComRecurso('ia_avancada')).toEqual(['Pessoal Plus', 'Empresa Pro']);
    expect(familiasComRecurso('exportacao_contador')).toEqual(['Empresa Pro']);
  });

  it('quem assina um plano de empresa só vê planos de empresa', () => {
    expect(familiasComRecurso('ia_avancada', 'business')).toEqual(['Empresa Pro']);
    expect(familiasComRecurso('ia_avancada', 'personal')).toEqual(['Pessoal Plus', 'Empresa Pro']);
    expect(familiasComRecurso('ia_avancada', undefined)).toEqual(['Pessoal Plus', 'Empresa Pro']);
  });

  it('o nome de cada recurso é um só, o mesmo dos cards de plano', () => {
    expect(NOMES_DOS_RECURSOS).toEqual({ ia_avancada: 'IA avançada', exportacao_contador: 'Exportação para o contador' });
    const nomes = (id: string) => FAMILIAS.find((f) => f.id === id)!.itens.map((i) => i.nome);
    expect(nomes('empresa_pro')).toEqual(expect.arrayContaining(Object.values(NOMES_DOS_RECURSOS)));
  });

  it('nenhum plano novo é legado; sem link de checkout até o dono enviar', () => {
    expect(PLANOS_A_VENDA.some((p) => p.legado)).toBe(false);
    expect(PLANOS_A_VENDA.every((p) => p.checkoutUrl === '' && p.ofertasCakto.length === 0)).toBe(true);
  });
});

describe('planos antigos', () => {
  const legados = PLANOS.filter((p) => p.legado);

  it('são 10, ficam fora da venda e herdam os limites do equivalente', () => {
    expect(legados).toHaveLength(10);
    expect(PLANOS).toHaveLength(22);
    for (const legado of legados) {
      const equivalente = planoPorId(legado.equivalente);
      expect(equivalente, legado.id).toBeTruthy();
      expect(equivalente!.legado).toBe(false);
      expect(legado.limites).toEqual(equivalente!.limites);
      expect(legado.periodo).toBe(equivalente!.periodo);
      expect(PLANOS_A_VENDA).not.toContain(legado);
    }
  });

  it('mantêm id, nome completo, oferta e preço de produção', () => {
    expect(planoPorId('business_enterprise_yearly')).toMatchObject({ preco: 1170, duracaoDias: 365, equivalente: 'empresa_pro_yearly' });
    expect(planoPorId('personal_plus_monthly')).toMatchObject({ equivalente: 'pessoal_monthly', nomeCompleto: 'Plus Pessoal - Mensal' });
    expect(planoPorId('personal_plus_monthly')?.ofertasCakto).toContain('gbmkspq');
    expect(planoPorNomeCompleto('Plus Pessoal - Mensal')?.id).toBe('personal_plus_monthly');
  });

  it('nenhum perde recurso que tinha: Plus Empresarial segue com IA avançada', () => {
    expect(planoPorId('business_plus_monthly')?.recursos).toContain('ia_avancada');
    expect(planoPorId('business_enterprise_monthly')?.recursos).toContain('exportacao_contador');
  });
});

describe('economiaDoPeriodo', () => {
  it('desconto contra meses × mensal da família', () => {
    expect(economiaDoPeriodo(planoPorId('pessoal_monthly')!)).toBe(0);
    expect(economiaDoPeriodo(planoPorId('pessoal_quarterly')!)).toBe(20); // 59,90 vs 74,70
    expect(economiaDoPeriodo(planoPorId('pessoal_yearly')!)).toBe(40);
    expect(economiaDoPeriodo(planoPorId('empresa_pro_yearly')!)).toBe(Math.round((1 - preco('empresa_pro_yearly') / (12 * preco('empresa_pro_monthly'))) * 100));
  });
  it('plano antigo não tem selo de economia', () => {
    expect(economiaDoPeriodo(planoPorId('personal_plus_yearly')!)).toBe(0);
  });
});

describe('textos de venda', () => {
  it('nome comercial com período', () => {
    expect(nomeComercial(planoPorId('pessoal_plus_quarterly')!)).toBe('Pessoal Plus (trimestral)');
    expect(nomeComercial(planoPorId('empresa_monthly')!)).toBe('Empresa (mensal)');
    expect(nomeComercial(planoPorId('empresa_pro_yearly')!)).toBe('Empresa Pro (anual)');
  });

  it('quatro famílias, sem a palavra "ilimitado"', () => {
    expect(FAMILIAS.map((f) => f.id)).toEqual(['pessoal', 'pessoal_plus', 'empresa', 'empresa_pro']);
    expect(FAMILIAS.find((f) => f.id === 'pessoal_plus')?.destaque).toBe('popular');
    expect(FAMILIAS.find((f) => f.id === 'empresa')?.destaque).toBe('recomendado');
    expect(JSON.stringify(FAMILIAS)).not.toMatch(/ilimitad/i);
    const texto = (id: string) => FAMILIAS.find((f) => f.id === id)!.itens.map((i) => `${i.nome}: ${i.valor}`);
    expect(texto('pessoal')).toContain('Perfis pessoais: 1');
    expect(texto('empresa_pro')).toContain('Empresas: 3');
    expect(texto('pessoal_plus').some((t) => t.startsWith('IA avançada'))).toBe(true);
    expect(texto('pessoal').some((t) => t.startsWith('IA avançada'))).toBe(false);
    expect(texto('empresa_pro').some((t) => t.startsWith('Exportação para o contador'))).toBe(true);
    expect(texto('empresa').some((t) => t.startsWith('Exportação para o contador'))).toBe(false);
  });

  it('planoDaFamilia só devolve planos à venda', () => {
    expect(planoDaFamilia('pessoal_plus', 'quarterly')?.id).toBe('pessoal_plus_quarterly');
  });

  it('resumo lista só os planos à venda, com /mês, /trimestre e /ano', () => {
    const resumo = resumoDosPlanos((v) => `R$ ${v}`);
    expect(resumo.split('\n')).toHaveLength(4);
    expect(resumo).toMatch(/\/mês.*\/trimestre.*\/ano/);
    expect(resumo).not.toMatch(/Plus Pessoal|Super Company|ilimitad/i);
  });
});

describe('listaEmPortugues', () => {
  it('junta com vírgulas e "e"', () => {
    expect(listaEmPortugues([])).toBe('');
    expect(listaEmPortugues(['A'])).toBe('A');
    expect(listaEmPortugues(['A', 'B', 'C'])).toBe('A, B e C');
  });
});

describe('planoPorNomeAproximado', () => {
  it('reconhece acentos, caixa e período por palavras inteiras', () => {
    expect(planoPorNomeAproximado('PLANO PRO EMPRESARIAL ANUAL')?.id).toBe('empresa_pro_yearly');
    expect(planoPorNomeAproximado('Financy Plus pessoal')?.id).toBe('pessoal_plus_monthly');
    expect(planoPorNomeAproximado('Super Company - Anual')?.id).toBe('empresa_pro_yearly');
    expect(planoPorNomeAproximado('Financy Empresa Pro - Trimestral')?.id).toBe('empresa_pro_quarterly');
    expect(planoPorNomeAproximado('Financy Empresa trimestre')?.id).toBe('empresa_quarterly');
    expect(planoPorNomeAproximado('Pessoal - Mensal')?.id).toBe('pessoal_monthly');
    expect(planoPorNomeAproximado('')).toBeNull();
    expect(planoPorNomeAproximado('Curso de Excel')).toBeNull();
  });
});
