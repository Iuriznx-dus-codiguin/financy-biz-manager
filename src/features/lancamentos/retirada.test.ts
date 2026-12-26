import { describe, expect, it } from 'vitest';
import { hojeISO, somarDias } from '@/shared/lib/datas';
import { argsDaRetirada, proLaboreJaNaFolha, validarRetirada, type FormRetirada } from './retirada';

const form: FormRetirada = {
  tipo: 'pro_labore', valor: '1.234,56', data: '2026-12-24', contaEmpresaId: 'c1', perfilPessoalId: 'p1', socio: ' Ana ',
};

describe('validarRetirada', () => {
  it('recusa valor zero e data vazia', () => {
    expect(Object.keys(validarRetirada({ ...form, valor: '0', data: '' })).sort()).toEqual(['data', 'valor']);
  });

  it('recusa valor que não é número e data que não existe', () => {
    expect(validarRetirada({ ...form, valor: 'abc' }).valor).toBeTruthy();
    expect(validarRetirada({ ...form, data: '2026-02-30' }).data).toBeTruthy();
  });

  it('recusa data depois de hoje e aceita a de hoje', () => {
    expect(validarRetirada({ ...form, data: '2026-12-25' }, '2026-12-24').data)
      .toBe('A data da retirada não pode ser depois de hoje.');
    expect(validarRetirada({ ...form, data: '2026-12-24' }, '2026-12-24')).toEqual({});
    expect(validarRetirada({ ...form, data: somarDias(hojeISO(), 1) }).data).toBeTruthy();
  });

  it('aceita "1.234,56" com data', () => {
    expect(validarRetirada(form, '2026-12-31')).toEqual({});
  });
});

describe('argsDaRetirada', () => {
  it('converte o valor, apara o nome e não escolhe conta pessoal', () => {
    expect(argsDaRetirada(form, 'emp')).toEqual({
      p_empresa_id: 'emp', p_tipo: 'pro_labore', p_valor: 1234.56, p_data: '2026-12-24',
      p_perfil_pessoal_id: 'p1', p_socio: 'Ana', p_conta_empresa_id: 'c1', p_conta_pessoal_id: null,
    });
  });

  it('"Não lançar no pessoal" manda o perfil nulo; nome em branco também', () => {
    expect(argsDaRetirada({ ...form, tipo: 'distribuicao_lucros', perfilPessoalId: null, socio: '  ' }, 'emp'))
      .toMatchObject({ p_tipo: 'distribuicao_lucros', p_perfil_pessoal_id: null, p_socio: null });
  });
});

describe('proLaboreJaNaFolha', () => {
  const membro = { tipo: 'pro_labore' as const, ativo: true };

  it('avisa só na retirada de pró-labore com pró-labore ativo na folha', () => {
    expect(proLaboreJaNaFolha('pro_labore', [membro])).toBe(true);
    expect(proLaboreJaNaFolha('distribuicao_lucros', [membro])).toBe(false);
    expect(proLaboreJaNaFolha('pro_labore', [{ ...membro, ativo: false }, { tipo: 'funcionario', ativo: true }])).toBe(false);
  });

  it('sem a folha (carregando ou indisponível) não avisa', () => {
    expect(proLaboreJaNaFolha('pro_labore', undefined)).toBe(false);
  });
});
