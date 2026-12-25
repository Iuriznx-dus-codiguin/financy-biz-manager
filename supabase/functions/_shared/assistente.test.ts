import { describe, expect, it } from 'vitest';
import {
  categoriaParaGravar, type ContextoDoRegistro, contaPeloNome, formaPagamentoPadrao, lancamentoDoAssistente,
} from './assistente.ts';
import { somarDias } from './datas.ts';

const HOJE = '2026-12-20';
const contas = [
  { id: 'nu', nome: 'Nubank', tipo: 'cartao_credito' as const },
  { id: 'ci', nome: 'Conta Itaú', tipo: 'corrente' as const },
  { id: 'ip', nome: 'Itaú Poupança', tipo: 'poupanca' as const },
];
const ctx = (p: Partial<ContextoDoRegistro> = {}): ContextoDoRegistro => ({
  modo: 'personal', tipo: 'despesa', hoje: HOJE, userId: 'u', dashboardId: 'd', contas, personalizadas: [], ...p,
});

describe('categoriaParaGravar', () => {
  const personalizadas = [{ nome: 'Ração', tipo: 'despesa' as const }];
  const gravar = (texto: string | undefined) => categoriaParaGravar(texto, 'personal', 'despesa', personalizadas);

  it('categoria pelo slug, pelo nome do catálogo e pela personalizada', () => {
    expect(gravar('alimentacao')).toEqual({ categoria: 'alimentacao', categoria_personalizada: null });
    expect(gravar('Alimentação')).toEqual({ categoria: 'alimentacao', categoria_personalizada: null });
    expect(gravar('Ração')).toEqual({ categoria: 'outros', categoria_personalizada: 'Ração' });
    expect(gravar('racao')).toEqual({ categoria: 'outros', categoria_personalizada: 'Ração' });
    expect(gravar('foguete')).toEqual({ categoria: 'outros', categoria_personalizada: null });
    expect(gravar(undefined)).toEqual({ categoria: 'outros', categoria_personalizada: null });
  });

  it('categoria do outro perfil vira outros', () => {
    expect(gravar('marketing')).toEqual({ categoria: 'outros', categoria_personalizada: null });
    expect(categoriaParaGravar('marketing', 'business', 'despesa', [])).toEqual({ categoria: 'marketing', categoria_personalizada: null });
  });

  it('personalizada de outro tipo não vale; a de "ambos" vale', () => {
    const lista = [{ nome: 'Pet', tipo: 'receita' as const }, { nome: 'Casa de praia', tipo: 'ambos' as const }];
    expect(categoriaParaGravar('Pet', 'personal', 'despesa', lista).categoria_personalizada).toBeNull();
    expect(categoriaParaGravar('casa de praia', 'personal', 'despesa', lista))
      .toEqual({ categoria: 'outros', categoria_personalizada: 'Casa de praia' });
  });
});

describe('contaPeloNome', () => {
  it('conta pelo nome, sem confundir', () => {
    expect(contaPeloNome('nubank', contas)).toEqual({ ok: true, id: 'nu', tipo: 'cartao_credito' });
    expect(contaPeloNome('conta itau', contas)).toEqual({ ok: true, id: 'ci', tipo: 'corrente' });
    expect(contaPeloNome('poupança', contas)).toEqual({ ok: true, id: 'ip', tipo: 'poupanca' });
    const lista = 'Contas deste perfil: Nubank, Conta Itaú, Itaú Poupança.';
    expect(contaPeloNome('itau', contas)).toEqual({ ok: false, erro: `Não achei a conta "itau". ${lista}` });
    expect(contaPeloNome('Inter', contas)).toEqual({ ok: false, erro: `Não achei a conta "Inter". ${lista}` });
  });

  it('conta arquivada não é achada nem listada', () => {
    const comArquivada = [...contas, { id: 'in', nome: 'Inter', tipo: 'corrente' as const, arquivada: true }];
    expect(contaPeloNome('Inter', comArquivada)).toEqual({
      ok: false, erro: 'Não achei a conta "Inter". Contas deste perfil: Nubank, Conta Itaú, Itaú Poupança.',
    });
  });
});

