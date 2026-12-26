import { describe, expect, it } from 'vitest';
import { ESQUEMA_RASCUNHO, normalizarRascunho, rascunhoDaResposta, validarEntrada } from './rascunho.ts';

const ctx = {
  hoje: '2026-12-17',
  perfil: 'personal' as const,
  contas: [
    { id: 'c1', nome: 'Carteira', tipo: 'dinheiro' as const },
    { id: 'c2', nome: 'Nubank', tipo: 'cartao_credito' as const },
    { id: 'c3', nome: 'Itaú', tipo: 'corrente' as const },
  ],
};

describe('normalizarRascunho', () => {
  it('"almoço 35 no pix" vira despesa paga de 35', () => {
    const r = normalizarRascunho({ tipo: 'despesa', valor: '35', descricao: 'Almoço', categoria: 'alimentacao', data: '2026-12-17' }, ctx);
    expect(r).toMatchObject({ tipo: 'despesa', valor: 35, categoria: 'alimentacao', data: '2026-12-17', status: 'paga', descricao: 'Almoço' });
  });

  it('categoria fora do catálogo do perfil vira null', () => {
    expect(normalizarRascunho({ valor: 10, categoria: 'inexistente' }, ctx).categoria).toBeNull();
  });

  it('interpreta valor em formato brasileiro', () => {
    expect(normalizarRascunho({ valor: 'R$ 1.200,50' }, ctx).valor).toBe(1200.5);
  });

  it('valor zero ou negativo vira null', () => {
    expect(normalizarRascunho({ valor: 0 }, ctx).valor).toBeNull();
    expect(normalizarRascunho({ valor: -5 }, ctx).valor).toBeNull();
  });

  it('data futura sem status fica pendente', () => {
    const r = normalizarRascunho({ valor: 10, data: '2027-01-05' }, ctx);
    expect(r.data).toBe('2027-01-05');
    expect(r.status).toBe('pendente');
  });

  it('data futura prevalece sobre status "paga" vindo da IA', () => {
    expect(normalizarRascunho({ valor: 10, data: '2027-01-05', status: 'paga' }, ctx).status).toBe('pendente');
  });

  it('data passada respeita o status pendente informado', () => {
    expect(normalizarRascunho({ valor: 10, data: '2026-12-01', status: 'pendente' }, ctx).status).toBe('pendente');
  });

  it('data inválida cai em hoje', () => {
    expect(normalizarRascunho({ valor: 10, data: '2026-02-31' }, ctx).data).toBe('2026-12-17');
    expect(normalizarRascunho({ valor: 10, data: 'ontem' }, ctx).data).toBe('2026-12-17');
  });

  it('tipo inválido vira despesa', () => {
    expect(normalizarRascunho({ tipo: 'qualquer', valor: 1 }, ctx).tipo).toBe('despesa');
  });

  it('slug de despesa é rejeitado quando o tipo é receita', () => {
    expect(normalizarRascunho({ tipo: 'receita', valor: 1, categoria: 'alimentacao' }, ctx).categoria).toBeNull();
    expect(normalizarRascunho({ tipo: 'despesa', valor: 1, categoria: 'salario' }, ctx).categoria).toBeNull();
  });

  it('receita usa o catálogo de receitas', () => {
    expect(normalizarRascunho({ tipo: 'receita', valor: 1, categoria: 'salario' }, ctx).categoria).toBe('salario');
  });

  it('casa a conta por nome sem acento nem maiúsculas e aceita parcelas no cartão', () => {
    const r = normalizarRascunho({ valor: 300, conta: 'nubank', parcelas: 3 }, ctx);
    expect(r.contaId).toBe('c2');
    expect(r.parcelas).toBe(3);
    expect(normalizarRascunho({ valor: 5, conta: 'ITAU' }, ctx).contaId).toBe('c3');
  });

  it('compra no cartão é sempre paga, mesmo com data futura ou "pendente" da IA (spec §5.3)', () => {
    expect(normalizarRascunho({ valor: 80, conta: 'nubank', data: '2027-01-05' }, ctx)).toMatchObject({ contaId: 'c2', status: 'paga' });
    expect(normalizarRascunho({ valor: 80, conta: 'nubank', status: 'pendente' }, ctx)).toMatchObject({ contaId: 'c2', status: 'paga' });
    // cartão não citado no texto não vale, e aí a regra da data volta a valer
    expect(normalizarRascunho({ valor: 80, conta: 'nubank', data: '2027-01-05' }, { ...ctx, texto: 'escola 80 dia 5' }))
      .toMatchObject({ contaId: null, status: 'pendente' });
  });

  it('parcelas sem cartão viram null', () => {
    expect(normalizarRascunho({ valor: 300, conta: 'carteira', parcelas: 3 }, ctx).parcelas).toBeNull();
    expect(normalizarRascunho({ valor: 300, parcelas: 3 }, ctx).parcelas).toBeNull();
  });

  it('parcelas fora de 2 a 48 viram null', () => {
    expect(normalizarRascunho({ valor: 1, conta: 'nubank', parcelas: 1 }, ctx).parcelas).toBeNull();
    expect(normalizarRascunho({ valor: 1, conta: 'nubank', parcelas: 49 }, ctx).parcelas).toBeNull();
  });

  it('conta que a IA devolveu como contaId também casa', () => {
    expect(normalizarRascunho({ valor: 1, contaId: 'c1' }, ctx).contaId).toBe('c1');
  });

  it('cartão só é escolhido se o texto citar o nome', () => {
    const r = normalizarRascunho({ valor: 1, conta: 'nubank' }, { ...ctx, texto: 'almoço 35 no pix' });
    expect(r.contaId).toBeNull();
    expect(normalizarRascunho({ valor: 1, conta: 'nubank' }, { ...ctx, texto: 'almoço 35 no Nubank' }).contaId).toBe('c2');
    // conta que não é cartão não precisa ser citada
    expect(normalizarRascunho({ valor: 1, conta: 'itau' }, { ...ctx, texto: 'almoço 35' }).contaId).toBe('c3');
  });

  it('limita a descrição a 120 caracteres e guarda a contraparte', () => {
    const r = normalizarRascunho({ valor: 1, descricao: 'x'.repeat(300), contraparte: ' Padaria ' }, ctx);
    expect(r.descricao).toHaveLength(120);
    expect(r.contraparte).toBe('Padaria');
  });

  it('lixo vira rascunho de despesa vazio', () => {
    for (const lixo of [null, undefined, 'texto', 42, []]) {
      expect(normalizarRascunho(lixo, ctx)).toEqual({
        tipo: 'despesa', valor: null, descricao: '', categoria: null, data: '2026-12-17',
        status: 'paga', contaId: null, parcelas: null, contraparte: null,
      });
    }
  });
});

