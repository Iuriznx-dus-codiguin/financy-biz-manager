import { describe, expect, it } from 'vitest';
import { faturaDaCompra, faturaDaReferencia, planoDeParcelas, referenciaDoLancamento, resumoDoCartao } from './cartao';
import { paraCentavos } from './dinheiro';

describe('faturaDaCompra', () => {
  it('antes do fechamento', () => {
    expect(faturaDaCompra('2026-12-10', 28, 5)).toEqual({
      referencia: '2026-12-01', fechamento: '2026-12-28', vencimento: '2027-01-05',
    });
  });
  it('no dia do fechamento vai para a próxima', () => {
    expect(faturaDaCompra('2026-12-28', 28, 5)).toEqual({
      referencia: '2027-01-01', fechamento: '2027-01-28', vencimento: '2027-02-05',
    });
  });
  it('vencimento depois do fechamento é no mesmo mês', () => {
    expect(faturaDaCompra('2026-12-02', 3, 10).vencimento).toBe('2026-12-10');
  });
  it('vencimento igual ao fechamento é no mês seguinte', () => {
    expect(faturaDaCompra('2026-12-01', 10, 10).vencimento).toBe('2027-01-10');
  });
  it('fechamento 31 em fevereiro', () => {
    const f = faturaDaCompra('2027-02-28', 31, 10);
    expect(f.referencia).toBe('2027-03-01');
    expect(faturaDaReferencia('2027-02-01', 31, 10).fechamento).toBe('2027-02-28');
    expect(f.fechamento).toBe('2027-03-31');
  });
  it('vencimento 31 é limitado ao fim do mês', () => {
    expect(faturaDaReferencia('2027-02-01', 5, 31).vencimento).toBe('2027-02-28');
  });
});

describe('planoDeParcelas', () => {
  it('parcelas não pulam fatura', () => {
    const p = planoDeParcelas({ valor: 100, data: '2027-01-29', parcelas: 3 }, { dia_fechamento: 30, dia_vencimento: 10 });
    expect(p.map((x) => x.data)).toEqual(['2027-01-29', '2027-02-28', '2027-03-29']);
    expect(p.map((x) => x.competencia)).toEqual(['2027-01-01', '2027-02-01', '2027-03-01']);
    expect(p.map((x) => x.valor)).toEqual([33.34, 33.33, 33.33]);
    expect(p.map((x) => x.numero)).toEqual([1, 2, 3]);
    expect(p.every((x) => x.total === 3)).toBe(true);
    expect(p.map((x) => x.vencimento)).toEqual(['2027-02-10', '2027-03-10', '2027-04-10']);
  });
  it('compra no dia 31', () => {
    const p = planoDeParcelas({ valor: 10, data: '2027-01-31', parcelas: 2 }, { dia_fechamento: 5, dia_vencimento: 12 });
    expect(p.map((x) => x.data)).toEqual(['2027-01-31', '2027-02-28']);
    expect(p.map((x) => x.competencia)).toEqual(['2027-02-01', '2027-03-01']);
  });
  it('centavos sempre somam o total', () => {
    const cartao = { dia_fechamento: 28, dia_vencimento: 5 };
    for (let c = 1; c <= 100000; c += 137) {
      for (let n = 1; n <= 12; n++) {
        const p = planoDeParcelas({ valor: c / 100, data: '2026-12-17', parcelas: n }, cartao);
        expect(p.reduce((s, x) => s + paraCentavos(x.valor), 0)).toBe(c);
      }
    }
  });
  it('1 parcela é uma despesa só', () => {
    const p = planoDeParcelas({ valor: 59.9, data: '2026-12-17', parcelas: 1 }, { dia_fechamento: 28, dia_vencimento: 5 });
    expect(p).toHaveLength(1);
    expect(p[0].valor).toBe(59.9);
  });
  it('0, 49, fracionário e valor inválido lançam RangeError', () => {
    const c = { dia_fechamento: 28, dia_vencimento: 5 };
    expect(() => planoDeParcelas({ valor: 10, data: '2026-12-17', parcelas: 0 }, c)).toThrow(RangeError);
    expect(() => planoDeParcelas({ valor: 10, data: '2026-12-17', parcelas: 49 }, c)).toThrow(RangeError);
    expect(() => planoDeParcelas({ valor: 10, data: '2026-12-17', parcelas: 1.5 }, c)).toThrow(RangeError);
    expect(() => planoDeParcelas({ valor: 0, data: '2026-12-17', parcelas: 2 }, c)).toThrow(RangeError);
  });
});

describe('referenciaDoLancamento', () => {
  const c = { dia_fechamento: 28, dia_vencimento: 5 };
  it('usa a competência quando parcelado', () => {
    expect(referenciaDoLancamento({ tipo: 'despesa', valor: 1, data: '2026-12-01', competencia: '2027-02-01', parcela_total: 3 }, c)).toBe('2027-02-01');
  });
  it('sem parcela_total calcula pela data', () => {
    expect(referenciaDoLancamento({ tipo: 'despesa', valor: 1, data: '2026-12-28', competencia: '2026-12-01' }, c)).toBe('2027-01-01');
  });
});

describe('resumoDoCartao', () => {
  const cartao = { dia_fechamento: 28, dia_vencimento: 5, limite: 1000 };
  const d = (data: string, valor: number, extra = {}) => ({ tipo: 'despesa' as const, valor, data, ...extra });
  const lancs = [
    d('2026-11-10', 200),
    d('2026-12-15', 300),
    d('2026-12-01', 100, { competencia: '2026-12-01', parcela_total: 3 }),
    d('2026-12-01', 100, { competencia: '2027-01-01', parcela_total: 3 }),
    d('2026-12-01', 100, { competencia: '2027-02-01', parcela_total: 3 }),
  ];
  it('resumo do exemplo', () => {
    const r = resumoDoCartao(cartao, lancs, [{ valor: 150, data: '2026-12-03' }], '2026-12-17');
    expect(r.fechada.valor).toBe(50);
    expect(r.atual.valor).toBe(400);
    expect(r.limiteUsado).toBe(650);
    expect(r.limiteDisponivel).toBe(350);
    expect(r.atual.referencia).toBe('2026-12-01');
    expect(r.fechada.referencia).toBe('2026-11-01');
  });
  it('pagamento futuro não conta e estorno reduz', () => {
    const r = resumoDoCartao({ ...cartao, limite: null }, [...lancs, { tipo: 'receita', valor: 50, data: '2026-12-16' }],
      [{ valor: 150, data: '2026-12-30' }], '2026-12-17');
    expect(r.fechada.valor).toBe(200);
    expect(r.atual.valor).toBe(350);
    expect(r.limiteDisponivel).toBeNull();
  });
});
