import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from './supabase.ts';

// http.ts importa supabase.ts, que carrega o supabase-js por `npm:` (só existe no Deno).
vi.mock('./supabase.ts', () => ({ ConfiguracaoAusente: class extends Error {} }));
const { dadosParaIA, perfilDoUsuario } = await import('./consultasIA.ts');

type Erro = { code: string; message: string };
type Tabela = { linhas?: Record<string, unknown>[]; erro?: Erro };

/** Cliente mínimo: cada `from` guarda as colunas pedidas; `range`, `maybeSingle` ou o `await` entregam a resposta. */
function cliente(tabelas: Record<string, Tabela>, rpc: { data: unknown; error: Erro | null } = { data: null, error: null }) {
  const colunas: Record<string, string> = {};
  const lidas: string[] = [];
  const from = (tabela: string) => {
    lidas.push(tabela);
    const { linhas = [], erro } = tabelas[tabela] ?? {};
    const resposta = { data: erro ? null : linhas, error: erro ?? null };
    const consulta: Record<string, unknown> = {
      select: (c: string) => { colunas[tabela] = c; return consulta; },
      range: async () => resposta,
      maybeSingle: async () => ({ data: erro ? null : linhas[0] ?? null, error: erro ?? null }),
      then: (ok: (r: typeof resposta) => unknown, falha: (e: unknown) => unknown) => Promise.resolve(resposta).then(ok, falha),
    };
    for (const m of ['eq', 'gte', 'lte', 'order']) consulta[m] = () => consulta;
    return consulta;
  };
  const supabase = { from, rpc: async () => rpc } as unknown as SupabaseClient;
  return { supabase, colunas, lidas };
}

const tabelasDoPessoal = (): Record<string, Tabela> => ({
  contas_financeiras: { linhas: [{ id: 'p', nome: 'Principal', tipo: 'corrente', saldo_inicial: '1000.00', principal: true, arquivada: false }] },
  transferencias: { linhas: [{ conta_origem_id: 'p', conta_destino_id: 'n', valor: '50.00', data: '2026-12-03' }] },
  receitas: { linhas: [{ id: 1, valor: '3000.00', status: 'paga', data: '2026-12-05', categoria: 'salario', categoria_personalizada: '' }] },
  despesas: {
    linhas: [{
      id: 7, valor: 100, status: 'paga', data: '2026-12-15', competencia: '2027-01-01', conta_id: 'n',
      categoria: 'compras', parcela_total: 2, vinculo_id: null, descricao: 'Tênis',
    }],
  },
  categorias_personalizadas: { linhas: [{ nome: 'Ração', tipo: 'despesa', grupo_dre: null }] },
  orcamentos: { linhas: [{ categoria: 'alimentacao', categoria_personalizada: '', valor_mensal: '500.00' }] },
  metas: { linhas: [{ titulo: 'Viagem', valor_meta: '1000', valor_atual: '250', prazo: '2027-03-31' }] },
});

describe('dadosParaIA', () => {
  it('lê as colunas da regra e devolve números, tipo e as listas do pessoal', async () => {
    const { supabase, colunas } = cliente(tabelasDoPessoal());
    const d = await dadosParaIA(supabase, 'u', 'd', 'personal', '2026-12-01', '2026-12-20');
    for (const tabela of ['receitas', 'despesas']) {
      expect(colunas[tabela].split(', ')).toEqual(expect.arrayContaining([
        'id', 'valor', 'status', 'data', 'data_pagamento', 'competencia', 'conta_id', 'categoria',
        'categoria_personalizada', 'descricao', 'parcela_total', 'vinculo_id',
      ]));
    }
    expect(d).toMatchObject({ modo: 'personal', mes: '2026-12-01', hoje: '2026-12-20', parcial: false });
    expect(d.contas[0]).toMatchObject({ id: 'p', saldo_inicial: 1000, principal: true, arquivada: false });
    expect(d.transferencias).toEqual([{ conta_origem_id: 'p', conta_destino_id: 'n', valor: 50, data: '2026-12-03' }]);
    expect(d.lancamentos).toEqual([
      expect.objectContaining({ id: 1, tipo: 'receita', valor: 3000, categoria_personalizada: null, competencia: null }),
      expect.objectContaining({ id: 7, tipo: 'despesa', valor: 100, competencia: '2027-01-01', parcela_total: 2, conta_id: 'n' }),
    ]);
    expect(d.personalizadas).toEqual([{ nome: 'Ração', tipo: 'despesa', grupo_dre: null }]);
    expect(d.orcamentos).toEqual([{ categoria: 'alimentacao', categoria_personalizada: '', valor_mensal: 500 }]);
    expect(d.objetivos).toEqual([{ titulo: 'Viagem', valor_meta: 1000, valor_atual: 250, prazo: '2027-03-31' }]);
  });

  it('o empresarial não lê orçamentos nem metas', async () => {
    const { supabase, lidas } = cliente(tabelasDoPessoal());
    const d = await dadosParaIA(supabase, 'u', 'd', 'business', '2026-12-01', '2026-12-20');
    expect(lidas).not.toContain('orcamentos');
    expect(lidas).not.toContain('metas');
    expect(d.orcamentos).toEqual([]);
    expect(d.objetivos).toEqual([]);
  });

  it.each(['42P01', 'PGRST205', '42703', 'PGRST204'])('tabela ou coluna ausente (%s) vira lista vazia com parcial', async (code) => {
    const erro = { code, message: 'ausente' };
    const { supabase } = cliente({ ...tabelasDoPessoal(), transferencias: { erro }, despesas: { erro } });
    const d = await dadosParaIA(supabase, 'u', 'd', 'personal', '2026-12-01', '2026-12-20');
    expect(d.parcial).toBe(true);
    expect(d.transferencias).toEqual([]);
    expect(d.lancamentos.map((l) => l.tipo)).toEqual(['receita']);
  });

  it('outra falha sobe', async () => {
    const { supabase } = cliente({ ...tabelasDoPessoal(), receitas: { erro: { code: '57014', message: 'timeout' } } });
    await expect(dadosParaIA(supabase, 'u', 'd', 'personal', '2026-12-01', '2026-12-20')).rejects.toThrow('timeout');
  });
});

describe('perfilDoUsuario', () => {
  it('o modo vem do type gravado no dashboard informado', async () => {
    const { supabase } = cliente({ user_dashboards: { linhas: [{ id: 'd1', type: 'business' }] } });
    await expect(perfilDoUsuario(supabase, 'u', 'd1')).resolves.toEqual({ dashboardId: 'd1', modo: 'business' });
  });

  it('dashboard de outro usuário é recusado com 403', async () => {
    const { supabase } = cliente({ user_dashboards: { linhas: [] } });
    await expect(perfilDoUsuario(supabase, 'u', 'alheio')).rejects.toMatchObject({ status: 403 });
  });

  it('sem dashboard usa o principal', async () => {
    const { supabase } = cliente({ user_dashboards: { linhas: [{ id: 'main', type: 'personal' }] } }, { data: 'main', error: null });
    await expect(perfilDoUsuario(supabase, 'u', null)).resolves.toEqual({ dashboardId: 'main', modo: 'personal' });
  });
});