describe('formaPagamentoPadrao', () => {
  it('cartão, dinheiro e o resto (ou sem conta) como pix', () => {
    expect(formaPagamentoPadrao({ tipo: 'cartao_credito' })).toBe('cartao_credito');
    expect(formaPagamentoPadrao({ tipo: 'dinheiro' })).toBe('dinheiro');
    expect(formaPagamentoPadrao({ tipo: 'poupanca' })).toBe('pix');
    expect(formaPagamentoPadrao(null)).toBe('pix');
  });
});

describe('lancamentoDoAssistente', () => {
  it('compra no cartão é paga e com forma cartao_credito', () => {
    const r = lancamentoDoAssistente({ descricao: 'Mercado', valor: '120', conta: 'Nubank', categoria: 'alimentacao' }, ctx());
    expect(r).toEqual({
      ok: true,
      linha: {
        user_id: 'u', dashboard_id: 'd', descricao: 'Mercado', valor: 120, categoria: 'alimentacao',
        categoria_personalizada: null, data: HOJE, status: 'paga', forma_pagamento: 'cartao_credito',
        origem: 'assistente', conta_id: 'nu',
      },
    });
  });

  it('no cartão é paga mesmo com data futura', () => {
    const r = lancamentoDoAssistente({ descricao: 'Tênis', valor: 300, conta: 'nubank', data: somarDias(HOJE, 3) }, ctx());
    expect(r.ok && r.linha.status).toBe('paga');
  });

  it('data futura fora do cartão vira pendente', () => {
    const futura = somarDias(HOJE, 3);
    const r = lancamentoDoAssistente({ descricao: 'Aluguel', valor: 1500, data: futura, conta: 'Conta Itaú' }, ctx());
    expect(r.ok && r.linha).toMatchObject({ data: futura, status: 'pendente', forma_pagamento: 'pix', conta_id: 'ci' });
    const hoje = lancamentoDoAssistente({ descricao: 'Aluguel', valor: 1500, data: HOJE }, ctx());
    expect(hoje.ok && hoje.linha.status).toBe('paga');
  });

  it('sem conta não manda conta_id', () => {
    const r = lancamentoDoAssistente({ descricao: 'Padaria', valor: 12.5 }, ctx());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.linha).not.toHaveProperty('conta_id');
      expect(r.linha).toMatchObject({ status: 'paga', forma_pagamento: 'pix', origem: 'assistente', categoria: 'outros' });
    }
  });

  it('conta desconhecida não grava: devolve o erro com as contas do perfil', () => {
    expect(lancamentoDoAssistente({ descricao: 'Mercado', valor: 120, conta: 'Inter' }, ctx())).toEqual({
      ok: false, erro: 'Não achei a conta "Inter". Contas deste perfil: Nubank, Conta Itaú, Itaú Poupança.',
    });
  });

  it('valor inválido explica', () => {
    for (const valor of ['abc', -5, 0]) {
      expect(lancamentoDoAssistente({ descricao: 'Mercado', valor }, ctx()))
        .toEqual({ ok: false, erro: 'O valor precisa ser um número positivo.' });
    }
  });

  it('descrição obrigatória e data inválida explicam', () => {
    expect(lancamentoDoAssistente({ valor: 10 }, ctx())).toEqual({ ok: false, erro: 'Informe a descrição.' });
    expect(lancamentoDoAssistente({ descricao: 'X', valor: 10, data: '2026-02-30' }, ctx()))
      .toEqual({ ok: false, erro: 'Data inválida. Use o formato AAAA-MM-DD.' });
  });

  it('receita leva o cliente, forma informada e categoria do perfil; valor arredondado', () => {
    const r = lancamentoDoAssistente(
      { descricao: 'Projeto', valor: '1.234,567', cliente: 'ACME', forma_pagamento: 'boleto', categoria: 'Serviços' },
      ctx({ modo: 'business', tipo: 'receita' }),
    );
    expect(r.ok && r.linha).toMatchObject({
      valor: 1234.57, cliente: 'ACME', forma_pagamento: 'boleto', categoria: 'servicos', status: 'paga',
    });
    expect(r.ok && r.linha).not.toHaveProperty('fornecedor');
  });
});
