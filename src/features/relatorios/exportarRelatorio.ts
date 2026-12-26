// Exportação dos relatórios pessoais em planilha e PDF. jsPDF e exceljs só são baixados no clique.
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import { nomeDaCategoria } from '@/shared/lib/categorias';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { exportarTabelasPdf, type SecaoPdf } from '@/shared/lib/exportarPdf';
import type { ResumoOrcamento } from '@/shared/lib/orcamento';
import type { GastoCategoria, MesEvolucao } from '@/shared/lib/relatorios';
import { downloadXlsx, type SheetSpec, type ValorCelula } from '@/shared/lib/spreadsheetIO';

export interface DadosRelatorio {
  /** Nome do perfil. */
  perfil: string;
  /** Dia 1 do mês escolhido (AAAA-MM-01). */
  mes: string;
  gastos: GastoCategoria[];
  evolucao: MesEvolucao[];
  orcado: ResumoOrcamento;
}

const nomeDoGasto = (g: { categoria: string; categoria_personalizada: string | null }) =>
  nomeDaCategoria('personal', 'despesa', g.categoria, g.categoria_personalizada);

const nomeDoArquivo = (dados: DadosRelatorio, extensao: 'pdf' | 'xlsx') => `relatorio-${dados.mes.slice(0, 7)}.${extensao}`;

export function montarAbas({ gastos, evolucao, orcado }: DadosRelatorio): SheetSpec[] {
  const aba = (name: string, cabecalho: string[], linhas: ValorCelula[][]): SheetSpec => ({ name, aoa: [cabecalho, ...linhas] });
  const abas = [
    aba('Gastos por categoria', ['Categoria', 'Valor', 'Percentual (%)'],
      gastos.map((g) => [nomeDoGasto(g), g.valor, g.percentual])),
    aba('Entradas x gastos', ['Mês', 'Entradas', 'Gastos', 'Sobrou'],
      evolucao.map((m) => [nomeDoMes(m.mes), m.receitas, m.despesas, m.resultado])),
  ];
  // Sem limite definido (ou sem conseguir lê-los), o arquivo não leva o orçado.
  if (orcado.itens.length) {
    abas.push(aba('Orçado x realizado', ['Categoria', 'Orçado', 'Realizado', 'Percentual (%)'],
      orcado.itens.map((i) => [nomeDoGasto(i), i.orcado, i.gasto, i.percentual])));
  }
  return abas;
}

export async function exportarRelatorioPlanilha(dados: DadosRelatorio): Promise<void> {
  await downloadXlsx(nomeDoArquivo(dados, 'xlsx'), montarAbas(dados));
}

export async function exportarRelatorioPdf(dados: DadosRelatorio): Promise<void> {
  const porcento = (p: number) => `${p.toLocaleString('pt-BR')}%`;
  const mes = nomeDoMes(dados.mes);
  const secoes: SecaoPdf[] = [
    {
      titulo: 'Gastos por categoria', nota: 'Somente despesas pagas.', vazio: `Sem gastos pagos em ${mes}.`,
      cabecalho: ['Categoria', 'Valor', 'Percentual'],
      linhas: dados.gastos.map((g) => [nomeDoGasto(g), formatarBRL(g.valor), porcento(g.percentual)]),
    },
    {
      titulo: 'Entradas x gastos', nota: 'Somente lançamentos pagos.', vazio: 'Sem meses para mostrar.',
      cabecalho: ['Mês', 'Entradas', 'Gastos', 'Sobrou'],
      linhas: dados.evolucao.map((m) => [nomeDoMes(m.mes), formatarBRL(m.receitas), formatarBRL(m.despesas), formatarBRL(m.resultado)]),
    },
  ];
  if (dados.orcado.itens.length) {
    secoes.push({
      titulo: 'Orçado x realizado', nota: 'Realizado inclui despesas pagas e pendentes do mês.',
      cabecalho: ['Categoria', 'Orçado', 'Realizado', 'Percentual'],
      linhas: dados.orcado.itens.map((i) => [nomeDoGasto(i), formatarBRL(i.orcado), formatarBRL(i.gasto), porcento(i.percentual)]),
    });
  }

  await exportarTabelasPdf(nomeDoArquivo(dados, 'pdf'), 'Relatório - Financy', `Perfil: ${dados.perfil}\nMês: ${mes}`, secoes);
}
