// Impostos do perfil empresarial: perfil fiscal e as ferramentas do regime.
import { useRef, useState } from 'react';
import { Pencil, SlidersHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsAdmin } from '@/features/admin/useIsAdmin';
import { SectionTourTrigger } from '@/features/onboarding/tour/SectionTourTrigger';
import type { PerfilFiscal } from '@/shared/lib/fiscal';
import { ferramentasDoRegime, type Ferramenta } from './apresentacao';
import { AlertaDividendos } from './ferramentas/AlertaDividendos';
import { CalendarioFiscal } from './ferramentas/CalendarioFiscal';
import { DasSimples } from './ferramentas/DasSimples';
import { FatorR } from './ferramentas/FatorR';
import { SimuladorReforma } from './ferramentas/SimuladorReforma';
import { TetoMei } from './ferramentas/TetoMei';
import { PerfilFiscalDialog } from './PerfilFiscalDialog';
import { useResumoFiscal, type ResumoFiscal } from './useResumoFiscal';

const NOMES_DOS_REGIMES: Record<PerfilFiscal['regime'], string> = {
  mei: 'MEI', simples: 'Simples Nacional', presumido: 'Lucro Presumido', real: 'Lucro Real',
};

function ferramenta(nome: Ferramenta, resumo: ResumoFiscal, perfil: PerfilFiscal) {
  switch (nome) {
    case 'teto_mei': return <TetoMei key={nome} resumo={resumo} />;
    case 'calendario': return <CalendarioFiscal key={nome} resumo={resumo} perfil={perfil} />;
    case 'das_simples': return <DasSimples key={nome} resumo={resumo} perfil={perfil} />;
    case 'fator_r': return <FatorR key={nome} resumo={resumo} />;
    case 'reforma': return <SimuladorReforma key={nome} resumo={resumo} perfil={perfil} />;
    case 'dividendos': return <AlertaDividendos key={nome} resumo={resumo} />;
  }
}

export default function ImpostosEmpresariais() {
  const resumo = useResumoFiscal();
  const { isAdmin } = useIsAdmin();
  const [editando, setEditando] = useState(false);
  // O diálogo não tem gatilho do Radix: o foco volta à mão para quem abriu.
  const quemAbriu = useRef<HTMLButtonElement | null>(null);
  const { perfil, carregando, erro, tentarNovamente, perfilIndisponivel } = resumo;

  const titulo = (
    <div className="flex items-center gap-1">
      <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Impostos</h1>
      <SectionTourTrigger tourId="impostos" />
    </div>
  );

  if (carregando) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <span className="sr-only">Carregando os impostos...</span>
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (erro) {
    return (
      <div className="space-y-4">
        {titulo}
        <Card>
          <CardContent className="space-y-3 p-6" role="alert">
            <p className="font-medium text-red-600 dark:text-red-400">Não foi possível carregar os impostos.</p>
            <p className="text-sm text-muted-foreground">{erro.message}</p>
            <Button className="h-11 sm:h-10" onClick={tentarNovamente}>Tentar novamente</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const abrir = (botao: HTMLButtonElement) => { quemAbriu.current = botao; setEditando(true); };
  const fechar = () => {
    setEditando(false);
    setTimeout(() => { if (quemAbriu.current?.isConnected) quemAbriu.current.focus(); }, 50);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0" data-tutorial="impostos-perfil">
          {titulo}
          <p className="mt-1 text-sm text-muted-foreground">
            {perfil
              ? `Regime: ${NOMES_DOS_REGIMES[perfil.regime]}${perfil.anexo_simples ? `, Anexo ${perfil.anexo_simples}` : ''}. Os valores são estimativas.`
              : 'Ferramentas fiscais de acordo com o regime da empresa.'}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row">
          {isAdmin && (
            <Button asChild variant="ghost" className="h-11 sm:h-10">
              <Link to="/admin/parametros-fiscais">
                <SlidersHorizontal aria-hidden="true" className="mr-2 h-4 w-4" />Editar parâmetros fiscais
              </Link>
            </Button>
          )}
          {perfil && (
            <Button variant="outline" className="h-11 sm:h-10" onClick={(e) => abrir(e.currentTarget)}>
              <Pencil aria-hidden="true" className="mr-2 h-4 w-4" />Editar perfil fiscal
            </Button>
          )}
        </div>
      </div>

      <div data-tutorial="impostos-ferramentas">
        {perfil ? (
          <div className="space-y-4">{ferramentasDoRegime(perfil).map((f) => ferramenta(f, resumo, perfil))}</div>
        ) : (
          <Card>
            <CardContent className="space-y-3 p-6">
              {perfilIndisponivel ? (
                <p className="font-medium">O perfil fiscal ainda não está disponível. Tente novamente mais tarde.</p>
              ) : (
                <>
                  <h2 className="font-medium">Informe o regime da empresa para ver as ferramentas</h2>
                  <Button className="h-11 sm:h-10" onClick={(e) => abrir(e.currentTarget)}>Informar perfil fiscal</Button>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <PerfilFiscalDialog aberto={editando} aoFechar={fechar} atual={perfil} />
    </div>
  );
}
