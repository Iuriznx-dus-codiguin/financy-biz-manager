import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MENU_POR_MODO, type Modo } from '@/app/rotas';
import { familiasComRecurso } from '@/features/assinatura/regras';
import { ANCORAS_DO_TOUR, BUSINESS_ONLY_TOURS, PERSONAL_ONLY_TOURS, getTourSteps, type TourId, type TourStep } from './tourSteps';

const MODOS: Modo[] = ['personal', 'business'];
const TELAS = [false, true];
const SECOES = Object.keys(ANCORAS_DO_TOUR) as Exclude<TourId, 'general'>[];

const geral = (mobile: boolean, modo: Modo) => getTourSteps('general', mobile, { modo });
const secaoDe = (s: TourStep) => s.secao ?? s.target?.match(/"nav-([a-z-]+)"/)?.[1];
const ancoraDe = (s: TourStep) => s.target?.match(/^\[data-tutorial="([a-z0-9-]+)"\]$/)?.[1];

/** Todos os passos, em todos os modos e tamanhos de tela, com e sem IA avançada. */
const todos = () => MODOS.flatMap((modo) => TELAS.flatMap((mobile) => (['general', ...SECOES] as TourId[])
  .flatMap((id) => [true, false].flatMap((hasAdvancedIA) => getTourSteps(id, mobile, { modo, hasAdvancedIA })))));

describe('tour geral', () => {
  it('tour geral cobre exatamente o menu de cada modo', () => {
    for (const modo of MODOS) {
      for (const mobile of TELAS) {
        const secoes = new Set(geral(mobile, modo).map(secaoDe).filter(Boolean));
        expect(secoes).toEqual(new Set([...MENU_POR_MODO[modo], 'assinatura', 'configuracoes']));
      }
    }
  });

  it('só aponta para o que existe no shell em qualquer página', () => {
    const shellDoCelular = ['mobile-menu-trigger', 'barra-inferior', 'mobile-theme-toggle'];
    for (const modo of MODOS) {
      // "lancar-flutuante" fica no AuthenticatedLayout (md+); os itens "nav-" são os da barra lateral (lg+).
      const shellDoDesktop = ['lancar-flutuante', ...[...MENU_POR_MODO[modo], 'assinatura', 'configuracoes'].map((id) => `nav-${id}`)];
      for (const mobile of TELAS) {
        const permitidas = mobile ? shellDoCelular : shellDoDesktop;
        for (const passo of geral(mobile, modo).filter((s) => s.target !== null)) {
          expect(permitidas, passo.id).toContain(ancoraDe(passo));
        }
      }
    }
  });

  it('tem passos de perfil e "+ Lançar" no desktop, e menu, barra e tema no celular', () => {
    for (const modo of MODOS) {
      expect(geral(false, modo).map((s) => s.id)).toEqual(expect.arrayContaining(['g-perfil', 'g-lancar']));
      expect(geral(true, modo).map((s) => s.id)).toEqual(expect.arrayContaining(['gm-perfil', 'gm-menu', 'gm-barra', 'gm-tema']));
    }
    const barra = (modo: Modo) => geral(true, modo).find((s) => s.id === 'gm-barra')!.content;
    expect(barra('personal')).toContain('Orçamento');
    expect(barra('business')).toContain('Fluxo de caixa');
  });

  it('o passo de perfil não promete empresas, que os planos pessoais não têm', () => {
    for (const modo of MODOS) {
      for (const mobile of [false, true]) {
        const perfil = geral(mobile, modo).find((s) => s.id.endsWith('-perfil'))!;
        expect(perfil.content).not.toMatch(/empresa/i);
      }
    }
  });

  it('usa o nome do menu de cada modo', () => {
    const titulo = (modo: Modo, id: string) => geral(false, modo).find((s) => s.id === id)?.title;
    expect(titulo('personal', 'g-metas')).toContain('Objetivos');
    expect(titulo('business', 'g-dre')).toContain('DRE');
  });
});

