import { useState, useMemo, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { SectionTourTrigger } from '@/features/onboarding/tour/SectionTourTrigger';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Plus, Edit2, Trash2, TrendingUp, TrendingDown, Folder } from 'lucide-react';
import { iconeDaCategoria } from '@/shared/ui/iconesCategoria';
import { useCategoriasPersonalizadas, CategoriaPersonalizada } from '@/features/categorias/useCategoriasPersonalizadas';
import { useAppContext } from '@/features/financeiro/AppContext';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useAssinatura } from '@/features/assinatura/useAssinatura';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { apenasAUltima } from './apenasAUltima';
import { grupoAoTrocarTipo } from '@/features/dre/apresentacao';
import { gruposPermitidos, grupoPadrao, ROTULO_GRUPO_DRE, type GrupoDre } from '@/shared/lib/categorias';
import { dataLocal } from '@/shared/lib/datas';
import { mensagemDeErro } from '@/shared/lib/erros';

// Mesmos nomes do mapa em shared/ui/iconesCategoria.ts.
const iconOptions = [
  'folder', 'utensils', 'car', 'home', 'heart', 'book-open', 'gamepad-2',
  'shopping-cart', 'briefcase', 'trending-up', 'credit-card', 'banknote',
  'building', 'plane', 'smartphone', 'laptop', 'shirt', 'coffee', 'fuel',
  'graduation-cap', 'stethoscope', 'dumbbell', 'music', 'palette'
];

const coresDisponiveis = [
  '#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6', 
  '#06B6D4', '#F97316', '#EC4899', '#84CC16', '#6366F1',
  '#14B8A6', '#F43F5E', '#A855F7', '#22D3EE', '#FB923C'
];

const CATEGORIA_VAZIA = {
  nome: '',
  tipo: 'despesa' as 'receita' | 'despesa' | 'ambos',
  cor: '#3B82F6',
  icone: 'folder',
  grupo_dre: grupoPadrao('despesa') as GrupoDre,
};

