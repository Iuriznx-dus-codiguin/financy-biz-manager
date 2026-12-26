import { describe, expect, it } from 'vitest';
import type { Lancamento } from '@/features/financeiro/modelo';
import { paraRegra } from '@/features/financeiro/modelo';
import { alertasBasicos } from '@/shared/lib/alertas';
import { resultadoDoPeriodo } from '@/shared/lib/financeiro';
import { agruparPorDia, filtrarLancamentos, filtroDaUrl, resumoDoFiltro, urlDoFiltro, type FiltroLancamentos } from './filtro';

const base: Lancamento = {
  id: 1, tipo: 'despesa', descricao: 'Mercado', valor: 50, categoria: 'alimentacao', categoriaPersonalizada: null,
  data: '2026-12-10', dataPagamento: '2026-12-10', competencia: '2026-12-01', status: 'paga', contaId: 'c1',
  contraparte: null, formaPagamento: 'pix', origem: 'app', parcela: null, recorrente: false, tipoRecorrencia: null,
  statusRecorrencia: null, dashboardId: 'd1',
};
const lanc = (extra: Partial<Lancamento>): Lancamento => ({ ...base, ...extra });

const HOJE = '2026-12-17';
const filtro: FiltroLancamentos = { inicio: '2026-12-01', fim: '2026-12-31' };

describe('filtrarLancamentos', () => {
  const lista = [
    lanc({ id: 1, tipo: 'receita', descricao: 'Salário', valor: 3000, categoria: 'salario' }),
    lanc({ id: 2, descricao: 'Aluguel', status: 'pendente', dataPagamento: null, data: '2026-12-05' }),
    lanc({ id: 3, descricao: 'Internet', status: 'pendente', dataPagamento: null, data: '2026-12-20' }),
    lanc({ id: 4, descricao: 'Café da manhã', data: '2026-12-17' }),
    lanc({ id: 5, descricao: 'Antigo', data: '2026-11-30' }),
  ];
  const ids = (ls: Lancamento[]) => ls.map((l) => l.id);

  it('respeita o período, inclusive nas pontas', () => {
    expect(ids(filtrarLancamentos(lista, filtro, HOJE))).toEqual([1, 2, 3, 4]);
    expect(ids(filtrarLancamentos(lista, { inicio: '2026-12-05', fim: '2026-12-17' }, HOJE))).toEqual([1, 2, 4]);
  });

  it('filtra por tipo', () => {
    expect(ids(filtrarLancamentos(lista, { ...filtro, tipo: 'receita' }, HOJE))).toEqual([1]);
  });

  it('"vencida" é pendente com data anterior a hoje; "pendente" inclui as que ainda vão vencer', () => {
    expect(ids(filtrarLancamentos(lista, { ...filtro, situacao: 'vencida' }, HOJE))).toEqual([2]);
    expect(ids(filtrarLancamentos(lista, { ...filtro, situacao: 'pendente' }, HOJE))).toEqual([2, 3]);
    expect(ids(filtrarLancamentos(lista, { ...filtro, situacao: 'paga' }, HOJE))).toEqual([1, 4]);
  });

  it('pendente com vencimento hoje não é vencida', () => {
    const l = [lanc({ id: 9, status: 'pendente', dataPagamento: null, data: HOJE })];
    expect(filtrarLancamentos(l, { ...filtro, situacao: 'vencida' }, HOJE)).toEqual([]);
  });

  it('busca ignora maiúsculas e acentos e olha descrição, contraparte e categoria', () => {
    expect(ids(filtrarLancamentos(lista, { ...filtro, busca: 'CAFE' }, HOJE))).toEqual([4]);
    const l = [lanc({ id: 8, descricao: 'Pedido', contraparte: 'Padaria São João' })];
    expect(ids(filtrarLancamentos(l, { ...filtro, busca: 'sao joao' }, HOJE))).toEqual([8]);
    expect(ids(filtrarLancamentos(l, { ...filtro, busca: '   ' }, HOJE))).toEqual([8]);
  });

  it('filtra por categoria (slug ou personalizada)', () => {
    const l = [
      lanc({ id: 1, categoria: 'alimentacao' }),
      lanc({ id: 2, categoria: 'outros', categoriaPersonalizada: 'Pets' }),
    ];
    expect(ids(filtrarLancamentos(l, { ...filtro, categoria: 'alimentacao' }, HOJE))).toEqual([1]);
    expect(ids(filtrarLancamentos(l, { ...filtro, categoria: 'Pets' }, HOJE))).toEqual([2]);
  });

  it('filtro pela conta principal inclui os sem conta; por outra conta, não', () => {
    const l = [lanc({ id: 1, contaId: 'principal' }), lanc({ id: 2, contaId: null }), lanc({ id: 3, contaId: 'outra' })];
    expect(ids(filtrarLancamentos(l, { ...filtro, contaId: 'principal' }, HOJE, 'principal'))).toEqual([1, 2]);
    expect(ids(filtrarLancamentos(l, { ...filtro, contaId: 'outra' }, HOJE, 'principal'))).toEqual([3]);
    expect(ids(filtrarLancamentos(l, { ...filtro, contaId: 'principal' }, HOJE))).toEqual([1]);
  });
});

