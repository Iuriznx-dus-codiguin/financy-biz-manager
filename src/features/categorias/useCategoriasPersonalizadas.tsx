import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/features/auth/useAuth';
import { useDashboard } from '@/features/dashboards/useDashboard';
import type { GrupoDre } from '@/shared/lib/categorias';
import { ehColunaAusente, ehTabelaAusente, mensagemDeErro } from '@/shared/lib/erros';
import { tabelaNova } from '@/shared/lib/tabelasNovas';

type CategoriaPersonalizadaFromDB = {
  id: string;
  user_id: string;
  nome: string;
  tipo: string;
  cor: string;
  icone: string;
  ativo: boolean;
  created_at: string;
  updated_at: string;
  dashboard_id: string | null;
  grupo_dre?: string | null;
};

export interface CategoriaPersonalizada {
  id: string;
  user_id: string;
  nome: string;
  tipo: 'receita' | 'despesa' | 'ambos';
  cor: string;
  icone: string;
  ativo: boolean;
  created_at: string;
  updated_at: string;
  dashboard_id?: string;
  /** Grupo da DRE (perfil empresarial); ausente ou nulo vale o padrão do tipo. */
  grupo_dre?: GrupoDre | null;
}

/** Banco ainda sem a coluna `grupo_dre` (migração não aplicada): grava sem o grupo. */
async function gravarComGrupo<D extends { grupo_dre?: GrupoDre | null }, R extends { error: unknown }>(
  dados: D, gravar: (dados: D) => PromiseLike<R>,
): Promise<R> {
  const resposta = await gravar(dados);
  if (!resposta.error || !('grupo_dre' in dados) || !ehColunaAusente(resposta.error)) return resposta;
  const semGrupo = { ...dados };
  delete semGrupo.grupo_dre;
  return gravar(semGrupo);
}

