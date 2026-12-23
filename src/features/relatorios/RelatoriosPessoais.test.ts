import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { paraErro } from '@/features/contas/useContas';

const orcamentos = vi.hoisted(() => ({ atual: {} as Record<string, unknown> }));

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('react-router-dom', () => ({
  Link: ({ children }: { children: unknown }) => createElement('a', null, children as string),
}));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('@/features/dashboards/useDashboard', () => ({ useDashboard: () => ({ currentDashboard: { name: 'Pessoal' } }) }));
vi.mock('@/features/financeiro/useResumoFinanceiro', () => ({
  useResumoFinanceiro: () => ({ lancamentos: [], hoje: '2026-12-22', carregando: false, erro: null, tentarNovamente: () => {} }),
}));
vi.mock('@/features/orcamento/useOrcamentos', () => ({ useOrcamentos: () => orcamentos.atual }));
vi.mock('@/features/onboarding/tour/SectionTourTrigger', () => ({ SectionTourTrigger: () => null }));
vi.mock('@/features/orcamento/SeletorDeMes', () => ({ SeletorDeMes: () => null }));
vi.mock('./GraficosPessoais', () => ({ GraficoDeEvolucao: () => null, GraficoDeGastos: () => null }));

const { default: RelatoriosPessoais } = await import('./RelatoriosPessoais');
const tela = () => renderToStaticMarkup(createElement(RelatoriosPessoais));
const comErro = (causa: unknown) => ({ data: undefined, isLoading: false, error: paraErro(causa), refetch: () => {} });

describe('RelatoriosPessoais quando os orçamentos falham', () => {
  beforeEach(() => { orcamentos.atual = { data: [], isLoading: false, error: null }; });

  it('o erro fica no cartão do orçado; os outros cartões e as exportações continuam', () => {
    orcamentos.atual = comErro({ code: 'P0001', message: 'Falha de teste nos orçamentos.' });
    const html = tela();
    expect(html).toContain('Falha de teste nos orçamentos.');
    expect(html).toContain('Gastos por categoria');
    expect(html).toContain('Entradas × gastos');
    expect(html).toContain('Exportar PDF');
    expect(html).not.toContain('Não foi possível carregar os relatórios');
    expect(html).not.toContain('Definir orçamento');
  });

  it('tabela ainda ausente: estado vazio, sem erro', () => {
    orcamentos.atual = comErro({ code: '42P01', message: 'relation does not exist' });
    const html = tela();
    expect(html).toContain('Definir orçamento');
    expect(html).not.toContain('role="alert"');
  });
});
