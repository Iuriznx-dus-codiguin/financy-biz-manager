// "Objetivos" no Início pessoal: até 2 em andamento, os de prazo mais próximo, com a barra e o percentual em texto.
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useObjetivos } from '@/features/metas/useObjetivos';
import { BarraDoOrcamento } from '@/features/orcamento/BarraDoOrcamento';
import { formatarDataBR } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { progressoDoObjetivo, situacaoDoObjetivo } from '@/shared/lib/objetivos';

const NA_TELA = 2;
const LINK = 'inline-flex min-h-11 items-center font-medium text-green-700 underline-offset-4 hover:underline dark:text-green-400 sm:min-h-0';

export function BlocoObjetivos({ hoje }: { hoje: string }) {
  const objetivosQ = useObjetivos();
  const objetivos = objetivosQ.data ?? [];
  const emAndamento = objetivos
    .filter((o) => situacaoDoObjetivo(o, hoje) === 'em_andamento')
    .sort((a, b) => a.prazo.localeCompare(b.prazo))
    .slice(0, NA_TELA);

  return (
    <Card>
      <CardHeader className="pb-3">
        <h2 className="font-display text-lg font-semibold leading-none tracking-tight">Objetivos</h2>
      </CardHeader>
      <CardContent className="space-y-3">
        {objetivosQ.isLoading ? (
          <div aria-busy="true">
            <span className="sr-only">Carregando os objetivos...</span>
            <Skeleton className="h-16 rounded-lg" />
          </div>
        ) : objetivosQ.error ? (
          <div className="space-y-3" role="alert">
            <p className="text-sm text-muted-foreground">Não foi possível carregar os objetivos.</p>
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => void objetivosQ.refetch()}>Tentar novamente</Button>
          </div>
        ) : objetivos.length === 0 ? (
          <p className="text-sm"><Link to="/metas" className={LINK}>Crie um objetivo</Link></p>
        ) : emAndamento.length === 0 ? (
          <p className="text-sm">
            <Link to="/metas" className={LINK}>Todos os objetivos estão concluídos ou atrasados</Link>
          </p>
        ) : (
          <>
            <ul className="space-y-4">
              {emAndamento.map((o) => {
                const progresso = progressoDoObjetivo(o);
                const guardado = `${formatarBRL(o.valor_atual)} guardado de ${formatarBRL(o.valor_meta)}`;
                return (
                  <li key={o.id} className="space-y-2">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                      <h3 className="min-w-0 break-words font-medium">{o.titulo}</h3>
                      <p className="shrink-0 text-sm text-muted-foreground">Prazo: {formatarDataBR(o.prazo)}</p>
                    </div>
                    <BarraDoOrcamento nome={o.titulo} percentual={progresso} nivel="ok" texto={`${progresso}%, ${guardado}`} />
                    <p className="text-sm font-medium">{progresso}% · {guardado}</p>
                  </li>
                );
              })}
            </ul>
            <p className="text-sm"><Link to="/metas" className={LINK}>Ver objetivos</Link></p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
