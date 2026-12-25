import { describe, expect, it } from 'vitest';
import type { ParametroFiscal } from '@/shared/lib/fiscal';
import { deEdicao, mensagemAoSalvar, paraEdicao, type EdicaoParametro } from './parametros';

const teto: ParametroFiscal = {
  chave: 'mei_teto', vigencia_inicio: '2018-01-01', vigencia_fim: null,
  valor: { anual: 81000, tolerancia: 0.2 }, fonte: 'LC 123/2006', provisorio: false,
};
const edicao = (parte: Partial<EdicaoParametro> = {}): EdicaoParametro => ({ ...paraEdicao(teto), ...parte });
const erroDe = (parte: Partial<EdicaoParametro>): string => {
  const r = deEdicao(edicao(parte));
  return 'erro' in r ? r.erro : '';
};

describe('paraEdicao e deEdicao', () => {
  it('ida e volta, com e sem fim de vigência', () => {
    expect(paraEdicao(teto)).toMatchObject({ vigencia_fim: '', valorJson: JSON.stringify(teto.valor, null, 2) });
    expect(deEdicao(paraEdicao(teto))).toEqual({ parametro: teto });
    const comFim = { ...teto, vigencia_fim: '2026-12-31', provisorio: true };
    expect(deEdicao(paraEdicao(comFim))).toEqual({ parametro: comFim });
  });
  it('apara os espaços da fonte', () => {
    expect(deEdicao(edicao({ fonte: '  Lei X  ' }))).toMatchObject({ parametro: { fonte: 'Lei X' } });
  });
  it('JSON que não abre', () => {
    expect(erroDe({ valorJson: '{"anual":' })).toContain('JSON inválido');
  });
  it('valor fora da forma da chave devolve o motivo de validarParametro', () => {
    expect(erroDe({ valorJson: '{"anual":0,"tolerancia":0.2}' }))
      .toBe('Valor inválido para mei_teto: "anual" deve ser maior que zero.');
  });
  it('null não é um valor, nem em chave que o app não usa', () => {
    expect(erroDe({ chave: 'outra', valorJson: 'null' })).toBe('Informe o valor.');
  });
  it('fonte vazia ou longa demais', () => {
    expect(erroDe({ fonte: '   ' })).toBe('Informe a fonte.');
    expect(erroDe({ fonte: 'x'.repeat(501) })).toBe('A fonte tem no máximo 500 caracteres.');
  });
  it('datas da vigência', () => {
    expect(erroDe({ vigencia_inicio: '' })).toBe('Informe o início da vigência.');
    expect(erroDe({ vigencia_fim: '2026-02-30' })).toBe('Fim de vigência inválido.');
    expect(erroDe({ vigencia_fim: '2017-12-31' })).toBe('O fim da vigência não pode ser antes do início.');
    expect(erroDe({ vigencia_fim: '2018-01-01' })).toBe('');
  });
});

describe('mensagemAoSalvar', () => {
  it('vigência repetida (23505) ganha a frase da tela', () => {
    const erro = Object.assign(new Error('Este registro já existe.'), { causa: { code: '23505' } });
    expect(mensagemAoSalvar(erro, 'das_mei')).toBe('Já existe uma vigência de das_mei começando nesse dia.');
  });
  it('outros erros mantêm a mensagem traduzida pelo hook', () => {
    expect(mensagemAoSalvar(new Error('Sem permissão.'), 'das_mei')).toBe('Sem permissão.');
  });
});
