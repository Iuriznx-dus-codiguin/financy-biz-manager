import { describe, expect, it } from 'vitest';
import { categoriasDo } from '@/shared/lib/categorias';
import { categoriaParaGravar, opcoesDeCategoria } from './opcoes';

const personalizadas = [
  { id: '1', nome: 'Brindes', tipo: 'despesa' as const, cor: '#111111', icone: 'folder' },
  { id: '2', nome: 'Eventos', tipo: 'ambos' as const, cor: '#222222', icone: 'music' },
  { id: '3', nome: 'Consultoria', tipo: 'receita' as const, cor: '#333333', icone: 'briefcase' },
];
const rotulos = (perfil: 'personal' | 'business') => opcoesDeCategoria(perfil, 'despesa', []).map((o) => o.rotulo);

describe('opcoesDeCategoria', () => {
  it('no empresarial traz o catálogo da empresa', () => {
    expect(rotulos('business')).toContain('Marketing / Publicidade');
    expect(rotulos('business')).not.toContain('Moradia');
  });

  it('no pessoal traz o catálogo pessoal, na ordem', () => {
    expect(rotulos('personal')).toContain('Moradia');
    expect(rotulos('personal')).not.toContain('Marketing / Publicidade');
    expect(opcoesDeCategoria('personal', 'despesa', []).map((o) => o.valor)).toEqual(
      categoriasDo('personal', 'despesa').map((c) => c.slug),
    );
  });

  it('põe as personalizadas do tipo depois do catálogo', () => {
    const opcoes = opcoesDeCategoria('business', 'despesa', personalizadas);
    const doCatalogo = categoriasDo('business', 'despesa').length;
    expect(opcoes.slice(doCatalogo).map((o) => o.valor)).toEqual(['Brindes', 'Eventos']);
    expect(opcoes[doCatalogo]).toMatchObject({ rotulo: 'Brindes', cor: '#111111' });
  });
});

describe('categoriaParaGravar', () => {
  const gravar = (valor: string, inicial?: { categoria: string; categoriaPersonalizada: string | null }) =>
    categoriaParaGravar(valor, 'business', 'despesa', personalizadas, inicial);

  it('catálogo grava o slug; personalizada grava outros + nome', () => {
    expect(gravar('marketing')).toEqual({ categoria: 'marketing', categoriaPersonalizada: null });
    expect(gravar('Brindes')).toEqual({ categoria: 'outros', categoriaPersonalizada: 'Brindes' });
  });

  it('valor antigo sem mudança preserva os dois campos', () => {
    const antigo = { categoria: 'alimentacao', categoriaPersonalizada: null };
    expect(gravar('alimentacao', antigo)).toEqual(antigo);
    const removida = { categoria: 'vendas', categoriaPersonalizada: 'Apagada' };
    expect(gravar('Apagada', removida)).toEqual(removida);
  });

  it('valor trocado segue a escolha', () => {
    expect(gravar('marketing', { categoria: 'alimentacao', categoriaPersonalizada: null }))
      .toEqual({ categoria: 'marketing', categoriaPersonalizada: null });
  });

  it('slug fora do catálogo e das personalizadas nunca vira personalizada', () => {
    expect(gravar('alimentacao')).toBeNull();
    expect(gravar('Consultoria')).toBeNull();
  });
});
