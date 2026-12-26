// PDF de tabelas (A4 em retrato), usado pelos relatórios e pelo fluxo de caixa. O jsPDF só é baixado no clique.

export interface SecaoPdf {
  titulo?: string;
  cabecalho: string[];
  linhas: string[][];
  /** Índices das linhas que saem em negrito. */
  destaque?: number[];
  /** Observação abaixo do título. */
  nota?: string;
  /** Texto no lugar da tabela quando não há linhas. */
  vazio?: string;
}

/**
 * Título, subtítulo (uma linha por `\n`) e uma tabela por seção: primeira coluna à esquerda, as demais (números)
 * à direita, com quebra de página. Acima de 4 colunas a tabela fica mais compacta.
 */
export async function exportarTabelasPdf(arquivo: string, titulo: string, subtitulo: string, secoes: SecaoPdf[]): Promise<void> {
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF();
  const margem = 14;
  const direita = doc.internal.pageSize.getWidth() - margem;
  const fundo = doc.internal.pageSize.getHeight() - margem;
  let y = 20;

  const escrever = (texto: string, tamanho: number, negrito = false) => {
    doc.setFont('helvetica', negrito ? 'bold' : 'normal');
    doc.setFontSize(tamanho);
    doc.text(texto, margem, y);
  };

  // A primeira coluna fica à esquerda; as de números, alinhadas à direita em partes iguais do espaço restante.
  const linha = (celulas: string[], negrito = false) => {
    const larga = celulas.length > 4;
    const larguraDoNome = larga ? 26 : 70;
    const passo = (direita - margem - larguraDoNome) / (celulas.length - 1);
    doc.setFont('helvetica', negrito ? 'bold' : 'normal');
    doc.setFontSize(larga ? 8 : 10);
    const nome = doc.splitTextToSize(celulas[0], larguraDoNome) as string[];
    // Com muitas colunas, o texto que não cabe (um cabeçalho comprido) quebra dentro da própria coluna.
    const numeros = celulas.slice(1).map((c) => (larga ? (doc.splitTextToSize(c, passo - 2) as string[]) : [c]));
    const altura = Math.max(nome.length, ...numeros.map((n) => n.length)) * (larga ? 4 : 5);
    if (y + altura > fundo) { doc.addPage(); y = 20; }
    doc.text(nome, margem, y);
    numeros.forEach((n, i) => doc.text(n.length > 1 ? n : n[0], margem + larguraDoNome + passo * (i + 1), y, { align: 'right' }));
    y += altura + 1.5;
  };

  const tabela = ({ titulo: nomeDaSecao, cabecalho, linhas, destaque, nota, vazio }: SecaoPdf) => {
    // Título, cabeçalho e a primeira linha ficam juntos na mesma página.
    if (y + 30 > fundo) { doc.addPage(); y = 20; } else y += 6;
    if (nomeDaSecao) {
      escrever(nomeDaSecao, 13, true);
      y += 7;
    }
    if (nota) {
      escrever(nota, 9);
      y += 6;
    }
    if (!linhas.length) {
      escrever(vazio ?? '', 10);
      y += 7;
      return;
    }
    linha(cabecalho, true);
    linhas.forEach((l, i) => linha(l, destaque?.includes(i)));
  };

  escrever(titulo, 18, true);
  y += 8;
  subtitulo.split('\n').forEach((texto, i) => {
    if (i > 0) y += 6;
    escrever(texto, 11);
  });
  y += 4;
  secoes.forEach(tabela);

  doc.save(arquivo);
}
