// "Impostos" no Início empresarial: o próximo DAS e o teto do MEI, ou o caminho para informar o regime.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatarPercentual } from '@/features/dre/apresentacao';
import { detalheDoSimples, PARAMETRO_INDISPONIVEL, proximaGuia } from '@/features/impostos/apresentacao';
import { SeloEstimativa } from '@/features/impostos/SeloEstimativa';
import { useResumoFiscal, type ResumoFiscal } from '@/features/impostos/useResumoFiscal';
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import { formatarDataBR } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { valorDoParametro, type PerfilFiscal } from '@/shared/lib/fiscal';

const LINK = 'inline-flex min-h-11 items-center font-medium text-green-700 underline-offset-4 hover:underline dark:text-green-400 sm:min-h-0';

const linkDeImpostos = (texto: string) => <p className="text-sm"><Link to="/impostos" className={LINK}>{texto}</Link></p>;

/** MEI e Simples: "DAS de <mês> ~R$ X vence dd/mm" e, no MEI, o uso do teto. */
function DasETeto({ resumo, perfil }: { resumo: ResumoFiscal; perfil: PerfilFiscal }) {
  const { parametros, proximoDas, teto } = resumo;
  const guia = proximaGuia({ ...resumo, perfil });
  const mei = perfil.regime === 'mei';
  // Sem o parâmetro da competência o valor some; sem receita no mês (Simples) ele só não existe ainda.
  const semParametro = !!guia && !valorDoParametro(parametros, mei ? 'das_mei' : 'simples_anexos', guia.competencia);
  const semValor = !!guia && proximoDas?.valor === null;
  const simples = semValor && !mei ? detalheDoSimples({ ...resumo, perfil }, guia.competencia) : null;
  const acimaDoLimite = !!simples && !simples.aliquota;
  // Sem valor, o que sobra de fiscal é o vencimento, que vem do calendário.
  const calendario = semValor ? valorDoParametro(parametros, 'calendario_fiscal', resumo.hoje) : null;
  const das = guia && proximoDas
    ? `DAS de ${nomeDoMes(guia.competencia, false)} ${proximoDas.valor === null ? '(valor —)' : `~${formatarBRL(proximoDas.valor)}`} vence ${formatarDataBR(proximoDas.vencimento).slice(0, 5)}`
    : null;

  return (
    <>
      <p className="text-sm font-medium">
        {das}
        {das && mei && teto && ' · '}
        {mei && teto && `Teto do MEI ${formatarPercentual(teto.percentual)}`}
      </p>
      {(!das || semParametro || (mei && !teto)) && <p className="text-sm font-medium">{PARAMETRO_INDISPONIVEL}</p>}
      {acimaDoLimite && (
        <p className="text-sm font-medium text-red-600 dark:text-red-400">Receita acima do limite do Simples Nacional.</p>
      )}
      {mei && !perfil.atividade_mei && (
        <p className="text-sm text-muted-foreground">Informe a atividade no perfil fiscal para estimar o valor do DAS-MEI.</p>
      )}
      {proximoDas?.usado && <SeloEstimativa usado={proximoDas.usado} />}
      {calendario && <SeloEstimativa usado={calendario.usado} />}
      {acimaDoLimite && <SeloEstimativa usado={simples.usado} />}
      {teto && <SeloEstimativa usado={teto.usado} />}
      {linkDeImpostos('Ver impostos')}
    </>
  );
}

function conteudo(resumo: ResumoFiscal): ReactNode {
  const { perfil, carregando, erro, perfilIndisponivel, tentarNovamente } = resumo;
  if (carregando) {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando os impostos...</span>
        <Skeleton className="h-16 rounded-lg" />
      </div>
    );
  }
  if (erro) {
    return (
      <div className="space-y-3" role="alert">
        <p className="text-sm text-muted-foreground">Não foi possível carregar os impostos.</p>
        <Button variant="outline" className="h-11 sm:h-9" onClick={tentarNovamente}>Tentar novamente</Button>
      </div>
    );
  }
  if (perfilIndisponivel) {
    return <p className="text-sm text-muted-foreground">O perfil fiscal ainda não está disponível. Tente novamente mais tarde.</p>;
  }
  if (!perfil) {
    return (
      <>
        <p className="text-sm">Informe o regime da empresa para ver DAS e teto.</p>
        {linkDeImpostos('Informar perfil fiscal')}
      </>
    );
  }
  if (perfil.regime === 'presumido' || perfil.regime === 'real') {
    return (
      <>
        <p className="text-sm">
          No Lucro {perfil.regime === 'presumido' ? 'Presumido' : 'Real'} não há DAS. Veja o que muda com a reforma tributária.
        </p>
        {linkDeImpostos('Abrir o simulador da reforma')}
      </>
    );
  }
  return <DasETeto resumo={resumo} perfil={perfil} />;
}

export function BlocoImpostos() {
  const resumo = useResumoFiscal();
  return (
    <Card>
      <CardHeader className="pb-3">
        <h2 className="font-display text-lg font-semibold leading-none tracking-tight">Impostos</h2>
      </CardHeader>
      <CardContent className="space-y-3">{conteudo(resumo)}</CardContent>
    </Card>
  );
}
