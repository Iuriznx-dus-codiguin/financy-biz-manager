import { describe, expect, it } from 'vitest';
import { alertasBasicos } from './alertas';
import { formatarBRL } from './dinheiro';
import type { LancamentoRegra } from './financeiro';

const pendente = (data: string, valor: number, tipo: LancamentoRegra['tipo'] = 'despesa'): LancamentoRegra => ({
  tipo, valor, data, status: 'pendente',
});

const HOJE = '2026-12-17';

describe('alertasBasicos', () => {
  it('conta vencidas, vencendo em 3 dias e fatura fechando, com quantidade e valor', () => {
    const alertas = alertasBasicos({
      hoje: HOJE,
      pendentes: [
        pendente('2026-12-10', 1000), pendente('2026-12-15', 900),
        pendente('2026-12-18', 200), pendente('2026-12-20', 300, 'receita'),
        pendente('2026-12-25', 5000),
      ],
      cartoes: [{ nome: 'Nubank', dia_fechamento: 19, dia_vencimento: 26 }],
    });
    expect(alertas.map((a) => a.tipo)).toEqual(['contas_vencidas', 'vencendo_3_dias', 'fatura_fechando']);

    const [vencidas, vencendo, fatura] = alertas;
    expect(vencidas).toMatchObject({ quantidade: 2, valor: 1900, rota: '/lancamentos?situacao=vencida&periodo=todos' });
    expect(vencidas.titulo).toBe('2 contas vencidas');
    expect(vencidas.detalhe).toBe(formatarBRL(1900));
    expect(vencendo).toMatchObject({ quantidade: 2, valor: 500, rota: '/lancamentos?situacao=pendente&periodo=todos' });
    expect(vencendo.titulo).toBe('2 contas vencem em até 3 dias');
    expect(fatura).toMatchObject({ quantidade: 1, valor: 0, rota: '/contas' });
    expect(fatura.titulo).toBe('Fatura do Nubank fecha em 2 dias');
  });

  it('sem pendentes nem cartões não há alertas', () => {
    expect(alertasBasicos({ hoje: HOJE, pendentes: [], cartoes: [] })).toEqual([]);
  });

  it('conta paga vencida não conta', () => {
    const paga: LancamentoRegra = { tipo: 'despesa', valor: 80, data: '2026-12-01', status: 'paga' };
    expect(alertasBasicos({ hoje: HOJE, pendentes: [paga], cartoes: [] })).toEqual([]);
  });

  it('usa o singular e trata o vencimento de hoje como "vencendo", não "vencida"', () => {
    const alertas = alertasBasicos({ hoje: HOJE, pendentes: [pendente('2026-12-16', 10), pendente(HOJE, 20)], cartoes: [] });
    expect(alertas.map((a) => a.titulo)).toEqual(['1 conta vencida', '1 conta vence em até 3 dias']);
  });

  it('o limite de 3 dias é inclusivo e o dia 4 fica de fora', () => {
    const dentro = alertasBasicos({ hoje: HOJE, pendentes: [pendente('2026-12-20', 1)], cartoes: [] });
    const fora = alertasBasicos({ hoje: HOJE, pendentes: [pendente('2026-12-21', 1)], cartoes: [] });
    expect(dentro).toHaveLength(1);
    expect(fora).toEqual([]);
  });

  describe('fatura fechando', () => {
    const cartao = (dia: number) => ({ nome: 'Roxinho', dia_fechamento: dia, dia_vencimento: 28 });

    it('fecha hoje, amanhã e em 3 dias; 4 dias ou já fechada neste mês não alertam', () => {
      const titulo = (dia: number) => alertasBasicos({ hoje: HOJE, pendentes: [], cartoes: [cartao(dia)] })[0]?.titulo;
      expect(titulo(17)).toBe('Fatura do Roxinho fecha hoje');
      expect(titulo(18)).toBe('Fatura do Roxinho fecha amanhã');
      expect(titulo(20)).toBe('Fatura do Roxinho fecha em 3 dias');
      expect(titulo(21)).toBeUndefined();
      expect(titulo(16)).toBeUndefined();
    });

    it('vira o mês: dia 30 de dezembro olhando o fechamento de 2 de janeiro', () => {
      const alertas = alertasBasicos({ hoje: '2026-12-30', pendentes: [], cartoes: [cartao(2)] });
      expect(alertas[0].titulo).toBe('Fatura do Roxinho fecha em 3 dias');
    });

    it('fechamento 31 em mês curto cai no último dia do mês', () => {
      const alertas = alertasBasicos({ hoje: '2027-02-26', pendentes: [], cartoes: [cartao(31)] });
      expect(alertas[0].titulo).toBe('Fatura do Roxinho fecha em 2 dias');
    });

    it('vários cartões viram um alerta só, com os nomes no detalhe', () => {
      const alertas = alertasBasicos({
        hoje: HOJE, pendentes: [],
        cartoes: [cartao(18), { nome: 'Azul', dia_fechamento: 19, dia_vencimento: 1 }],
      });
      expect(alertas).toHaveLength(1);
      expect(alertas[0]).toMatchObject({ quantidade: 2, titulo: '2 faturas fecham em até 3 dias', detalhe: 'Roxinho, Azul' });
    });
  });
});