export const useCategoriasPersonalizadas = () => {
  const [categorias, setCategorias] = useState<CategoriaPersonalizada[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<Error | null>(null);
  const { user } = useAuth();
  const { toast } = useToast();
  const { currentDashboard, loading: carregandoPerfis } = useDashboard();
  const dashboardId = currentDashboard?.id;
  // Só a leitura mais recente vale: trocar de perfil não deixa a resposta do anterior sobrescrever a lista.
  const ultimaLeitura = useRef(0);

  /** `silencioso` relê sem voltar ao estado de carregando (a tela por trás continua montada). */
  const fetchCategorias = async (silencioso = false) => {
    const leitura = ++ultimaLeitura.current;
    // Enquanto os perfis carregam, a lista continua carregando. Terminado sem perfil, não há o que ler:
    // fica vazia em vez de carregar para sempre.
    if (!user || !dashboardId) {
      setCategorias([]);
      setLoading(carregandoPerfis);
      return;
    }

    try {
      if (!silencioso) setLoading(true);
      setErro(null);
      const { data, error } = await supabase
        .from('categorias_personalizadas')
        .select('*')
        .eq('user_id', user.id)
        .eq('dashboard_id', dashboardId)
        .eq('ativo', true)
        .order('nome');

      if (leitura !== ultimaLeitura.current) return;
      if (error) throw error;
      const categoriasFormatadas = (data || []).map((cat: CategoriaPersonalizadaFromDB): CategoriaPersonalizada => ({
        ...cat,
        tipo: cat.tipo as 'receita' | 'despesa' | 'ambos',
        dashboard_id: cat.dashboard_id || undefined,
        grupo_dre: cat.grupo_dre as GrupoDre | null | undefined,
      }));
      setCategorias(categoriasFormatadas);
    } catch (error) {
      if (leitura !== ultimaLeitura.current) return;
      // Banco ainda sem a tabela ou a coluna do perfil (42703 = coluna inexistente no filtro): lista vazia.
      if (ehTabelaAusente(error) || ehColunaAusente(error) || (error as { code?: string }).code === '42703') {
        setCategorias([]);
        return;
      }
      console.error('Erro ao buscar categorias:', error);
      setErro(new Error(mensagemDeErro(error)));
      toast({
        title: "Erro",
        description: "Não foi possível carregar as categorias.",
        variant: "destructive",
      });
    } finally {
      if (leitura === ultimaLeitura.current) setLoading(false);
    }
  };

  const adicionarCategoria = async (categoria: Omit<CategoriaPersonalizada, 'id' | 'user_id' | 'created_at' | 'updated_at'> & { ativo?: boolean }) => {
    if (!user) return;

    try {
      const { data, error } = await gravarComGrupo(
        { ...categoria, user_id: user.id, dashboard_id: dashboardId, ativo: categoria.ativo ?? true },
        (dados) => supabase.from('categorias_personalizadas').insert(dados).select().single(),
      );

      if (error) throw error;
      
      const novaCategoria: CategoriaPersonalizada = {
        ...data,
        tipo: data.tipo as 'receita' | 'despesa' | 'ambos',
        dashboard_id: data.dashboard_id || undefined,
        grupo_dre: (data as CategoriaPersonalizadaFromDB).grupo_dre as GrupoDre | null | undefined,
      };
      setCategorias(prev => [...prev, novaCategoria]);
      toast({
        title: "Sucesso",
        description: "Categoria criada com sucesso!",
      });
      
      return data;
    } catch (error) {
      console.error('Erro ao adicionar categoria:', error);
      toast({
        title: "Erro",
        description: "Não foi possível criar a categoria.",
        variant: "destructive",
      });
      throw error;
    }
  };

  const atualizarCategoria = async (id: string, updates: Partial<CategoriaPersonalizada>) => {
    if (!user) return;

    try {
      const { data, error } = await gravarComGrupo(
        updates,
        (dados) => supabase.from('categorias_personalizadas').update(dados).eq('id', id).eq('user_id', user.id).select().single(),
      );

      if (error) throw error;
      
      const categoriaAtualizada: CategoriaPersonalizada = {
        ...data,
        tipo: data.tipo as 'receita' | 'despesa' | 'ambos',
        dashboard_id: data.dashboard_id || undefined,
        grupo_dre: (data as CategoriaPersonalizadaFromDB).grupo_dre as GrupoDre | null | undefined,
      };
      setCategorias(prev => prev.map(cat => cat.id === id ? categoriaAtualizada : cat));
      toast({
        title: "Sucesso",
        description: "Categoria atualizada com sucesso!",
      });
      
      return data;
    } catch (error) {
      console.error('Erro ao atualizar categoria:', error);
      toast({
        title: "Erro",
        description: "Não foi possível atualizar a categoria.",
        variant: "destructive",
      });
      throw error;
    }
  };

  /**
   * Conta quantas transações (receitas + despesas) ainda referenciam a categoria.
   * Útil para alertar o usuário antes de remover.
   * A personalizada é gravada como `categoria: 'outros'` + `categoria_personalizada: <nome>`.
   * Se uma das contagens falhar, lança o erro: falha não é "sem uso".
   */
  const contarUsoCategoria = async (categoriaNome: string): Promise<number> => {
    if (!user || !dashboardId) return 0;
    const [receitas, despesas] = await Promise.all([
      supabase
        .from('receitas')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('dashboard_id', dashboardId)
        .eq('categoria_personalizada', categoriaNome),
      supabase
        .from('despesas')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('dashboard_id', dashboardId)
        .eq('categoria_personalizada', categoriaNome),
    ]);
    const erro = receitas.error ?? despesas.error;
    if (erro) throw erro;
    return (receitas.count || 0) + (despesas.count || 0);
  };

  /**
   * Se remover a categoria também apaga um limite de orçamento (gatilho no banco). Só serve para o aviso do
   * diálogo: entrada não tem limite, outra categoria de gasto com o mesmo nome o mantém, e uma leitura que
   * falha (ou tabela ainda ausente) não impede a remoção.
   */
  const temOrcamentoNaCategoria = async (categoria: CategoriaPersonalizada): Promise<boolean> => {
    const outraComONome = categorias.some(
      (c) => c.id !== categoria.id && c.nome === categoria.nome && c.tipo !== 'receita');
    if (!dashboardId || categoria.tipo === 'receita' || outraComONome) return false;
    const { count, error } = await tabelaNova('orcamentos')
      .select('id', { count: 'exact', head: true })
      .eq('dashboard_id', dashboardId)
      .eq('categoria_personalizada', categoria.nome);
    return !error && (count ?? 0) > 0;
  };

  const removerCategoria = async (id: string) => {
    if (!user) return;

    try {
      const { error } = await supabase
        .from('categorias_personalizadas')
        .update({ ativo: false })
        .eq('id', id)
        .eq('user_id', user.id);

      if (error) throw error;

      setCategorias(prev => prev.filter(cat => cat.id !== id));
      toast({
        title: "Sucesso",
        description: "Categoria removida com sucesso!",
      });
    } catch (error) {
      console.error('Erro ao remover categoria:', error);
      toast({
        title: "Erro",
        description: "Não foi possível remover a categoria.",
        variant: "destructive",
      });
      throw error;
    }
  };

  const getCategoriasParaTipo = (tipo: 'receita' | 'despesa') => {
    return categorias.filter(cat => cat.tipo === tipo || cat.tipo === 'ambos');
  };

  const getCategoriasPorCor = () => {
    const cores = new Map<string, CategoriaPersonalizada[]>();
    categorias.forEach(categoria => {
      const categoriasComCor = cores.get(categoria.cor) || [];
      cores.set(categoria.cor, [...categoriasComCor, categoria]);
    });
    return cores;
  };

  useEffect(() => {
    // Ao trocar de perfil, as categorias do anterior saem da tela antes de a nova leitura chegar.
    setCategorias([]);
    setLoading(true);
    fetchCategorias();
  }, [user?.id, dashboardId, carregandoPerfis]);

  return {
    categorias,
    loading,
    erro,
    adicionarCategoria,
    atualizarCategoria,
    removerCategoria,
    contarUsoCategoria,
    temOrcamentoNaCategoria,
    getCategoriasParaTipo,
    getCategoriasPorCor,
    refetch: fetchCategorias
  };
};