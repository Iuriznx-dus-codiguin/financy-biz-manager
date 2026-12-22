// Planilha de lançamentos: colunas do modelo/exportação e leitura das linhas importadas (pura, testada em planilha.test.ts).
import type { Lancamento, NovoLancamento } from '@/features/financeiro/modelo';
import { parseDate, parseNumber, type LinhaPlanilha, type TemplateColumn } from '@/shared/lib/spreadsheetIO';

export const COLUNAS_MODELO: TemplateColumn[] = [
  { key: 'tipo', header: 'tipo', example: 'despesa' },
  { key: 'data', header: 'data', example: '2026-06-19' },
  { key: 'descricao', header: 'descricao', example: 'Aluguel da sala' },
  { key: 'categoria', header: 'categoria', example: 'aluguel' },
  { key: 'cliente_fornecedor', header: 'cliente_fornecedor', example: 'Imobiliária ABC' },
  { key: 'valor', header: 'valor', example: 1500.0 },
  { key: 'formaPagamento', header: 'formaPagamento', example: 'pix' },
  { key: 'status', header: 'status', example: 'paga' },
];

export function linhasParaExportar(ls: Lancamento[]): LinhaPlanilha[] {
  return ls.map((l) => ({
    tipo: l.tipo,
    data: l.data,
    descricao: l.descricao,
    categoria: l.categoriaPersonalizada ?? l.categoria,
    cliente_fornecedor: l.contraparte ?? '',
    valor: l.valor,
    formaPagamento: l.formaPagamento,
    status: l.status,
  }));
}

const texto = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());

function tipoDaLinha(v: unknown, padrao?: 'receita' | 'despesa'): 'receita' | 'despesa' | null {
  const t = texto(v).toLowerCase();
  if (['receita', 'entrada'].includes(t)) return 'receita';
  if (['despesa', 'gasto', 'saida', 'saída'].includes(t)) return 'despesa';
  return padrao ?? null;
}

/**
 * Converte as linhas lidas da planilha. Sem coluna `tipo` (planilhas antigas de receitas ou despesas) vale o tipo
 * padrão; linha sem descrição, sem valor positivo ou sem tipo é ignorada. Aceita as colunas antigas cliente/fornecedor.
 */
export function lancamentosDaPlanilha(
  linhas: LinhaPlanilha[], dashboardId: string, tipoPadrao?: 'receita' | 'despesa',
): { validos: NovoLancamento[]; ignoradas: number } {
  const validos: NovoLancamento[] = [];
  let ignoradas = 0;
  for (const linha of linhas) {
    const tipo = tipoDaLinha(linha.tipo, tipoPadrao);
    const descricao = texto(linha.descricao);
    const valor = parseNumber(linha.valor);
    if (!tipo || !descricao || valor <= 0) {
      ignoradas++;
      continue;
    }
    validos.push({
      tipo,
      descricao,
      valor,
      categoria: texto(linha.categoria) || 'outros',
      categoriaPersonalizada: null,
      data: parseDate(linha.data),
      competencia: null,
      status: texto(linha.status).toLowerCase() === 'pendente' ? 'pendente' : 'paga',
      contaId: null,
      contraparte: texto(linha.cliente_fornecedor ?? linha.cliente ?? linha.fornecedor) || null,
      formaPagamento: texto(linha.formaPagamento) || 'pix',
      recorrente: false,
      tipoRecorrencia: null,
      statusRecorrencia: null,
      dashboardId,
    });
  }
  return { validos, ignoradas };
}
