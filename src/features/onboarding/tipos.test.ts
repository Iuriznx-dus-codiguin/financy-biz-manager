import { describe, expect, it } from 'vitest';
import { planoPorId } from '@/features/assinatura/regras';
import { dadosParaRpc, errosDoPasso, passosDoTipo, primeiraFalha, RESPOSTAS_INICIAIS, tiposPermitidos, type RespostasDoOnboarding } from './tipos';

const HOJE = '2026-12-31';
const pessoal: RespostasDoOnboarding = {
  ...RESPOSTAS_INICIAIS, tipo: 'personal', nomePreferido: '  Ana ', nomeEmpresa: 'sobrou do outro tipo', aceitouTermos: true,
};
const cartao = { nome: ' Roxinho ', limite: '5.000,00', diaFechamento: '10', diaVencimento: '17' };
const corpo = (r: RespostasDoOnboarding, whatsapp = '') => dadosParaRpc(r, { hoje: HOJE, whatsapp });

describe('tiposPermitidos', () => {
  it('sem plano, os dois tipos', () => {
    expect(tiposPermitidos(null)).toEqual(['personal', 'business']);
  });
  it('plano sem empresa (Pessoal Plus), só pessoal', () => {
    expect(tiposPermitidos(planoPorId('pessoal_plus_monthly'))).toEqual(['personal']);
  });
  it('plano com empresa, os dois', () => {
    expect(tiposPermitidos(planoPorId('empresa_monthly'))).toEqual(['personal', 'business']);
  });
});

describe('passosDoTipo', () => {
  it('pessoal (ou ainda sem tipo) tem 3 passos; a empresa termina no 2', () => {
    expect(passosDoTipo('personal')).toEqual([1, 2, 3]);
    expect(passosDoTipo('')).toEqual([1, 2, 3]);
    expect(passosDoTipo('business')).toEqual([1, 2]);
  });
});

describe('dadosParaRpc', () => {
  it('pessoal: nome, saldo em reais e telefone; nada de cartão nem objetivo em branco', () => {
    expect(corpo({ ...pessoal, saldo: '1.500,50' }, '+5511977776666')).toEqual({
      user_type: 'pessoal', nome_preferido: 'Ana', nome_empresa: null, termos_aceitos: true,
      whatsapp: '+5511977776666', saldo_conta: 1500.5,
    });
  });
  it('saldo em branco não é enviado como zero', () => {
    expect(corpo(pessoal)).toMatchObject({ saldo_conta: null, whatsapp: null });
  });
  it('cartão só quando marcado', () => {
    expect(corpo({ ...pessoal, cartao })).not.toHaveProperty('cartao');
    expect(corpo({ ...pessoal, temCartao: true, cartao }).cartao).toEqual({
      nome: 'Roxinho', limite: 5000, dia_fechamento: 10, dia_vencimento: 17,
    });
  });
  it('objetivo com o prazo somado a hoje', () => {
    expect(corpo({ ...pessoal, objetivo: { titulo: ' Viagem ', valor: '3000', prazo: '3-meses' } })).toMatchObject({
      meta_financeira: 'Viagem', valor_meta: 3000, prazo_meta: '3-meses', prazo: '2027-03-31',
    });
  });
  it('empresa: nome da empresa, sem objetivo (mesmo que o rascunho tenha um)', () => {
    const r = corpo({
      ...pessoal, tipo: 'business', nomeEmpresa: ' Oficina ', objetivo: { titulo: 'Viagem', valor: '10', prazo: '1-ano' },
    });
    expect(r).toMatchObject({ user_type: 'empresarial', nome_empresa: 'Oficina', nome_preferido: null });
    expect(r).not.toHaveProperty('meta_financeira');
  });
});

describe('errosDoPasso', () => {
  it('passo 1 exige tipo, nome do tipo escolhido e os termos', () => {
    expect(Object.keys(errosDoPasso(1, RESPOSTAS_INICIAIS))).toEqual(['tipo', 'nome', 'termos']);
    expect(errosDoPasso(1, { ...pessoal, tipo: 'business', nomeEmpresa: ' ' })).toHaveProperty('nome');
    expect(errosDoPasso(1, pessoal)).toEqual({});
  });
  it('passo 2: saldo e cartão são opcionais; marcado o cartão, os quatro campos são obrigatórios', () => {
    expect(errosDoPasso(2, pessoal)).toEqual({});
    expect(errosDoPasso(2, { ...pessoal, saldo: 'abc' })).toHaveProperty('saldo');
    expect(errosDoPasso(2, { ...pessoal, saldo: '-200' })).toEqual({});
    expect(Object.keys(errosDoPasso(2, { ...pessoal, temCartao: true }))).toEqual([
      'cartaoNome', 'cartaoLimite', 'diaFechamento', 'diaVencimento',
    ]);
    expect(errosDoPasso(2, { ...pessoal, temCartao: true, cartao })).toEqual({});
  });
  it.each([
    ['cartaoNome', { nome: 'x'.repeat(61) }],
    ['cartaoLimite', { limite: '-1' }],
    ['cartaoLimite', { limite: '100.000.000' }],
    ['diaFechamento', { diaFechamento: '0' }],
    ['diaFechamento', { diaFechamento: '32' }],
    ['diaVencimento', { diaVencimento: '1,5' }],
  ])('passo 2 recusa %s: %o', (campo, mudanca) => {
    expect(Object.keys(errosDoPasso(2, { ...pessoal, temCartao: true, cartao: { ...cartao, ...mudanca } }))).toEqual([campo]);
  });
  it('passo 3: em branco pula; preenchido pela metade pede o resto', () => {
    expect(errosDoPasso(3, pessoal)).toEqual({});
    expect(errosDoPasso(3, { ...pessoal, objetivo: { titulo: 'Viagem', valor: '', prazo: '1-ano' } })).toHaveProperty('objetivoValor');
    expect(errosDoPasso(3, { ...pessoal, objetivo: { titulo: '', valor: '100', prazo: '1-ano' } })).toHaveProperty('objetivoTitulo');
  });
});

