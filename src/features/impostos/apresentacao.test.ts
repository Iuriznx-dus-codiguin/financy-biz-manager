import { describe, expect, it } from 'vitest';
import type { LancamentoDre } from '@/shared/lib/dre';
import type { ObrigacaoNoCalendario, ParametroFiscal, PerfilFiscal } from '@/shared/lib/fiscal';
import {
  dasEstimado, faltaParametroDoDasMei, ferramentasDoRegime, obrigacoesComSituacao, preenchimentoDaObrigacao,
  proximoDas, textoDoSelo, type ContextoFiscal,
} from './apresentacao';

const perfil = (extra: Partial<PerfilFiscal>): PerfilFiscal => ({
  regime: 'mei', anexo_simples: null, atividade_mei: null, uf: null, inicio_atividade: null, ...extra,
});

describe('ferramentasDoRegime', () => {
  it('MEI', () => {
    expect(ferramentasDoRegime(perfil({ regime: 'mei' })))
      .toEqual(['teto_mei', 'calendario', 'reforma', 'dividendos']);
  });

  it.each(['III', 'V'] as const)('Simples no Anexo %s tem Fator R', (anexo) => {
    expect(ferramentasDoRegime(perfil({ regime: 'simples', anexo_simples: anexo })))
      .toEqual(['calendario', 'das_simples', 'fator_r', 'reforma', 'dividendos']);
  });

  it('Simples no Anexo I não tem Fator R', () => {
    expect(ferramentasDoRegime(perfil({ regime: 'simples', anexo_simples: 'I' })))
      .toEqual(['calendario', 'das_simples', 'reforma', 'dividendos']);
  });

  it.each(['presumido', 'real'] as const)('%s', (regime) => {
    expect(ferramentasDoRegime(perfil({ regime }))).toEqual(['calendario', 'reforma', 'dividendos']);
  });
});

describe('textoDoSelo', () => {
  const usado = { fonte: 'LC 123/2006', vigencia_inicio: '2018-01-01', provisorio: false };

  it('traz a fonte e a vigência', () => {
    expect(textoDoSelo(usado))
      .toBe('Estimativa — confirme com seu contador. Fonte: LC 123/2006. Vigente desde 01/01/2018.');
  });

  it('avisa quando o valor é provisório', () => {
    expect(textoDoSelo({ ...usado, provisorio: true }))
      .toBe('Estimativa — confirme com seu contador. Fonte: LC 123/2006. Vigente desde 01/01/2018. Valor provisório.');
  });
});

describe('obrigacoesComSituacao', () => {
  const das: ObrigacaoNoCalendario = {
    chave: 'das-mei', nome: 'DAS-MEI', vencimento: '2027-01-20', competencia: '2026-12-01', anoBase: null, pagamento: true,
  };
  const descricao = 'DAS-MEI — competência 12/2026';

  it('marca como lançada com a mesma descrição e data', () => {
    expect(obrigacoesComSituacao([das], [{ descricao, data: '2027-01-20' }])).toEqual([{ ...das, lancada: true }]);
  });

  it('não marca com outra data ou outra descrição', () => {
    expect(obrigacoesComSituacao([das], [{ descricao, data: '2027-01-19' }])[0].lancada).toBe(false);
    expect(obrigacoesComSituacao([das], [{ descricao: 'DAS-MEI', data: '2027-01-20' }])[0].lancada).toBe(false);
  });
});

describe('preenchimentoDaObrigacao', () => {
  const das: ObrigacaoNoCalendario = {
    chave: 'das', nome: 'DAS do Simples', vencimento: '2027-01-20', competencia: '2026-12-01', anoBase: null, pagamento: true,
  };

  it('leva a competência da obrigação mensal, não o mês do vencimento', () => {
    expect(preenchimentoDaObrigacao(das, 600)).toEqual({
      tipo: 'despesa', status: 'pendente', categoria: 'impostos', descricao: 'DAS do Simples — competência 12/2026',
      data: '2027-01-20', competencia: '2026-12-01', valor: 600,
    });
  });

  it('na anual não há competência, e sem estimativa não há valor', () => {
    const anual = { ...das, nome: 'Taxa', vencimento: '2027-03-31', competencia: null, anoBase: 2026 };
    expect(preenchimentoDaObrigacao(anual, null)).toEqual({
      tipo: 'despesa', status: 'pendente', categoria: 'impostos', descricao: 'Taxa — ano 2026', data: '2027-03-31',
    });
  });
});

