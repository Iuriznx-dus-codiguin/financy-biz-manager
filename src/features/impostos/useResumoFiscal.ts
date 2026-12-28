// Perfil fiscal, parâmetros e os três números que resumem a situação da empresa (teto do MEI, próximo DAS e
// Fator R). Usa o mesmo cache de lançamentos de Início e Contas.
import { useMemo } from 'react';
import { useCategoriasPersonalizadas, type CategoriaPersonalizada } from '@/features/categorias/useCategoriasPersonalizadas';
import { paraLancamentoDre } from '@/features/financeiro/modelo';
import { useResumoFinanceiro } from '@/features/financeiro/useResumoFinanceiro';
import { inicioDoMes } from '@/shared/lib/datas';
import type { LancamentoDre } from '@/shared/lib/dre';
import {
  faturamentoBrutoNoAno, fatorR, situacaoTetoMei, tetoMeiDoAno, valorDoParametro,
  type FaixaTetoMei, type ParametroFiscal, type ParametroUsado, type PerfilFiscal, type ResultadoFatorR,
} from '@/shared/lib/fiscal';
import { ferramentasDoRegime, proximoDas, type ContextoFiscal } from './apresentacao';
import { useParametrosFiscais } from './useParametrosFiscais';
import { usePerfilFiscal } from './usePerfilFiscal';

export interface ResumoFiscal {
  perfil: PerfilFiscal | null;
  parametros: ParametroFiscal[];
  /** A descrição vai junto: é por ela que o calendário sabe o que já foi lançado. */
  lancamentos: (LancamentoDre & { descricao: string })[];
  personalizadas: CategoriaPersonalizada[];
  hoje: string;
  carregando: boolean;
  erro: Error | null;
  tentarNovamente: () => void;
  /** A tabela do perfil fiscal ainda não existe no banco (migração não aplicada). */
  perfilIndisponivel: boolean;
  /** Só MEI. */
  teto: {
    faturamento: number; limite: number; percentual: number; faixa: FaixaTetoMei; tolerancia: number;
    usado: ParametroUsado;
  } | null;
  /** MEI e Simples. */
  proximoDas: { descricao: string; vencimento: string; valor: number | null; usado: ParametroUsado | null } | null;
  /** Só Simples nos Anexos III ou V. */
  fatorR: (ResultadoFatorR & { usado: ParametroUsado }) | null;
}

function calcular({ perfil, parametros, lancamentos, personalizadas, hoje }: ContextoFiscal) {
  const contexto = { perfil, parametros, lancamentos, personalizadas, hoje };
  let teto: ResumoFiscal['teto'] = null;
  const parametroDoTeto = perfil.regime === 'mei' ? valorDoParametro(parametros, 'mei_teto', hoje) : null;
  if (parametroDoTeto) {
    const ano = Number(hoje.slice(0, 4));
    const faturamento = faturamentoBrutoNoAno(lancamentos, ano, personalizadas);
    const limite = tetoMeiDoAno(parametroDoTeto.valor, ano, perfil.inicio_atividade);
    teto = {
      faturamento, limite, usado: parametroDoTeto.usado, tolerancia: parametroDoTeto.valor.tolerancia,
      ...situacaoTetoMei(faturamento, limite, parametroDoTeto.valor.tolerancia),
    };
  }
  const parametroDoFator = ferramentasDoRegime(perfil).includes('fator_r')
    ? valorDoParametro(parametros, 'fator_r', hoje)
    : null;
  return {
    teto,
    proximoDas: proximoDas(contexto),
    fatorR: parametroDoFator
      ? { ...fatorR(lancamentos, inicioDoMes(hoje), parametroDoFator.valor.meta, personalizadas), usado: parametroDoFator.usado }
      : null,
  };
}

/** `ativo` falso (perfil pessoal) não lê perfil fiscal, parâmetros nem categorias. */
export function useResumoFiscal(ativo = true): ResumoFiscal {
  const perfilQ = usePerfilFiscal(ativo);
  const parametrosQ = useParametrosFiscais(ativo);
  const resumo = useResumoFinanceiro();
  const categorias = useCategoriasPersonalizadas(ativo);
  const perfil = perfilQ.data ?? null;
  const parametros = useMemo(() => parametrosQ.data ?? [], [parametrosQ.data]);
  const lancamentos = useMemo(
    () => resumo.lancamentos.map((l) => ({ ...paraLancamentoDre(l), descricao: l.descricao })),
    [resumo.lancamentos],
  );
  const { hoje } = resumo;
  const personalizadas = categorias.categorias;
  const numeros = useMemo(
    () => (perfil
      ? calcular({ perfil, parametros, lancamentos, personalizadas, hoje })
      : { teto: null, proximoDas: null, fatorR: null }),
    [perfil, parametros, lancamentos, personalizadas, hoje],
  );

  return {
    perfil,
    parametros,
    lancamentos,
    personalizadas,
    hoje,
    carregando: perfilQ.isLoading || parametrosQ.isLoading || resumo.carregando || categorias.loading,
    erro: perfilQ.error ?? parametrosQ.error ?? resumo.erro ?? categorias.erro,
    tentarNovamente: () => {
      void perfilQ.refetch();
      void parametrosQ.refetch();
      resumo.tentarNovamente();
      void categorias.refetch();
    },
    perfilIndisponivel: perfilQ.indisponivel,
    ...numeros,
  };
}