/** Categorias personalizadas do perfil atual, como seção de Configurações (`/configuracoes#categorias`). */
export function CategoriasSecao() {
  const { categorias, loading, adicionarCategoria, atualizarCategoria, removerCategoria, contarUsoCategoria, temOrcamentoNaCategoria } = useCategoriasPersonalizadas();
  const { despesas, receitas } = useAppContext();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingCategoria, setEditingCategoria] = useState<CategoriaPersonalizada | null>(null);
  const [deletingCategoria, setDeletingCategoria] = useState<CategoriaPersonalizada | null>(null);
  const [deletingUsageCount, setDeletingUsageCount] = useState<number | null>(null);
  const [deletingTemOrcamento, setDeletingTemOrcamento] = useState(false);
  // Só a contagem da categoria aberta no diálogo vale: fechar ou abrir outra descarta a que ainda vai chegar.
  const contagemDaRemocao = useRef(0);
  const [novaCategoria, setNovaCategoria] = useState(CATEGORIA_VAZIA);
  // Cobre a gravação e a releitura: um segundo clique criaria a categoria outra vez.
  const [enviando, setEnviando] = useState(false);
  const { currentDashboard } = useDashboard();
  // A DRE é só empresarial: no pessoal o grupo não aparece nem é gravado.
  const empresarial = currentDashboard?.type === 'business';
  // Sem assinatura, Configurações continua aberta, mas o banco recusa a escrita: a lista fica só para leitura.
  const { bloqueada } = useAssinatura();
  const { hash, key } = useLocation();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const secaoRef = useRef<HTMLDivElement>(null);
  const jaRolou = useRef('');

  // `#categorias`: rola até a seção e foca o título, uma vez por navegação, depois que a lista tem a altura final.
  useEffect(() => {
    if (hash !== '#categorias' || loading || jaRolou.current === key) return;
    jaRolou.current = key;
    const semAnimacao = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    tituloRef.current?.focus({ preventScroll: true });
    secaoRef.current?.scrollIntoView({ behavior: semAnimacao ? 'auto' : 'smooth', block: 'start' });
  }, [hash, key, loading]);

  // Calcular gastos do mês atual por categoria
  const gastosPorCategoria = useMemo(() => {
    const inicio = startOfMonth(new Date());
    const fim = endOfMonth(new Date());
    
    const despesasDoMes = despesas.filter(despesa => {
      const dataDespesa = dataLocal(despesa.data);
      return dataDespesa >= inicio && dataDespesa <= fim;
    });

    const receitasDoMes = receitas.filter(receita => {
      const dataReceita = dataLocal(receita.data);
      return dataReceita >= inicio && dataReceita <= fim;
    });

    const gastos = new Map<string, { despesas: number; receitas: number }>();

    despesasDoMes.forEach(despesa => {
      const categoria = despesa.categoria_personalizada || despesa.categoria;
      const atual = gastos.get(categoria) || { despesas: 0, receitas: 0 };
      gastos.set(categoria, { ...atual, despesas: atual.despesas + Number(despesa.valor) });
    });

    receitasDoMes.forEach(receita => {
      const categoria = receita.categoria_personalizada || receita.categoria;
      const atual = gastos.get(categoria) || { despesas: 0, receitas: 0 };
      gastos.set(categoria, { ...atual, receitas: atual.receitas + Number(receita.valor) });
    });

    return gastos;
  }, [despesas, receitas]);

  // Fechar de qualquer jeito (Cancelar, Esc, X) limpa o formulário: "Nova Categoria" não reabre em modo de edição.
  const aoMudarDialogo = (aberto: boolean) => {
    setIsDialogOpen(aberto);
    if (!aberto) {
      setEditingCategoria(null);
      setNovaCategoria(CATEGORIA_VAZIA);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    
    const { grupo_dre, ...semGrupo } = novaCategoria;
    const dados = empresarial ? { ...semGrupo, grupo_dre } : semGrupo;
    setEnviando(true);
    try {
      if (editingCategoria) {
        await atualizarCategoria(editingCategoria.id, dados);
      } else {
        await adicionarCategoria({ ...dados, ativo: true });
      }
      
      aoMudarDialogo(false);
    } catch (error) {
      console.error('Erro ao salvar categoria:', error);
    } finally {
      setEnviando(false);
    }
  };

  const handleEdit = (categoria: CategoriaPersonalizada) => {
    setEditingCategoria(categoria);
    setNovaCategoria({
      nome: categoria.nome,
      tipo: categoria.tipo,
      cor: categoria.cor,
      icone: categoria.icone,
      grupo_dre: grupoAoTrocarTipo(categoria.grupo_dre ?? grupoPadrao(categoria.tipo), categoria.tipo),
    });
    setIsDialogOpen(true);
  };

  const fecharRemocao = () => {
    contagemDaRemocao.current++;
    setDeletingCategoria(null);
    setDeletingUsageCount(null);
  };

  const handleDelete = async (categoria: CategoriaPersonalizada) => {
    const aindaAberta = apenasAUltima(contagemDaRemocao);
    setDeletingCategoria(categoria);
    setDeletingUsageCount(null);
    setDeletingTemOrcamento(false);
    try {
      const [uso, temOrcamento] = await Promise.all([
        contarUsoCategoria(categoria.nome),
        temOrcamentoNaCategoria(categoria),
      ]);
      if (!aindaAberta()) return;
      setDeletingTemOrcamento(temOrcamento);
      setDeletingUsageCount(uso);
    } catch (error) {
      if (!aindaAberta()) return;
      // Sem saber o uso, a remoção não é oferecida.
      console.error('Erro ao contar uso de categoria:', error);
      setDeletingCategoria(null);
      const { toast: sonnerToast } = await import('sonner');
      sonnerToast.error('Não foi possível verificar o uso da categoria', { description: mensagemDeErro(error) });
    }
  };

  const confirmDelete = async () => {
    if (!deletingCategoria) return;
    if (deletingUsageCount && deletingUsageCount > 0) {
      const { toast: sonnerToast } = await import('sonner');
      sonnerToast.error('Não é possível remover esta categoria', {
        description: `Existem ${deletingUsageCount} transação(ões) vinculadas. Reatribua-as antes de remover.`,
      });
      return;
    }
    await removerCategoria(deletingCategoria.id);
    fecharRemocao();
  };

  const getIcon = iconeDaCategoria;

  return (
    // Sem assinatura há um aviso fixo no topo: a rolagem até a seção para abaixo dele.
    <Card ref={secaoRef} id="categorias" className={bloqueada ? 'scroll-mt-48 sm:scroll-mt-32' : 'scroll-mt-4'}>
      <CardHeader className="gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-1">
            <CardTitle ref={tituloRef} tabIndex={-1} className="flex min-w-0 items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Folder aria-hidden="true" className="h-5 w-5 shrink-0" />
              <span className="min-w-0 break-words">{currentDashboard ? `Categorias do perfil ${currentDashboard.name}` : 'Categorias'}</span>
            </CardTitle>
            <SectionTourTrigger tourId="categorias" />
          </div>
          <p className="text-sm text-muted-foreground">Categorias personalizadas de receitas e despesas, com a movimentação deste mês.</p>
        </div>

        {/* Durante o envio o diálogo não fecha (Cancelar, Esc, X ou clique fora). */}
        <Dialog open={isDialogOpen} onOpenChange={(a) => { if (a || !enviando) aoMudarDialogo(a); }}>
          <DialogTrigger asChild>
            <Button className="h-11 shrink-0 sm:h-10" disabled={bloqueada} data-tutorial="add-categoria-btn">
              <Plus aria-hidden="true" className="mr-2 h-4 w-4" />
              Nova Categoria
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editingCategoria ? 'Editar Categoria' : 'Nova Categoria'}
              </DialogTitle>
            </DialogHeader>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="nome">Nome da Categoria</Label>
                <Input
                  id="nome"
                  value={novaCategoria.nome}
                  onChange={(e) => setNovaCategoria(prev => ({ ...prev, nome: e.target.value }))}
                  placeholder="Ex: Alimentação, Vendas..."
                  required
                />
              </div>
              
              <div>
                <Label htmlFor="tipo">Tipo da Categoria</Label>
                <Select
                  value={novaCategoria.tipo}
                  onValueChange={(value: 'receita' | 'despesa' | 'ambos') => 
                    setNovaCategoria(prev => ({ ...prev, tipo: value, grupo_dre: grupoAoTrocarTipo(prev.grupo_dre, value) }))
                  }
                >
                  <SelectTrigger id="tipo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="despesa">Apenas Despesas</SelectItem>
                    <SelectItem value="receita">Apenas Receitas</SelectItem>
                    <SelectItem value="ambos">Ambos</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              {empresarial && (
                <div>
                  <Label htmlFor="grupo-dre">Grupo da DRE</Label>
                  <Select
                    value={novaCategoria.grupo_dre}
                    // Quando o tipo troca as opções, o Select avisa com "" antes de achar a nova: não é uma escolha.
                    onValueChange={(value) => value && setNovaCategoria(prev => ({ ...prev, grupo_dre: value as GrupoDre }))}
                  >
                    <SelectTrigger id="grupo-dre" className="h-11 sm:h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {gruposPermitidos(novaCategoria.tipo).map(grupo => (
                        <SelectItem key={grupo} value={grupo}>{ROTULO_GRUPO_DRE[grupo]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="mt-1 text-xs text-muted-foreground">A linha da DRE em que esta categoria entra.</p>
                </div>
              )}

              <div>
                <Label htmlFor="cor">Cor da Categoria</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {coresDisponiveis.map(cor => (
                    <button
                      key={cor}
                      type="button"
                      aria-label={`Cor ${cor}`}
                      aria-pressed={novaCategoria.cor === cor}
                      className={`w-11 h-11 sm:w-8 sm:h-8 rounded-full border-2 ${
                        novaCategoria.cor === cor ? 'border-primary' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: cor }}
                      onClick={() => setNovaCategoria(prev => ({ ...prev, cor }))}
                    />
                  ))}
                </div>
              </div>
              
              <div>
                <Label htmlFor="icone">Ícone da Categoria</Label>
                <Select
                  value={novaCategoria.icone}
                  onValueChange={(value) => setNovaCategoria(prev => ({ ...prev, icone: value }))}
                >
                  <SelectTrigger id="icone">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {iconOptions.map(icon => {
                      const IconComponent = getIcon(icon);
                      return (
                        <SelectItem key={icon} value={icon}>
                          <div className="flex items-center gap-2">
                            <IconComponent className="h-4 w-4" />
                            {icon}
                          </div>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 sm:min-h-0"
                  disabled={enviando}
                  onClick={() => aoMudarDialogo(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" className="min-h-11 sm:min-h-0" disabled={enviando}>
                  {enviando ? 'Salvando...' : editingCategoria ? 'Atualizar' : 'Criar'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </CardHeader>

      <CardContent className="space-y-4">
        {bloqueada && (
          <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
            Assine um plano para criar ou editar categorias.
          </p>
        )}

        {loading ? (
          <div role="status" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <span className="sr-only">Carregando categorias...</span>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} aria-hidden="true" className="h-32 rounded-xl bg-muted animate-pulse" />
            ))}
          </div>
        ) : categorias.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center">
            <p className="font-semibold text-foreground">Nenhuma categoria encontrada</p>
            <p className="text-sm text-muted-foreground">Crie sua primeira categoria personalizada para organizar melhor suas finanças.</p>
          </div>
        ) : (
          /* Grid de categorias com gastos do mês */
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {categorias.map(categoria => {
              const IconComponent = getIcon(categoria.icone);
              const gastos = gastosPorCategoria.get(categoria.nome) || { despesas: 0, receitas: 0 };
              const valorLiquido = gastos.receitas - gastos.despesas;

              return (
                <li key={categoria.id} className="rounded-lg border p-4">
                  <div className="mb-3 flex items-start gap-3">
                    <div
                      aria-hidden="true"
                      className="p-2 rounded-lg"
                      style={{ backgroundColor: `${categoria.cor}20`, color: categoria.cor }}
                    >
                      <IconComponent className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="break-words font-semibold text-foreground">{categoria.nome}</h4>
                      <Badge variant="secondary" className="text-xs">
                        {categoria.tipo === 'ambos' ? 'Receitas & Despesas' :
                         categoria.tipo === 'receita' ? 'Receitas' : 'Despesas'}
                      </Badge>
                      {empresarial && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          DRE: {ROTULO_GRUPO_DRE[categoria.grupo_dre ?? grupoPadrao(categoria.tipo)]}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 sm:h-9 sm:w-9"
                        disabled={bloqueada}
                        aria-label={`Editar a categoria ${categoria.nome}`}
                        onClick={() => handleEdit(categoria)}
                      >
                        <Edit2 aria-hidden="true" className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 sm:h-9 sm:w-9"
                        disabled={bloqueada}
                        aria-label={`Remover a categoria ${categoria.nome}`}
                        onClick={() => handleDelete(categoria)}
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {categoria.tipo !== 'receita' && gastos.despesas > 0 && (
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <TrendingDown className="h-4 w-4 text-destructive" />
                          Despesas
                        </div>
                        <span className="text-sm font-medium text-destructive">
                          -R$ {gastos.despesas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    )}

                    {categoria.tipo !== 'despesa' && gastos.receitas > 0 && (
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <TrendingUp className="h-4 w-4 text-green-700 dark:text-green-500" />
                          Receitas
                        </div>
                        <span className="text-sm font-medium text-green-700 dark:text-green-500">
                          +R$ {gastos.receitas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    )}

                    {categoria.tipo === 'ambos' && (gastos.receitas > 0 || gastos.despesas > 0) && (
                      <div className="pt-2 border-t">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium text-muted-foreground">Saldo:</span>
                          <span className={`text-sm font-bold ${
                            valorLiquido >= 0 ? 'text-green-700 dark:text-green-500' : 'text-destructive'
                          }`}>
                            {valorLiquido >= 0 ? '+' : ''}R$ {valorLiquido.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    )}

                    {gastos.receitas === 0 && gastos.despesas === 0 && (
                      <div className="text-center py-2">
                        <span className="text-sm text-muted-foreground">Nenhuma movimentação este mês</span>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={!!deletingCategoria} onOpenChange={(open) => { if (!open) fecharRemocao(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover categoria?</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingUsageCount === null && (
                <>Verificando uso da categoria "{deletingCategoria?.nome}"...</>
              )}
              {deletingUsageCount !== null && deletingUsageCount > 0 && (
                <span className="text-destructive">
                  Esta categoria está vinculada a <strong>{deletingUsageCount}</strong> transação(ões)
                  e <strong>não pode ser removida</strong>. Reatribua ou exclua as transações
                  associadas antes de tentar novamente.
                </span>
              )}
              {deletingUsageCount === 0 && (
                <>
                  Tem certeza que deseja remover a categoria "{deletingCategoria?.nome}"? Esta ação não pode ser desfeita.
                  {deletingTemOrcamento && ' O limite de orçamento desta categoria também será removido.'}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11 sm:min-h-0">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deletingUsageCount === null || (deletingUsageCount ?? 0) > 0}
              className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90 sm:min-h-0"
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
