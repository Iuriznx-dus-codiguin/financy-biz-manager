import { describe, expect, it } from 'vitest';
import {
  CATEGORIAS,
  categoriaDoCatalogo,
  categoriasDo,
  ehNaoClassificada,
  grupoDreDe,
  grupoPadrao,
  gruposPermitidos,
  nomeDaCategoria,
  ROTULO_GRUPO_DRE,
  type GrupoDre,
  type TipoLancamento,
  type TipoPerfil,
} from './categorias.ts';

// Tabela do spec §8.4: [tipo, slug, grupo]
const EMPRESARIAL: [TipoLancamento, string, GrupoDre][] = [
  ['receita', 'vendas', 'receita_bruta'],
  ['receita', 'servicos', 'receita_bruta'],
  ['receita', 'outros', 'receita_bruta'],
  ['despesa', 'impostos', 'impostos_vendas'],
  ['despesa', 'fornecedores', 'custos_variaveis'],
  ['despesa', 'mercadorias-insumos', 'custos_variaveis'],
  ['despesa', 'comissoes', 'custos_variaveis'],
  ['despesa', 'taxas-cartao-plataformas', 'custos_variaveis'],
  ['despesa', 'frete', 'custos_variaveis'],
  ['despesa', 'salarios', 'pessoal'],
  ['despesa', 'encargos-beneficios', 'pessoal'],
  ['despesa', 'pro-labore', 'pro_labore'],
  ['despesa', 'aluguel', 'ocupacao'],
  ['despesa', 'energia-agua-internet', 'ocupacao'],
  ['despesa', 'tecnologia', 'administrativas'],
  ['despesa', 'outros', 'administrativas'],
  ['despesa', 'contabilidade', 'administrativas'],
  ['despesa', 'taxas-licencas', 'administrativas'],
  ['despesa', 'marketing', 'marketing'],
  ['receita', 'juros-rendimentos', 'financeiro'],
  ['despesa', 'tarifas-bancarias', 'financeiro'],
  ['despesa', 'juros-multas', 'financeiro'],
  ['despesa', 'irpj-csll', 'irpj_csll'],
  ['receita', 'emprestimos-recebidos', 'abaixo_da_linha'],
  ['receita', 'aportes-socios', 'abaixo_da_linha'],
  ['despesa', 'distribuicao-lucros', 'abaixo_da_linha'],
  ['despesa', 'investimentos', 'abaixo_da_linha'],
  ['despesa', 'emprestimos-pagos', 'abaixo_da_linha'],
];

const PESSOAL: [TipoLancamento, string][] = [
  ['receita', 'salario'], ['receita', 'renda-extra'], ['receita', 'vendas-pessoais'], ['receita', 'outros'],
  ['receita', 'pro-labore-lucros'], ['receita', 'rendimentos'], ['receita', 'reembolsos'],
  ['despesa', 'alimentacao'], ['despesa', 'moradia'], ['despesa', 'transporte'], ['despesa', 'educacao'],
  ['despesa', 'saude'], ['despesa', 'lazer'], ['despesa', 'outros'], ['despesa', 'contas-da-casa'],
  ['despesa', 'assinaturas'], ['despesa', 'compras'], ['despesa', 'cuidados-pessoais'],
  ['despesa', 'impostos-taxas'], ['despesa', 'dividas'], ['despesa', 'viagens'],
];

