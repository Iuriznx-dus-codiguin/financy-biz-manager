import { describe, expect, it } from 'vitest';
import type { Lancamento } from '@/features/financeiro/modelo';
import type { Contato, MembroFolha } from './modelo';
import { saldosPorContato, validarMembro } from './saldos';

const HOJE = '2026-12-25';

const contato = (id: string, nome: string, tipo: Contato['tipo'] = 'cliente'): Contato =>
  ({ id, nome, tipo, documento: null, email: null, telefone: null });

const lancamento = (extra: Partial<Lancamento>): Lancamento => ({
  id: 1, tipo: 'receita', descricao: 'x', valor: 0, categoria: 'vendas', categoriaPersonalizada: null, data: HOJE,
  dataPagamento: null, competencia: null, status: 'pendente', contaId: null, contraparte: null, formaPagamento: 'pix',
  origem: null, parcela: null, recorrente: false, tipoRecorrencia: null, statusRecorrencia: null, dashboardId: 'd1',
  contatoId: null, vinculoId: null, equipeMembroId: null, proximaData: null, diaAncora: null, ...extra,
});

describe('saldosPorContato', () => {
  it('soma as receitas pendentes do contato e separa as vencidas', () => {
    const saldos = saldosPorContato([
      lancamento({ valor: 300, data: '2026-12-20', contatoId: 'c1' }),
      lancamento({ valor: 200, data: '2026-12-30', contatoId: 'c1' }),
    ], [contato('c1', 'Studio Aurora')], HOJE);
    expect(saldos.get('c1')).toEqual({ aReceber: 500, aReceberVencido: 300, aPagar: 0, aPagarVencido: 0 });
  });

  it('o que vence hoje ainda não está vencido', () => {
    const saldos = saldosPorContato([lancamento({ valor: 50, contatoId: 'c1' })], [contato('c1', 'Ana')], HOJE);
    expect(saldos.get('c1')).toMatchObject({ aReceber: 50, aReceberVencido: 0 });
  });

  it('sem contatoId, liga pelo nome normalizado', () => {
    const saldos = saldosPorContato(
      [lancamento({ tipo: 'despesa', valor: 80, data: '2026-12-01', contraparte: 'MARIA  silva' })],
      [contato('c2', 'Maria Silva', 'fornecedor')], HOJE,
    );
    expect(saldos.get('c2')).toEqual({ aReceber: 0, aReceberVencido: 0, aPagar: 80, aPagarVencido: 80 });
  });

  it('paga não conta, nem lançamento sem contato correspondente', () => {
    const saldos = saldosPorContato([
      lancamento({ valor: 300, status: 'paga', contatoId: 'c1' }),
      lancamento({ valor: 10, contraparte: 'Desconhecido' }),
      lancamento({ valor: 10, contraparte: null }),
    ], [contato('c1', 'Ana')], HOJE);
    expect(saldos.size).toBe(0);
  });

  it('soma em centavos', () => {
    const saldos = saldosPorContato([
      lancamento({ valor: 0.1, contatoId: 'c1' }), lancamento({ valor: 0.2, contatoId: 'c1' }),
    ], [contato('c1', 'Ana')], HOJE);
    expect(saldos.get('c1')?.aReceber).toBe(0.3);
  });
});

describe('validarMembro', () => {
  const valido: Omit<MembroFolha, 'id'> = {
    nome: 'Bruno', tipo: 'funcionario', valor: 2000, periodicidade: 'mensal', diaPagamento: 5, ativo: true,
  };

  it('aceita um membro válido', () => {
    expect(validarMembro(valido)).toEqual({});
  });

  it('recusa nome vazio, valor zero e dia 32', () => {
    const erros = validarMembro({ ...valido, nome: '   ', valor: 0, diaPagamento: 32 });
    expect(Object.keys(erros).sort()).toEqual(['diaPagamento', 'nome', 'valor']);
  });

  it('recusa dia 0, dia quebrado e valor que não é número', () => {
    expect(validarMembro({ ...valido, diaPagamento: 0 }).diaPagamento).toBeTruthy();
    expect(validarMembro({ ...valido, diaPagamento: 1.5 }).diaPagamento).toBeTruthy();
    expect(validarMembro({ ...valido, valor: NaN }).valor).toBeTruthy();
  });
});
