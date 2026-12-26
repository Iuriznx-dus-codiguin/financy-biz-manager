import { describe, expect, it } from 'vitest';
import {
  BARRA_INFERIOR, BUSINESS_ONLY_SECTIONS, MENU_CONTA, MENU_ITEMS, MENU_POR_MODO, SECTION_TO_ROUTE,
  destinoDeRelatorios, isBusinessOnlySection, isSectionAllowedWhenBlocked, REDIRECIONAMENTOS, itensDaBarra, itensDaConta, itensDoMenu, rotuloDoMenu,
} from './rotas';

const ids = (itens: { id: string }[]) => itens.map((i) => i.id);

describe('menus por modo', () => {
  it('toda entrada dos menus existe em MENU_ITEMS e tem rota', () => {
    const todos = new Set(MENU_ITEMS.map((i) => i.id));
    for (const id of [...MENU_POR_MODO.personal, ...MENU_POR_MODO.business, ...MENU_CONTA]) {
      expect(todos.has(id), id).toBe(true);
      expect(SECTION_TO_ROUTE[id], id).toBeTruthy();
    }
  });

  it('o pessoal não tem seções só empresariais e o empresarial tem todas', () => {
    for (const id of BUSINESS_ONLY_SECTIONS) {
      expect(MENU_POR_MODO.personal).not.toContain(id);
      expect(MENU_POR_MODO.business).toContain(id);
    }
  });

  it('mantém a ordem da lista e devolve os itens completos', () => {
    expect(ids(itensDoMenu('personal'))).toEqual(MENU_POR_MODO.personal);
    expect(ids(itensDoMenu('business'))).toEqual(MENU_POR_MODO.business);
    expect(itensDoMenu('personal')[0].label).toBe('Início');
  });

  it('sem perfil carregado mostra o menu completo', () => {
    expect(ids(itensDoMenu(null))).toEqual(MENU_POR_MODO.business);
    expect(ids(itensDoMenu(undefined))).toEqual(MENU_POR_MODO.business);
  });

  it('o grupo Conta é o mesmo nos dois modos', () => {
    expect(ids(itensDaConta())).toEqual(['assinatura', 'configuracoes', 'ajuda', 'suporte']);
  });

  it('usa o vocabulário pessoal onde ele existe', () => {
    const metas = MENU_ITEMS.find((i) => i.id === 'metas')!;
    expect(rotuloDoMenu(metas, 'personal')).toBe('Objetivos');
    expect(rotuloDoMenu(metas, 'business')).toBe('Metas');
  });

  it('o menu pessoal são exatamente os 7 itens do spec', () => {
    expect(MENU_POR_MODO.personal).toEqual(['painel', 'lancamentos', 'contas', 'orcamento', 'metas', 'relatorios', 'agentes-ia']);
  });

  it('categorias saiu dos dois menus (fica em Configurações), mas a rota antiga continua mapeada', () => {
    expect(MENU_POR_MODO.personal).not.toContain('categorias');
    expect(MENU_POR_MODO.business).not.toContain('categorias');
    expect(MENU_ITEMS.map((i) => i.id)).not.toContain('categorias');
    expect(SECTION_TO_ROUTE.categorias).toBe('/categorias');
  });

  it('impostos saiu do pessoal e continua no empresarial', () => {
    expect(MENU_POR_MODO.personal).not.toContain('impostos');
    expect(MENU_POR_MODO.business).toContain('impostos');
  });
});

describe('barra inferior', () => {
  it('tem 3 itens que existem no menu do próprio modo', () => {
    for (const modo of ['personal', 'business'] as const) {
      expect(BARRA_INFERIOR[modo]).toHaveLength(3);
      for (const id of BARRA_INFERIOR[modo]) expect(MENU_POR_MODO[modo]).toContain(id);
      expect(ids(itensDaBarra(modo))).toEqual(BARRA_INFERIOR[modo]);
    }
  });
});

describe('orçamento', () => {
  it('entra no menu pessoal depois de contas, com rota própria', () => {
    expect(MENU_POR_MODO.personal[MENU_POR_MODO.personal.indexOf('contas') + 1]).toBe('orcamento');
    expect(SECTION_TO_ROUTE.orcamento).toBe('/orcamento');
    expect(MENU_ITEMS.find((i) => i.id === 'orcamento')?.label).toBe('Orçamento');
  });

  it('está na barra inferior pessoal e não entra no empresarial', () => {
    expect(BARRA_INFERIOR.personal).toEqual(['painel', 'lancamentos', 'orcamento']);
    expect(MENU_POR_MODO.business).not.toContain('orcamento');
  });

  it('fica bloqueado sem assinatura ativa', () => {
    expect(isSectionAllowedWhenBlocked('orcamento')).toBe(false);
  });
});