describe('agruparPorDia', () => {
  it('ordena do dia mais recente para o mais antigo e soma o dia em centavos', () => {
    const grupos = agruparPorDia([
      lanc({ id: 1, data: '2026-12-10', valor: 0.1 }),
      lanc({ id: 2, data: '2026-12-12', tipo: 'receita', valor: 100 }),
      lanc({ id: 3, data: '2026-12-10', tipo: 'receita', valor: 0.2 }),
      lanc({ id: 4, data: '2026-12-12', valor: 30.5 }),
    ]);
    expect(grupos.map((g) => g.data)).toEqual(['2026-12-12', '2026-12-10']);
    expect(grupos[0].saldoDoDia).toBe(6950);
    expect(grupos[1].saldoDoDia).toBe(10); // 0,20 - 0,10, sem erro de ponto flutuante
    expect(grupos[0].itens.map((l) => l.id)).toEqual([2, 4]);
  });

  it('lista vazia não gera grupos', () => {
    expect(agruparPorDia([])).toEqual([]);
  });
});

describe('filtroDaUrl / urlDoFiltro', () => {
  it('vai e volta sem perder nada', () => {
    const f: FiltroLancamentos = {
      tipo: 'despesa', situacao: 'vencida', contaId: 'abc', categoria: 'alimentacao',
      inicio: '2026-02-01', fim: '2026-02-28', busca: 'café',
    };
    expect(filtroDaUrl(urlDoFiltro(f), HOJE)).toEqual(f);
  });

  it('mes=2026-02 vira o mês inteiro, inclusive bissexto', () => {
    expect(filtroDaUrl(new URLSearchParams('mes=2026-02'), HOJE)).toEqual({ inicio: '2026-02-01', fim: '2026-02-28' });
    expect(filtroDaUrl(new URLSearchParams('mes=2028-02'), HOJE)).toEqual({ inicio: '2028-02-01', fim: '2028-02-29' });
  });

  it('sem parâmetros usa o mês de hoje; valores inválidos são ignorados', () => {
    expect(filtroDaUrl(new URLSearchParams(), HOJE)).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
    expect(filtroDaUrl(new URLSearchParams('tipo=x&situacao=y&mes=2026-13'), HOJE)).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
  });

  it('todo o período (periodo=todos) vai e volta e não grava mês', () => {
    const f: FiltroLancamentos = { situacao: 'vencida', todoPeriodo: true, inicio: '1900-01-01', fim: '2999-12-31' };
    expect(urlDoFiltro(f).toString()).toBe('situacao=vencida&periodo=todos');
    expect(filtroDaUrl(urlDoFiltro(f), HOJE)).toEqual(f);
    // periodo=todos prevalece sobre um mês esquecido na URL; outro valor de periodo é ignorado
    expect(filtroDaUrl(new URLSearchParams('mes=2026-02&periodo=todos'), HOJE))
      .toEqual({ todoPeriodo: true, inicio: '1900-01-01', fim: '2999-12-31' });
    expect(filtroDaUrl(new URLSearchParams('periodo=ano'), HOJE)).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
  });

  it('voltar para um mês tira o todo o período da URL', () => {
    const f: FiltroLancamentos = { situacao: 'pendente', todoPeriodo: undefined, inicio: '2026-12-01', fim: '2026-12-31' };
    expect(urlDoFiltro(f).toString()).toBe('situacao=pendente&mes=2026-12');
  });

  it('só grava na URL o que foi filtrado (o mês sempre)', () => {
    expect(urlDoFiltro({ inicio: '2026-12-01', fim: '2026-12-31' }).toString()).toBe('mes=2026-12');
    expect(filtroDaUrl(new URLSearchParams('tipo=receita&situacao=pendente&conta=c1'), HOJE))
      .toEqual({ tipo: 'receita', situacao: 'pendente', contaId: 'c1', inicio: '2026-12-01', fim: '2026-12-31' });
  });
});