describe('tour de seção', () => {
  it('cada âncora de tour de seção existe na página', () => {
    for (const id of SECOES) {
      const { arquivo, ancoras } = ANCORAS_DO_TOUR[id];
      expect(existsSync(arquivo), arquivo).toBe(true);
      const fonte = readFileSync(arquivo, 'utf8');
      for (const ancora of ancoras) expect(fonte, `${id}: ${ancora}`).toContain(`data-tutorial="${ancora}"`);
      for (const modo of MODOS) {
        for (const passo of getTourSteps(id, false, { modo }).filter((s) => s.target !== null)) {
          expect(ancoras, passo.id).toContain(ancoraDe(passo));
        }
      }
    }
  });

  it('cada tour de seção tem o botão "?" numa tela', () => {
    const telas: Record<Exclude<TourId, 'general'>, string> = {
      dashboard: 'src/features/inicio/InicioPage.tsx',
      lancamentos: 'src/features/lancamentos/LancamentosPage.tsx',
      contas: 'src/features/contas/ContasPage.tsx',
      orcamento: 'src/features/orcamento/OrcamentoPage.tsx',
      metas: 'src/features/metas/ObjetivosPage.tsx',
      relatorios: 'src/features/relatorios/RelatoriosPessoais.tsx',
      'fluxo-caixa': 'src/features/fluxo/FluxoDeCaixaPage.tsx',
      dre: 'src/features/dre/DrePage.tsx',
      impostos: 'src/features/impostos/ImpostosEmpresariais.tsx',
      cadastros: 'src/features/cadastros/CadastrosPage.tsx',
      categorias: 'src/features/categorias/Categorias.tsx',
      'agentes-ia': 'src/features/ia/FinancyAIChat.tsx',
    };
    for (const id of SECOES) {
      expect(readFileSync(telas[id], 'utf8'), id).toContain(`<SectionTourTrigger tourId="${id}"`);
    }
  });

  it('tour só do empresarial não abre no pessoal', () => {
    expect(BUSINESS_ONLY_TOURS).toEqual(['fluxo-caixa', 'dre', 'impostos', 'cadastros']);
    expect(PERSONAL_ONLY_TOURS).toEqual(['orcamento', 'metas', 'relatorios']);
    expect(getTourSteps('dre', false, { modo: 'personal' })).toEqual([]);
    expect(getTourSteps('orcamento', false, { modo: 'business' })).toEqual([]);
    for (const id of BUSINESS_ONLY_TOURS) expect(getTourSteps(id, false, { modo: 'business' })).not.toEqual([]);
    for (const id of PERSONAL_ONLY_TOURS) expect(getTourSteps(id, false, { modo: 'personal' })).not.toEqual([]);
  });

  it('o do Início fala de cada modo', () => {
    const texto = (modo: Modo) => getTourSteps('dashboard', false, { modo }).map((s) => `${s.title} ${s.content}`).join(' ');
    for (const termo of ['caixa', 'receber', 'pagar', 'DRE', 'projetado', 'Vencimentos']) expect(texto('business')).toContain(termo);
    for (const termo of ['almoço 35 no pix', 'Sobrou no mês', 'Próximas contas']) expect(texto('personal')).toContain(termo);
  });
});

describe('textos do tour', () => {
  it('nenhum texto cita tela que saiu', () => {
    for (const s of todos()) {
      expect(`${s.title} ${s.content}`, s.id).not.toMatch(/Fechamento|Equipe|painel básico|Impostos e Taxas|plano Pro/i);
    }
  });

  it('título de até 5 palavras e conteúdo de até 2 frases', () => {
    for (const s of todos()) {
      expect(s.title.split(/\s+/).filter((p) => /[\p{L}\d]/u.test(p)).length, s.title).toBeLessThanOrEqual(5);
      expect(s.content.split(/[.!?](?=\s|$)/).filter((f) => f.trim()).length, s.content).toBeLessThanOrEqual(2);
    }
  });

  it('nome de plano vem do catálogo, nunca escrito à mão', () => {
    const pacote = getTourSteps('dre', false, { modo: 'business' }).find((s) => s.id === 'dre-pacote')!;
    expect(pacote.content).toContain(familiasComRecurso('exportacao_contador').join(' e '));
    const fonte = readFileSync('src/features/onboarding/tour/tourSteps.ts', 'utf8');
    for (const familia of new Set([...familiasComRecurso('ia_avancada'), ...familiasComRecurso('exportacao_contador')])) {
      expect(fonte).not.toContain(familia);
    }
  });

  it('a nota de upgrade lista os planos conforme o tipo da assinatura', () => {
    const nota = (tipoDoPlano?: 'personal' | 'business') =>
      getTourSteps('general', false, { modo: 'business', hasAdvancedIA: false, tipoDoPlano }).find((s) => s.id === 'g-ia')!.content;
    const [plus, pro] = familiasComRecurso('ia_avancada');
    expect(nota('business')).toContain(`faz parte dos planos ${pro}.`);
    expect(nota('business')).not.toContain(plus);
    expect(nota('personal')).toContain(`${plus} e ${pro}`);
    expect(nota()).toContain(`${plus} e ${pro}`);
  });

  it('o "?" tem área de toque de 44 px no celular', () => {
    const fonte = readFileSync('src/features/onboarding/tour/SectionTourTrigger.tsx', 'utf8');
    expect(fonte).toContain('h-11 w-11');
  });

  it('aviso de upgrade nomeia os planos do catálogo', () => {
    for (const modo of MODOS) {
      for (const [mobile, id] of [[false, 'g-ia'], [true, 'gm-ia']] as const) {
        const passo = getTourSteps('general', mobile, { modo, hasAdvancedIA: false }).find((s) => s.id === id)!;
        expect(passo.content).toContain('O resumo do mês com IA faz parte dos planos Pessoal Plus e Empresa Pro.');
        expect(passo.badge).toBe('Upgrade');
      }
    }
  });
});
