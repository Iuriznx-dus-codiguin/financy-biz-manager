// Exportação dos relatórios pessoais em planilha e PDF. jsPDF e exceljs só são baixados no clique.
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import { nomeDaCategoria } from '@/shared/lib/categorias';
import { formatarBRL } from '@/shared/lib/dinheiro';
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
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF();
  const margem = 14;
  const direita = doc.internal.pageSize.getWidth() - margem;
  const fundo = doc.internal.pageSize.getHeight() - margem;
  const larguraDoNome = 70;
  let y = 20;

  const escrever = (texto: string, tamanho: number, negrito = false) => {
    doc.setFont('helvetica', negrito ? 'bold' : 'normal');
    doc.setFontSize(tamanho);
    doc.text(texto, margem, y);
  };

  // A primeira coluna fica à esquerda; as de números, alinhadas à direita em partes iguais do espaço restante.
  const linha = (celulas: string[], negrito = false) => {
    const passo = (direita - margem - larguraDoNome) / (celulas.length - 1);
    doc.setFont('helvetica', negrito ? 'bold' : 'normal');
    doc.setFontSize(10);
    const nome = doc.splitTextToSize(celulas[0], larguraDoNome) as string[];
    if (y + nome.length * 5 > fundo) { doc.addPage(); y = 20; }
    doc.text(nome, margem, y);
    celulas.slice(1).forEach((c, i) => doc.text(c, margem + larguraDoNome + passo * (i + 1), y, { align: 'right' }));
    y += nome.length * 5 + 1.5;
  };

  const tabela = (titulo: string, cabecalho: string[], linhas: string[][], vazio: string, nota?: string) => {
    // Título, cabeçalho e a primeira linha ficam juntos na mesma página.
    if (y + 30 > fundo) { doc.addPage(); y = 20; } else y += 6;
    escrever(titulo, 13, true);
    y += 7;
    if (nota) {
      escrever(nota, 9);
      y += 6;
    }
    if (!linhas.length) {
      escrever(vazio, 10);
      y += 7;
      return;
    }
    linha(cabecalho, true);
    linhas.forEach((l) => linha(l));
  };

  const porcento = (p: number) => `${p.toLocaleString('pt-BR')}%`;
  const mes = nomeDoMes(dados.mes);

  escrever('Relatório - Financy', 18, true);
  y += 8;
  escrever(`Perfil: ${dados.perfil}`, 11);
  y += 6;
  escrever(`Mês: ${mes}`, 11);
  y += 4;

  tabela('Gastos por categoria', ['Categoria', 'Valor', 'Percentual'],
    dados.gastos.map((g) => [nomeDoGasto(g), formatarBRL(g.valor), porcento(g.percentual)]),
    `Sem gastos pagos em ${mes}.`, 'Somente despesas pagas.');
  tabela('Entradas x gastos', ['Mês', 'Entradas', 'Gastos', 'Sobrou'],
    dados.evolucao.map((m) => [nomeDoMes(m.mes), formatarBRL(m.receitas), formatarBRL(m.despesas), formatarBRL(m.resultado)]),
    'Sem meses para mostrar.', 'Somente lançamentos pagos.');
  if (dados.orcado.itens.length) {
    tabela('Orçado x realizado', ['Categoria', 'Orçado', 'Realizado', 'Percentual'],
      dados.orcado.itens.map((i) => [nomeDoGasto(i), formatarBRL(i.orcado), formatarBRL(i.gasto), porcento(i.percentual)]),
      '', 'Realizado inclui despesas pagas e pendentes do mês.');
  }

  doc.save(nomeDoArquivo(dados, 'pdf'));
}