describe('vencidas e pendentes sem mês (links dos alertas e "Ver todas")', () => {
  const lista = [
    lanc({ id: 1, descricao: 'IPTU de outubro', status: 'pendente', dataPagamento: null, data: '2026-10-05' }),
    lanc({ id: 2, descricao: 'Aluguel', status: 'pendente', dataPagamento: null, data: '2026-12-05' }),
    lanc({ id: 3, descricao: 'Internet', status: 'pendente', dataPagamento: null, data: '2026-12-20' }),
    lanc({ id: 4, descricao: 'Escola de janeiro', status: 'pendente', dataPagamento: null, data: '2027-01-02' }),
    lanc({ id: 5, descricao: 'Mercado', data: '2026-11-10' }),
  ];
  const ids = (ls: Lancamento[]) => ls.map((l) => l.id);
  const alerta = (hoje: string, tipo: string) =>
    alertasBasicos({ hoje, pendentes: lista.map(paraRegra), cartoes: [] }).find((a) => a.tipo === tipo);
  const filtroDoLink = (rota: string, hoje: string) => {
    const url = new URL(rota, 'https://app.exemplo');
    expect(url.pathname).toBe('/lancamentos');
    return filtroDaUrl(url.searchParams, hoje);
  };

  it('situacao=vencida&periodo=todos traz as vencidas de qualquer mês', () => {
    const f = filtroDaUrl(new URLSearchParams('situacao=vencida&periodo=todos'), HOJE);
    expect(ids(filtrarLancamentos(lista, f, HOJE))).toEqual([1, 2]);
  });

  it('situacao=pendente&periodo=todos traz as pendentes de qualquer data, inclusive do mês seguinte', () => {
    const f = filtroDaUrl(new URLSearchParams('situacao=pendente&periodo=todos'), HOJE);
    expect(ids(filtrarLancamentos(lista, f, HOJE))).toEqual([1, 2, 3, 4]);
  });

  it('o link do alerta de vencidas lista exatamente as contas que ele conta', () => {
    const a = alerta(HOJE, 'contas_vencidas');
    expect(a?.quantidade).toBe(2);
    const visiveis = filtrarLancamentos(lista, filtroDoLink(a?.rota ?? '', HOJE), HOJE);
    expect(visiveis).toHaveLength(a?.quantidade ?? -1);
    expect(resumoDoFiltro(visiveis, '1900-01-01', '2999-12-31', HOJE).aPagar).toBe(a?.valor);
  });

  it('perto do fim do mês, o link de "vencem em até 3 dias" inclui a conta do mês seguinte', () => {
    const hoje = '2026-12-30';
    const a = alerta(hoje, 'vencendo_3_dias');
    expect(a?.quantidade).toBe(1);
    expect(ids(filtrarLancamentos(lista, filtroDoLink(a?.rota ?? '', hoje), hoje))).toContain(4);
  });

  it('o resumo do todo o período conta os pagos de qualquer data no resultado', () => {
    const f = filtroDaUrl(new URLSearchParams('periodo=todos'), HOJE);
    const r = resumoDoFiltro(filtrarLancamentos(lista, f, HOJE), f.inicio, f.fim, HOJE);
    expect(r).toMatchObject({ pago: 50, resultado: -50, aPagar: 200, vencidas: 2 });
  });
});