describe('catálogo de categorias', () => {
  it('todos os slugs do spec existem com o grupo certo', () => {
    for (const [tipo, slug, grupo] of EMPRESARIAL) {
      expect(categoriaDoCatalogo('business', tipo, slug)?.grupoDre, `${tipo}/${slug}`).toBe(grupo);
    }
    for (const [tipo, slug] of PESSOAL) {
      expect(categoriaDoCatalogo('personal', tipo, slug), `${tipo}/${slug}`).not.toBeNull();
    }
    expect(CATEGORIAS.filter((c) => c.perfil === 'business')).toHaveLength(EMPRESARIAL.length);
    expect(CATEGORIAS.filter((c) => c.perfil === 'personal')).toHaveLength(PESSOAL.length);
  });

  it('slugs atuais continuam', () => {
    for (const s of ['vendas', 'servicos', 'juros-rendimentos', 'outros']) {
      expect(categoriaDoCatalogo('business', 'receita', s)).not.toBeNull();
    }
    for (const s of ['fornecedores', 'marketing', 'tecnologia', 'impostos', 'salarios', 'aluguel', 'outros']) {
      expect(categoriaDoCatalogo('business', 'despesa', s)).not.toBeNull();
    }
    for (const s of ['salario', 'renda-extra', 'vendas-pessoais', 'outros']) {
      expect(categoriaDoCatalogo('personal', 'receita', s)).not.toBeNull();
    }
    for (const s of ['alimentacao', 'moradia', 'transporte', 'educacao', 'saude', 'lazer', 'outros']) {
      expect(categoriaDoCatalogo('personal', 'despesa', s)).not.toBeNull();
    }
  });

  it('outros: receita PJ é receita bruta e despesa PJ é administrativa', () => {
    expect(grupoDreDe('receita', 'outros')).toBe('receita_bruta');
    expect(grupoDreDe('despesa', 'outros')).toBe('administrativas');
  });

  it('desconhecida vira não classificada', () => {
    expect(grupoDreDe('despesa', 'Mercado livre')).toBe('nao_classificado');
    expect(ehNaoClassificada('business', 'despesa', 'combustivel')).toBe(true);
    expect(ehNaoClassificada('business', 'despesa', 'frete')).toBe(false);
  });

  it('slug pessoal no catálogo empresarial também é não classificado', () => {
    expect(grupoDreDe('despesa', 'alimentacao')).toBe('nao_classificado');
    expect(ehNaoClassificada('business', 'despesa', 'alimentacao')).toBe(true);
    expect(ehNaoClassificada('personal', 'despesa', 'alimentacao')).toBe(false);
  });

  it('personalizada usa o grupo escolhido', () => {
    const lista = [{ nome: 'Software', tipo: 'despesa' as const, grupo_dre: 'marketing' as const }];
    expect(grupoDreDe('despesa', 'outros', 'Software', lista)).toBe('marketing');
  });

  it('personalizada sem grupo cai no padrão do tipo', () => {
    const despesa = [{ nome: 'Software', tipo: 'despesa' as const }];
    const receita = [{ nome: 'Royalties', tipo: 'receita' as const, grupo_dre: null }];
    expect(grupoDreDe('despesa', 'xyz', 'Software', despesa)).toBe('administrativas');
    expect(grupoDreDe('receita', 'xyz', 'Royalties', receita)).toBe('receita_bruta');
  });

  it('personalizada é classificada quando está na lista (ou a lista não foi dada)', () => {
    const lista = [{ nome: 'Software', tipo: 'despesa' as const }];
    expect(ehNaoClassificada('business', 'despesa', 'xyz', 'Software', lista)).toBe(false);
    expect(ehNaoClassificada('business', 'despesa', 'xyz', 'Software')).toBe(false);
    expect(ehNaoClassificada('business', 'despesa', 'xyz', 'Outra', lista)).toBe(true);
  });

  it('lançamento antigo, com o nome da personalizada em `categoria`, usa o grupo dela', () => {
    const lista = [
      { nome: 'Brindes', tipo: 'ambos' as const, grupo_dre: 'abaixo_da_linha' as const },
      { nome: 'Brindes', tipo: 'despesa' as const, grupo_dre: 'marketing' as const },
      { nome: 'Royalties', tipo: 'receita' as const, grupo_dre: 'financeiro' as const },
      { nome: 'frete', tipo: 'despesa' as const, grupo_dre: 'marketing' as const },
    ];
    expect(grupoDreDe('despesa', 'Brindes', null, lista)).toBe('marketing');
    expect(grupoDreDe('receita', 'Brindes', '', lista)).toBe('abaixo_da_linha');
    expect(ehNaoClassificada('business', 'despesa', 'Brindes', null, lista)).toBe(false);
    // De outro tipo não vale, nem na DRE nem na lista.
    expect(grupoDreDe('despesa', 'Royalties', null, lista)).toBe('nao_classificado');
    expect(ehNaoClassificada('business', 'despesa', 'Royalties', null, lista)).toBe(true);
    // Slug do catálogo continua sendo o do catálogo.
    expect(grupoDreDe('despesa', 'frete', null, lista)).toBe('custos_variaveis');
    // No pessoal o nome antigo também conta como classificado.
    expect(ehNaoClassificada('personal', 'despesa', 'Brindes', undefined, lista)).toBe(false);
  });

  it('pessoal não tem grupo DRE', () => {
    const pessoais = CATEGORIAS.filter((c) => c.perfil === 'personal');
    expect(pessoais.length).toBeGreaterThan(0);
    for (const c of pessoais) expect(c.grupoDre).toBeNull();
  });

  it('nomeDaCategoria: slug nao-classificado mostra "Não classificado"', () => {
    expect(nomeDaCategoria('business', 'despesa', 'nao-classificado')).toBe('Não classificado');
    expect(ehNaoClassificada('business', 'despesa', 'nao-classificado')).toBe(true);
  });

  it('nomeDaCategoria: catálogo, personalizada ou o próprio texto', () => {
    expect(nomeDaCategoria('business', 'despesa', 'frete')).toBe('Frete');
    expect(nomeDaCategoria('business', 'despesa', 'outros', 'Software')).toBe('Software');
    expect(nomeDaCategoria('business', 'despesa', 'Mercado livre')).toBe('Mercado livre');
    // Slug do outro perfil: usa o nome do catálogo dele; "não classificada" continua valendo.
    expect(nomeDaCategoria('business', 'despesa', 'alimentacao')).toBe(categoriasDo('personal', 'despesa').find((c) => c.slug === 'alimentacao')?.nome);
    expect(nomeDaCategoria('business', 'despesa', 'alimentacao')).not.toBe('alimentacao');
    expect(ehNaoClassificada('business', 'despesa', 'alimentacao')).toBe(true);
  });

  it('categoriasDo filtra por perfil e tipo, sem slugs repetidos', () => {
    const combinacoes: [TipoPerfil, TipoLancamento][] = [
      ['business', 'receita'], ['business', 'despesa'], ['personal', 'receita'], ['personal', 'despesa'],
    ];
    for (const [perfil, tipo] of combinacoes) {
      const lista = categoriasDo(perfil, tipo);
      expect(lista.length).toBeGreaterThan(0);
      expect(new Set(lista.map((c) => c.slug)).size).toBe(lista.length);
      for (const c of lista) expect([c.perfil, c.tipo]).toEqual([perfil, tipo]);
    }
  });

  it('todo grupo tem rótulo', () => {
    for (const c of CATEGORIAS) if (c.grupoDre) expect(ROTULO_GRUPO_DRE[c.grupoDre]).toBeTruthy();
    expect(ROTULO_GRUPO_DRE.nao_classificado).toBe('Não classificado');
  });

  it('grupos permitidos e grupo padrão por tipo', () => {
    expect(gruposPermitidos('receita')).toEqual(['receita_bruta', 'financeiro', 'abaixo_da_linha']);
    expect(gruposPermitidos('receita')).not.toContain('marketing');
    expect(gruposPermitidos('despesa')).toEqual([
      'impostos_vendas', 'custos_variaveis', 'pessoal', 'pro_labore', 'ocupacao', 'administrativas', 'marketing',
      'financeiro', 'irpj_csll', 'abaixo_da_linha',
    ]);
    expect(gruposPermitidos('ambos')).toEqual(gruposPermitidos('despesa'));
    expect(grupoPadrao('receita')).toBe('receita_bruta');
    expect(grupoPadrao('despesa')).toBe('administrativas');
    expect(grupoPadrao('ambos')).toBe('administrativas');
  });

  it('personalizada "ambos" vale para os dois tipos, sem pôr receita em grupo de despesa', () => {
    const lista = [
      { nome: 'Eventos', tipo: 'ambos' as const, grupo_dre: 'marketing' as const },
      { nome: 'Diversos', tipo: 'ambos' as const, grupo_dre: 'abaixo_da_linha' as const },
      { nome: 'Sem grupo', tipo: 'ambos' as const },
    ];
    expect(grupoDreDe('despesa', 'outros', 'Eventos', lista)).toBe('marketing');
    expect(grupoDreDe('receita', 'outros', 'Eventos', lista)).toBe('receita_bruta');
    expect(grupoDreDe('despesa', 'outros', 'Diversos', lista)).toBe('abaixo_da_linha');
    expect(grupoDreDe('receita', 'outros', 'Diversos', lista)).toBe('abaixo_da_linha');
    expect(grupoDreDe('despesa', 'outros', 'Sem grupo', lista)).toBe('administrativas');
    expect(grupoDreDe('receita', 'outros', 'Sem grupo', lista)).toBe('receita_bruta');
    expect(ehNaoClassificada('business', 'receita', 'xyz', 'Eventos', lista)).toBe(false);
    expect(ehNaoClassificada('business', 'despesa', 'xyz', 'Eventos', lista)).toBe(false);
  });
});