const linha = (chave: string, valor: unknown, inicio = '2026-01-01', fim: string | null = null): ParametroFiscal => ({
  chave, valor, vigencia_inicio: inicio, vigencia_fim: fim, fonte: `fonte ${inicio}`, provisorio: false,
});
const faixas = [{ ate: 180000, aliquota: 0.06, deducao: 0 }];
const parametros: ParametroFiscal[] = [
  linha('das_mei', { inss: 81.05, icms: 1, iss: 5 }, '2026-01-01', '2026-12-31'),
  linha('das_mei', { inss: 87.15, icms: 1, iss: 5 }, '2027-01-01'),
  linha('simples_anexos', { I: faixas, II: faixas, III: faixas, IV: faixas, V: faixas }),
  linha('calendario_fiscal', {
    mei: [{ chave: 'das-mei', nome: 'DAS-MEI', periodicidade: 'mensal', dia: 20, pagamento: true }],
    simples: [{ chave: 'das', nome: 'DAS do Simples', periodicidade: 'mensal', dia: 20, pagamento: true }],
  }),
];
const venda = (valor: number, data: string): LancamentoDre =>
  ({ tipo: 'receita', categoria: 'vendas', valor, data, status: 'paga' });
const contexto = (p: PerfilFiscal, extra: Partial<ContextoFiscal> = {}): ContextoFiscal => ({
  perfil: p, parametros, lancamentos: [venda(10000, '2026-12-10')], personalizadas: [], hoje: '2026-12-24', ...extra,
});

describe('DAS estimado', () => {
  const mei = perfil({ regime: 'mei', atividade_mei: 'servicos' });
  const simples = perfil({ regime: 'simples', anexo_simples: 'III' });

  it('no MEI usa o parâmetro da competência, também na virada do ano', () => {
    expect(dasEstimado(contexto(mei), '2026-12-01').valor).toBe(86.05);
    expect(dasEstimado(contexto(mei), '2027-01-01').valor).toBe(92.15);
  });

  it('no Simples provisiona a receita do mês e não estima mês futuro ou sem receita', () => {
    expect(dasEstimado(contexto(simples), '2026-12-01').valor).toBe(600);
    expect(dasEstimado(contexto(simples), '2027-01-01')).toEqual({ valor: null, usado: null });
    expect(dasEstimado(contexto(simples), '2026-11-01')).toEqual({ valor: null, usado: null });
  });

  it('sem atividade, anexo ou parâmetro não há valor', () => {
    expect(dasEstimado(contexto(perfil({ regime: 'mei' })), '2026-12-01').valor).toBeNull();
    expect(dasEstimado(contexto(perfil({ regime: 'simples' })), '2026-12-01').valor).toBeNull();
    expect(dasEstimado(contexto(mei, { parametros: [] }), '2026-12-01').valor).toBeNull();
  });

  it('o próximo DAS é o primeiro vencimento a partir de hoje', () => {
    expect(proximoDas(contexto(simples))).toMatchObject({
      descricao: 'DAS do Simples — competência 12/2026', vencimento: '2027-01-20', valor: 600,
    });
    expect(proximoDas(contexto(mei, { hoje: '2027-01-21' }))).toMatchObject({ vencimento: '2027-02-20', valor: 92.15 });
    expect(proximoDas(contexto(perfil({ regime: 'presumido' })))).toBeNull();
    expect(proximoDas(contexto(mei, { parametros: [] }))).toBeNull();
  });
});

describe('faltaParametroDoDasMei', () => {
  const guia = (competencia: string): ObrigacaoNoCalendario => ({
    chave: 'das-mei', nome: 'DAS-MEI', vencimento: competencia, competencia, anoBase: null, pagamento: true,
  });
  const guias = [guia('2026-12-01'), guia('2027-01-01')];
  const mei = perfil({ regime: 'mei', atividade_mei: 'servicos' });
  const com2027Invalido = parametros.map((p) =>
    p.chave === 'das_mei' && p.vigencia_inicio === '2027-01-01' ? { ...p, valor: { inss: -1 } } : p);

  it('não avisa quando todas as guias têm parâmetro válido', () => {
    expect(faltaParametroDoDasMei(mei, parametros, guias)).toBe(false);
  });

  it('avisa quando só a vigência de 2027 é inválida', () => {
    expect(faltaParametroDoDasMei(mei, com2027Invalido, guias)).toBe(true);
  });

  it('não avisa fora do MEI nem sem a atividade', () => {
    expect(faltaParametroDoDasMei(perfil({ regime: 'simples', anexo_simples: 'III' }), [], guias)).toBe(false);
    expect(faltaParametroDoDasMei(perfil({ regime: 'mei' }), [], guias)).toBe(false);
  });

  it('declaração sem competência não conta', () => {
    const anual = { ...guia('2027-05-31'), competencia: null, anoBase: 2026, pagamento: false };
    expect(faltaParametroDoDasMei(mei, [], [anual])).toBe(false);
  });
});
