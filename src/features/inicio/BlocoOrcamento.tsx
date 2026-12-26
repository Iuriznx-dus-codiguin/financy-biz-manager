// "Orçamento de <mês>" no Início pessoal: barra geral do mês corrente e a pior categoria quando chega a 80%.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useUserContext } from '@/features/dashboards/useUserContext';
import { paraRegraCategorizada, type Lancamento } from '@/features/financeiro/modelo';
import { nomeDoMes, textoDoSaldo } from '@/features/orcamento/apresentacao';
import { BarraDoOrcamento } from '@/features/orcamento/BarraDoOrcamento';
import { useOrcamentos } from '@/features/orcamento/useOrcamentos';
import { nomeDaCategoria } from '@/shared/lib/categorias';
import { inicioDoMes } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { nivelDoOrcamento, resumoDoOrcamento } from '@/shared/lib/orcamento';

const LINK = 'inline-flex min-h-11 items-center font-medium text-green-700 underline-offset-4 hover:underline dark:text-green-400 sm:min-h-0';

export function BlocoOrcamento({ lancamentos, hoje }: { lancamentos: Lancamento[]; hoje: string }) {
  const { currentDashboardType: perfil } = useUserContext();
  const orcamentosQ = useOrcamentos();
  const mes = inicioDoMes(hoje);
  const resumo = useMemo(
    () => resumoDoOrcamento(orcamentosQ.data ?? [], lancamentos.map(paraRegraCategorizada), mes),
    [orcamentosQ.data, lancamentos, mes],
  );
  const restante = resumo.orcado - resumo.gasto;
  const texto = textoDoSaldo(resumo.percentual, restante);
  const pior = resumo.pior && resumo.pior.nivel !== 'ok' ? resumo.pior : null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <h2 className="font-display text-lg font-semibold leading-none tracking-tight">Orçamento de {nomeDoMes(mes, false)}</h2>
      </CardHeader>
      <CardContent className="space-y-3">
        {orcamentosQ.isLoading ? (
          <div aria-busy="true">
            <span className="sr-only">Carregando o orçamento...</span>
            <Skeleton className="h-16 rounded-lg" />
          </div>
        ) : orcamentosQ.error ? (
          <div className="space-y-3" role="alert">
            <p className="text-sm text-muted-foreground">Não foi possível carregar o orçamento.</p>
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => void orcamentosQ.refetch()}>Tentar novamente</Button>
          </div>
        ) : resumo.itens.length === 0 ? (
          <p className="text-sm">
            <Link to="/orcamento" className={LINK}>Defina limites para seus gastos</Link>
          </p>
        ) : (
          <>
            <BarraDoOrcamento
              nome="Total do orçamento"
              percentual={resumo.percentual}
              nivel={nivelDoOrcamento(resumo.gasto, resumo.orcado)}
              texto={texto}
            />
            <div>
              <p className="text-sm font-medium">{texto}</p>
              <p className="text-sm text-muted-foreground">{formatarBRL(resumo.gasto)} de {formatarBRL(resumo.orcado)}</p>
            </div>
            {pior && (
              <p className="flex items-start gap-2 text-sm">
                <AlertTriangle
                  aria-hidden="true"
                  className={cn('mt-0.5 h-4 w-4 shrink-0', pior.nivel === 'estourado' ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400')}
                />
                <span className="min-w-0 break-words">
                  <span className="font-medium">
                    {nomeDaCategoria(perfil, 'despesa', pior.categoria, pior.categoria_personalizada)} {pior.percentual}%
                  </span>
                  {pior.nivel !== 'estourado' ? ' · atenção, perto do limite'
                    : pior.restante === 0 ? ' · atingiu o limite' : ' · orçamento estourado'}
                </span>
              </p>
            )}
            <p className="text-sm"><Link to="/orcamento" className={LINK}>Ver orçamento</Link></p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