describe('fluxo de caixa', () => {
  it('é exclusivo do empresarial, tem rota e fica bloqueado sem assinatura', () => {
    expect(SECTION_TO_ROUTE['fluxo-caixa']).toBe('/fluxo-caixa');
    expect(isBusinessOnlySection('fluxo-caixa')).toBe(true);
    expect(isSectionAllowedWhenBlocked('fluxo-caixa')).toBe(false);
    expect(MENU_ITEMS.find((i) => i.id === 'fluxo-caixa')).toMatchObject({ label: 'Fluxo de caixa', businessOnly: true });
  });
});

describe('DRE', () => {
  it('é exclusiva do empresarial, tem rota e fica bloqueada sem assinatura', () => {
    expect(SECTION_TO_ROUTE.dre).toBe('/dre');
    expect(isBusinessOnlySection('dre')).toBe(true);
    expect(isSectionAllowedWhenBlocked('dre')).toBe(false);
    expect(MENU_ITEMS.find((i) => i.id === 'dre')).toMatchObject({ label: 'DRE', businessOnly: true });
    expect(MENU_POR_MODO.personal).not.toContain('dre');
  });
});

describe('cadastros', () => {
  it('é exclusivo do empresarial, tem rota e fica bloqueado sem assinatura', () => {
    expect(SECTION_TO_ROUTE.cadastros).toBe('/cadastros');
    expect(isBusinessOnlySection('cadastros')).toBe(true);
    expect(isSectionAllowedWhenBlocked('cadastros')).toBe(false);
    expect(MENU_ITEMS.find((i) => i.id === 'cadastros')).toMatchObject({ label: 'Cadastros', businessOnly: true });
    expect(MENU_POR_MODO.personal).not.toContain('cadastros');
  });
});

describe('menu empresarial', () => {
  it('são os 8 itens do spec, na ordem', () => {
    expect(MENU_POR_MODO.business).toEqual(
      ['painel', 'lancamentos', 'contas', 'fluxo-caixa', 'dre', 'impostos', 'cadastros', 'agentes-ia'],
    );
    expect(MENU_ITEMS.find((i) => i.id === 'impostos')?.label).toBe('Impostos');
  });

  it('a barra inferior tem Início, Lançamentos e Fluxo de caixa', () => {
    expect(BARRA_INFERIOR.business).toEqual(['painel', 'lancamentos', 'fluxo-caixa']);
  });

  it('as seções só empresariais são as três telas novas, cada uma com rota', () => {
    expect([...BUSINESS_ONLY_SECTIONS]).toEqual(['fluxo-caixa', 'dre', 'cadastros']);
    for (const id of BUSINESS_ONLY_SECTIONS) expect(SECTION_TO_ROUTE[id], id).toBe(`/${id}`);
  });

  it('nenhum item aponta para as telas removidas', () => {
    expect(Object.values(SECTION_TO_ROUTE)).not.toContain('/fechamento');
    expect(Object.values(SECTION_TO_ROUTE)).not.toContain('/equipe');
    expect(MENU_ITEMS.map((i) => i.id)).not.toContain('fechamento');
    expect(MENU_ITEMS.map((i) => i.id)).not.toContain('equipe');
  });
});

describe('redirecionamentos das telas que saíram', () => {
  it('cobrem os cinco endereços antigos', () => {
    expect(REDIRECIONAMENTOS).toEqual([
      { de: '/receitas', para: '/lancamentos?tipo=receita' },
      { de: '/despesas', para: '/lancamentos?tipo=despesa' },
      { de: '/equipe', para: '/cadastros?aba=folha' },
      { de: '/fechamento', para: '/fluxo-caixa' },
      { de: '/categorias', para: '/configuracoes#categorias' },
    ]);
  });

  it('Relatórios vira DRE no empresarial e continua no pessoal', () => {
    expect(destinoDeRelatorios('business')).toBe('/dre');
    expect(destinoDeRelatorios('personal')).toBeNull();
  });
});
