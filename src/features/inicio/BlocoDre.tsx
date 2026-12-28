// "DRE do mês" no Início empresarial: receita, margem de contribuição e resultado, com link para a DRE.
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatarPercentual } from '@/features/dre/apresentacao';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { percentualDaReceita, type DreMes } from '@/shared/lib/dre';

interface Props {
  dre: DreMes;
  carregando: boolean;
  erro: Error | null;
  tentarNovamente: () => void;
}

export function BlocoDre({ dre, carregando, erro, tentarNovamente }: Props) {
  const { receita_bruta: receita, margem_contribuicao: margem, lucro_liquido: lucro } = dre.valores;

  return (
    <Card>
      <CardHeader className="pb-3">
        <h2 className="font-display text-lg font-semibold leading-none tracking-tight">DRE do mês</h2>
      </CardHeader>
      <CardContent className="space-y-3">
        {carregando ? (
          <div aria-busy="true">
            <span className="sr-only">Carregando a DRE...</span>
            <Skeleton className="h-10 rounded-lg" />
          </div>
        ) : erro ? (
          <div className="space-y-3" role="alert">
            <p className="text-sm text-muted-foreground">Não foi possível carregar a DRE.</p>
            <Button variant="outline" className="h-11 sm:h-9" onClick={tentarNovamente}>Tentar novamente</Button>
          </div>
        ) : (
          <>
            <p className="text-sm tabular-nums">
              Receita {formatarBRL(receita)} · Margem de contribuição {formatarPercentual(percentualDaReceita(margem, receita))}
              {' · '}Resultado {formatarPercentual(percentualDaReceita(lucro, receita))}
            </p>
            <p className="text-sm">
              <Link to="/dre" className="inline-flex min-h-11 items-center font-medium text-green-700 underline-offset-4 hover:underline dark:text-green-400 sm:min-h-0">
                Ver DRE
              </Link>
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