describe('primeiraFalha', () => {
  it('rascunho com o nome vazio não conclui: volta ao passo 1 e aponta o campo', () => {
    const r = { ...pessoal, nomePreferido: '  ' };
    expect(primeiraFalha(passosDoTipo('personal'), r, true)).toMatchObject({ passo: 1, campo: 'nome' });
  });
  it('WhatsApp inválido também volta ao passo 1', () => {
    expect(primeiraFalha(passosDoTipo('personal'), pessoal, false)).toMatchObject({ passo: 1, campo: 'whatsapp', erros: {} });
  });
  it('aponta o passo do meio', () => {
    expect(primeiraFalha(passosDoTipo('personal'), { ...pessoal, temCartao: true }, true))
      .toMatchObject({ passo: 2, campo: 'cartaoNome' });
  });
  it('tudo certo (ou objetivo de um rascunho em empresa) não falha', () => {
    expect(primeiraFalha(passosDoTipo('personal'), pessoal, true)).toBeNull();
    const empresa: RespostasDoOnboarding = {
      ...pessoal, tipo: 'business', objetivo: { titulo: 'x', valor: '', prazo: '1-ano' },
    };
    expect(primeiraFalha(passosDoTipo('business'), empresa, true)).toBeNull();
  });
});

describe('perfil fiscal da empresa', () => {
  const fiscal = RESPOSTAS_INICIAIS.perfilFiscal;
  const empresa: RespostasDoOnboarding = { ...pessoal, tipo: 'business', nomeEmpresa: 'Oficina' };
  const simples = { ...fiscal, regime: 'simples' as const, anexo: 'III' as const, uf: 'SP', inicio: '2024-03-01' };

  it('Simples com anexo III vai no corpo, sem atividade', () => {
    expect(corpo({ ...empresa, perfilFiscal: simples }).perfil_fiscal).toEqual({
      regime: 'simples', anexo_simples: 'III', atividade_mei: null, uf: 'SP', inicio_atividade: '2024-03-01',
    });
  });
  it('MEI leva a atividade e descarta um anexo que sobrou; UF e início em branco vão nulos', () => {
    const r = corpo({ ...empresa, perfilFiscal: { ...fiscal, regime: 'mei', anexo: 'I', atividade: 'servicos' } });
    expect(r.perfil_fiscal).toEqual({
      regime: 'mei', anexo_simples: null, atividade_mei: 'servicos', uf: null, inicio_atividade: null,
    });
  });
  it('"Ainda não sei" não envia a chave', () => {
    expect(corpo({ ...empresa, perfilFiscal: { ...fiscal, uf: 'SP' } })).not.toHaveProperty('perfil_fiscal');
  });
  it('pessoal não envia a chave, mesmo que o rascunho tenha um regime', () => {
    expect(corpo({ ...pessoal, perfilFiscal: simples })).not.toHaveProperty('perfil_fiscal');
    expect(errosDoPasso(2, { ...pessoal, perfilFiscal: { ...simples, anexo: '' } })).toEqual({});
  });
  it('Simples sem anexo e MEI sem atividade são recusados', () => {
    expect(errosDoPasso(2, { ...empresa, perfilFiscal: { ...simples, anexo: '' } }))
      .toEqual({ anexo: 'Escolha o anexo do Simples.' });
    expect(errosDoPasso(2, { ...empresa, perfilFiscal: { ...fiscal, regime: 'mei' } }))
      .toEqual({ atividade: 'Escolha a atividade do MEI.' });
  });
  it('início que não é uma data é recusado', () => {
    expect(errosDoPasso(2, { ...empresa, perfilFiscal: { ...simples, inicio: '20266-01-01' } })).toHaveProperty('inicio');
    expect(errosDoPasso(2, { ...empresa, perfilFiscal: simples })).toEqual({});
  });
});
