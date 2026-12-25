import { describe, expect, it } from 'vitest';
import { despesasDaFolha } from './consultas';
import { custoMensalDaFolha, linhaDaFolha } from './folha';
import type { SupabaseClient } from './supabase';

const membros = [
  { id: 'a', salario: 1000, status: 'ativo', periodicidade: 'mensal' },
  { id: 'b', salario: 100, status: 'ativo', periodicidade: 'semanal' },
  { id: 'c', salario: 200, status: 'ativo', periodicidade: 'quinzenal' },
  { id: 'd', salario: 9999, status: 'inativo', periodicidade: 'mensal' },
];

describe('custoMensalDaFolha', () => {
  it('deixa fora das despesas só os membros ativos sem despesa ligada', () => {
    const despesas = [{ equipe_membro_id: 'a' }, { equipe_membro_id: 'a' }, { equipe_membro_id: 'd' }];
    expect(custoMensalDaFolha(membros, despesas)).toEqual({ total: 1800, foraDasDespesas: 800, ativos: 3 });
  });

  it('com todos ligados, nada sobra para subtrair', () => {
    const despesas = ['a', 'b', 'c'].map((equipe_membro_id) => ({ equipe_membro_id }));
    expect(custoMensalDaFolha(membros, despesas).foraDasDespesas).toBe(0);
  });

  it('banco sem a migração (sem linhas ou sem a chave) mantém a conta antiga', () => {
    expect(custoMensalDaFolha(membros, []).foraDasDespesas).toBe(1800);
    expect(custoMensalDaFolha(membros, [{ id: 1 }]).foraDasDespesas).toBe(1800);
  });
});

describe('linhaDaFolha', () => {
  it('diz quando a folha já está nas despesas, no todo ou em parte', () => {
    expect(linhaDaFolha({ total: 1800, foraDasDespesas: 0, ativos: 3 }))
      .toMatch(/^- Folha da equipe \(mensal, já incluída nas despesas\): R\$\s1\.800,00 \(3 membros ativos\)$/);
    expect(linhaDaFolha({ total: 1800, foraDasDespesas: 800, ativos: 3 }))
      .toMatch(/R\$\s1\.000,00 já incluídos nas despesas, não subtraia de novo/);
    expect(linhaDaFolha({ total: 1800, foraDasDespesas: 1800, ativos: 3 }))
      .toMatch(/^- Folha da equipe \(mensal\): R\$\s1\.800,00 \(3 membros ativos\)$/);
  });

  it('sem folha não há linha', () => {
    expect(linhaDaFolha({ total: 0, foraDasDespesas: 0, ativos: 0 })).toBe('');
  });
});

/** Cliente mínimo: toda chamada encadeada devolve a mesma consulta, e `range` entrega a resposta. */
function cliente(resposta: { data: unknown; error: { code: string; message: string } | null }): SupabaseClient {
  const consulta: Record<string, unknown> = { range: async () => resposta };
  for (const m of ['select', 'eq', 'not', 'order']) consulta[m] = () => consulta;
  return { from: () => consulta } as unknown as SupabaseClient;
}

describe('despesasDaFolha', () => {
  it('devolve as despesas ligadas', async () => {
    const linhas = [{ equipe_membro_id: 'a' }];
    await expect(despesasDaFolha(cliente({ data: linhas, error: null }), 'u', 'd')).resolves.toEqual(linhas);
  });

  it.each(['42703', 'PGRST204'])('coluna ausente (%s) devolve vazio', async (code) => {
    const resposta = { data: null, error: { code, message: 'sem coluna' } };
    await expect(despesasDaFolha(cliente(resposta), 'u', null)).resolves.toEqual([]);
  });

  it('outra falha não vira "sem despesa": contaria a folha duas vezes', async () => {
    const resposta = { data: null, error: { code: '57014', message: 'timeout' } };
    await expect(despesasDaFolha(cliente(resposta), 'u', 'd')).rejects.toThrow('timeout');
  });
});