describe('rascunhoDaResposta', () => {
  const escolha = (args: string) => ({
    message: { tool_calls: [{ id: '1', function: { name: 'registrar_rascunho', arguments: args } }] },
  });

  it('lê os argumentos da ferramenta e normaliza', () => {
    const r = rascunhoDaResposta(escolha('{"tipo":"despesa","valor":"35","categoria":"alimentacao"}'), { ...ctx, texto: 'almoço 35' });
    expect(r).toMatchObject({ valor: 35, categoria: 'alimentacao', status: 'paga' });
  });

  it('sem chamada de ferramenta devolve null', () => {
    expect(rascunhoDaResposta({ message: { content: 'oi' } }, ctx)).toBeNull();
    expect(rascunhoDaResposta({}, ctx)).toBeNull();
  });

  it('JSON inválido devolve null', () => {
    expect(rascunhoDaResposta(escolha('{quebrado'), ctx)).toBeNull();
  });

  it('ignora ferramenta de outro nome', () => {
    expect(rascunhoDaResposta(
      { message: { tool_calls: [{ id: '1', function: { name: 'outra', arguments: '{}' } }] } }, ctx,
    )).toBeNull();
  });
});

describe('validarEntrada', () => {
  const imagem = (n: number, mime = 'image/jpeg') => `data:${mime};base64,${'A'.repeat(n)}`;

  it('aceita texto até 500 caracteres', () => {
    expect(validarEntrada({ texto: ' almoço 35 ' })).toEqual({ texto: 'almoço 35', imagem: null });
    expect(() => validarEntrada({ texto: 'a'.repeat(501) })).toThrow();
  });

  it('exige texto ou imagem', () => {
    expect(() => validarEntrada({})).toThrow();
    expect(() => validarEntrada({ texto: '   ' })).toThrow();
  });

  it('aceita imagem data URL até 4 MB e rejeita maior ou não image/*', () => {
    expect(validarEntrada({ imagem: imagem(100) }).imagem).toBe(imagem(100));
    expect(() => validarEntrada({ imagem: imagem(4 * 1024 * 1024 + 1) })).toThrow();
    expect(() => validarEntrada({ imagem: imagem(100, 'application/pdf') })).toThrow();
    expect(() => validarEntrada({ imagem: 'https://exemplo.com/a.jpg' })).toThrow();
  });
});

describe('ESQUEMA_RASCUNHO', () => {
  it('descreve os campos do rascunho', () => {
    const props = (ESQUEMA_RASCUNHO as { properties: Record<string, unknown> }).properties;
    for (const campo of ['tipo', 'valor', 'descricao', 'categoria', 'data', 'status', 'conta', 'parcelas', 'contraparte']) {
      expect(props).toHaveProperty(campo);
    }
  });
});