describe('resumoDoFiltro', () => {
  const lista = [
    lanc({ id: 1, tipo: 'receita', valor: 1000 }),
    lanc({ id: 2, valor: 300.1 }),
    lanc({ id: 3, tipo: 'receita', valor: 500, status: 'pendente', dataPagamento: null, data: '2026-12-20' }),
    lanc({ id: 4, valor: 80.2, status: 'pendente', dataPagamento: null, data: '2026-12-05' }),
  ];

  it('resultado é o de resultadoDoPeriodo (só pagos); pendentes vão para a receber / a pagar', () => {
    const r = resumoDoFiltro(lista, '2026-12-01', '2026-12-31', HOJE);
    const regra = resultadoDoPeriodo(lista.map(paraRegra), '2026-12-01', '2026-12-31');
    expect(r.resultado).toBe(regra.resultado);
    expect(r).toMatchObject({ recebido: 1000, pago: 300.1, resultado: 699.9, aReceber: 500, aPagar: 80.2, vencidas: 1 });
  });

  it('um pendente nunca altera o resultado', () => {
    const sem = resumoDoFiltro(lista.filter((l) => l.status === 'paga'), '2026-12-01', '2026-12-31', HOJE);
    const com = resumoDoFiltro(lista, '2026-12-01', '2026-12-31', HOJE);
    expect(com.resultado).toBe(sem.resultado);
    expect(sem).toMatchObject({ aReceber: 0, aPagar: 0, vencidas: 0 });
  });
});

describe('situação "vencem em 3 dias"', () => {
  // HOJE = 2026-12-17: a janela vai de hoje (17) a hoje+3 (20), a mesma do alerta.
  const pendente = (id: number, data: string) => lanc({ id, data, status: 'pendente', dataPagamento: null });
  const lista = [
    pendente(1, '2026-12-16'),
    pendente(2, '2026-12-17'),
    pendente(3, '2026-12-20'),
    pendente(4, '2026-12-21'),
    lanc({ id: 5, data: '2026-12-18' }),
  ];
  const destino = (url: string) => filtroDaUrl(new URL(url, 'https://app.exemplo').searchParams, HOJE);

  it('vai e volta pela URL', () => {
    const f = destino('/lancamentos?situacao=proximos_3_dias&periodo=todos');
    expect(f).toMatchObject({ situacao: 'proximos_3_dias', todoPeriodo: true });
    expect(urlDoFiltro(f).toString()).toBe('situacao=proximos_3_dias&periodo=todos');
  });

  it('inclui hoje e hoje+3; exclui vencidas, pagas e hoje+4', () => {
    const ids = filtrarLancamentos(lista, { ...filtro, situacao: 'proximos_3_dias' }, HOJE).map((l) => l.id);
    expect(ids).toEqual([2, 3]);
  });

  it('a lista aberta pelo alerta tem a mesma quantidade que o alerta conta', () => {
    const alerta = alertasBasicos({ hoje: HOJE, pendentes: lista.map(paraRegra), cartoes: [] })
      .find((a) => a.tipo === 'vencendo_3_dias')!;
    expect(filtrarLancamentos(lista, destino(alerta.rota), HOJE)).toHaveLength(alerta.quantidade);
    expect(alerta.quantidade).toBe(2);
  });
});

describe('agruparPorDia: ordem', () => {
  const lista = ['2026-12-10', '2026-12-05', '2026-12-20'].map((data, i) => lanc({ id: i + 1, data }));

  it('crescente (pendentes e vencidas): o mais antigo primeiro', () => {
    expect(agruparPorDia(lista, 'asc').map((g) => g.data)).toEqual(['2026-12-05', '2026-12-10', '2026-12-20']);
  });

  it('o padrão continua decrescente', () => {
    expect(agruparPorDia(lista).map((g) => g.data)).toEqual(['2026-12-20', '2026-12-10', '2026-12-05']);
  });
});
