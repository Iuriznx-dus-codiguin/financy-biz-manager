// Textos do orçamento e do mês, usados pela tela Orçamento e pelos Relatórios.
import { dataLocal } from '@/shared/lib/datas';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { ehTabelaAusente } from '@/shared/lib/erros';

export const nomeDoMes = (mes: string, comAno = true) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', ...(comAno && { year: 'numeric' }) }).format(dataLocal(mes));

export const textoDoSaldo = (percentual: number, restante: number) => {
  if (restante === 0) return `${percentual}% · atingiu o limite`;
  return `${percentual}% · ${restante < 0 ? `passou ${formatarBRL(-restante)}` : `faltam ${formatarBRL(restante)}`}`;
};

/**
 * Mensagem quando a leitura dos orçamentos falhou; null sem erro ou com a tabela ainda ausente (migração não
 * aplicada: vale como "sem orçamento"). `erro.message` já vem de mensagemDeErro (paraErro).
 */
export const falhaDoOrcamento = (erro: (Error & { causa?: unknown }) | null) =>
  erro && !ehTabelaAusente(erro.causa) ? erro.message : null;
