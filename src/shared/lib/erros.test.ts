import { describe, expect, it } from 'vitest';
import { ehColunaAusente, ehFuncaoAusente, ehTabelaAusente, erroDaFunction, mensagemDeErro } from './erros';

describe('erros', () => {
  it('reconhece RPC e coluna ausentes', () => {
    expect(ehFuncaoAusente({ code: 'PGRST202', message: 'Could not find the function public.x' })).toBe(true);
    expect(ehColunaAusente({ code: 'PGRST204', message: "Could not find the 'valor_tipo' column of 'impostos'" })).toBe(true);
    expect(ehFuncaoAusente({ code: '42501' })).toBe(false);
  });

  it('traduz os erros do paywall e do limite de dashboards', () => {
    expect(mensagemDeErro({ code: 'P0001', message: 'Seu plano permite 1 perfil(is)/empresa(s).', hint: 'LIMITE_DASHBOARDS' }))
      .toBe('Seu plano permite 1 perfil(is)/empresa(s). Faça upgrade para criar mais.');
    expect(mensagemDeErro({ code: '42501', message: 'new row violates row-level security policy for table "receitas"' }))
      .toMatch(/assinatura não está ativa/);
    expect(mensagemDeErro({ code: '23505', message: 'Este número de telefone já está cadastrado' }))
      .toBe('Este número de telefone já está cadastrado');
    expect(mensagemDeErro(new Error('x'), 'padrão')).toBe('padrão');
  });

  it('repassa a mensagem do próprio banco nos códigos P0001, 23514, 42501 (de RPC) e P0002', () => {
    expect(mensagemDeErro({ code: 'P0001', message: 'A conta escolhida não pertence a este perfil.' }))
      .toBe('A conta escolhida não pertence a este perfil.');
    expect(mensagemDeErro({ code: '23514', message: 'O número de parcelas deve ser de 1 a 48.' }))
      .toBe('O número de parcelas deve ser de 1 a 48.');
    expect(mensagemDeErro({ code: '42501', message: 'Sua assinatura não está ativa. Assine um plano para continuar registrando.' }))
      .toBe('Sua assinatura não está ativa. Assine um plano para continuar registrando.');
    expect(mensagemDeErro({ code: 'P0002', message: 'Lançamento não encontrado.' })).toBe('Lançamento não encontrado.');
  });

  it('repassa as validações das RPCs (22023, invalid_parameter_value)', () => {
    expect(mensagemDeErro({ code: '22023', message: 'O dia de pagamento deve estar entre 1 e 31.' }))
      .toBe('O dia de pagamento deve estar entre 1 e 31.');
  });

  it('mantém o texto genérico para RLS crua e para CHECK em inglês', () => {
    expect(mensagemDeErro({ code: '42501', message: 'new row violates row-level security policy for table "despesas"' }))
      .toMatch(/assinatura não está ativa/);
    expect(mensagemDeErro({ code: '23514', message: 'new row for relation "despesas" violates check constraint "x"' }, 'padrão'))
      .toBe('padrão');
  });

  it('tabela ausente vira aviso de atualização pendente', () => {
    const aviso = 'Atualização do banco pendente. Tente novamente em instantes.';
    expect(mensagemDeErro({ code: '42P01', message: 'relation "public.contas_financeiras" does not exist' })).toBe(aviso);
    expect(mensagemDeErro({ code: 'PGRST205', message: "Could not find the table 'public.transferencias'" })).toBe(aviso);
    expect(ehTabelaAusente({ code: 'PGRST205' })).toBe(true);
  });

  it('lê o corpo de erro das edge functions', async () => {
    const context = new Response(JSON.stringify({ error: 'Este recurso exige uma assinatura ativa.', code: 'ASSINATURA_INATIVA' }), { status: 402 });
    expect(await erroDaFunction({ context })).toEqual({
      mensagem: 'Este recurso exige uma assinatura ativa.', codigo: 'ASSINATURA_INATIVA', status: 402,
    });
    expect(await erroDaFunction(new Error('rede'), 'padrão')).toEqual({ mensagem: 'padrão', codigo: null, status: null });
  });
});
