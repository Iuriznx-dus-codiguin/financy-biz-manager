// Pacote do contador: a planilha do mês (lançamentos, DRE, fluxo de caixa, pendências e contatos) e o PDF da DRE.
import type { Contato } from '@/features/cadastros/modelo';
import { paraLancamentoDre, paraRegra, type Lancamento } from '@/features/financeiro/modelo';
import { linhasComMovimento, montarAbasFluxo } from '@/features/fluxo/apresentacao';
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import { nomeDaCategoria, ROTULO_GRUPO_DRE, type CategoriaPersonalizada } from '@/shared/lib/categorias';
import { fimDoMes, formatarDataBR } from '@/shared/lib/datas';
import { competenciaDe, dreDosMeses, grupoDoLancamento } from '@/shared/lib/dre';
import { fluxoRealizado } from '@/shared/lib/fluxoCaixa';
import { downloadXlsx, type SheetSpec } from '@/shared/lib/spreadsheetIO';
import type { ContaFinanceira, Transferencia } from '@/shared/lib/tabelasNovas';
import { exportarDrePdf, montarAbasDre, situacaoDoLancamento, type Regime } from './apresentacao';

export interface DadosPacote {
  perfil: string;
  /** AAAA-MM-01. */
  competencia: string;
  lancamentos: Lancamento[];
  contas: ContaFinanceira[];
  transferencias: Transferencia[];
  contatos: Contato[];
  personalizadas: CategoriaPersonalizada[];
  regime: Regime | null;
  hoje: string;
}

const TIPO = { receita: 'Receita', despesa: 'Despesa' } as const;
const TIPO_DE_CONTATO = { cliente: 'Cliente', fornecedor: 'Fornecedor', ambos: 'Cliente e fornecedor' } as const;

const porData = (a: Lancamento, b: Lancamento) => a.data.localeCompare(b.data) || a.id - b.id;

/** A DRE do mês precisa do anterior, para a variação. */
const mesesDaDre = (d: DadosPacote) =>
  dreDosMeses(d.lancamentos.map(paraLancamentoDre), d.competencia, 2, d.personalizadas);

function abaDeLancamentos(d: DadosPacote): SheetSpec {
  const nomes = new Map(d.contas.map((c) => [c.id, c.nome]));
  const principal = d.contas.find((c) => c.principal)?.nome ?? '';
  const doMes = d.lancamentos.filter((l) => competenciaDe(l) === d.competencia).sort(porData);
  return {
    name: 'Lançamentos',
    aoa: [
      ['Data', 'Competência', 'Tipo', 'Descrição', 'Categoria', 'Grupo DRE', 'Cliente/Fornecedor', 'Conta',
        'Situação', 'Data de pagamento', 'Valor'],
      ...doMes.map((l) => {
        const competencia = competenciaDe(l);
        return [
          formatarDataBR(l.data),
          `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}`,
          TIPO[l.tipo],
          l.descricao,
          nomeDaCategoria('business', l.tipo, l.categoria, l.categoriaPersonalizada),
          ROTULO_GRUPO_DRE[grupoDoLancamento(paraLancamentoDre(l), d.personalizadas)],
          l.contraparte ?? '',
          // Sem conta é da principal.
          l.contaId ? nomes.get(l.contaId) ?? '' : principal,
          situacaoDoLancamento(l),
          l.status === 'paga' ? formatarDataBR(l.dataPagamento ?? l.data) : '',
          l.valor,
        ];
      }),
    ],
  };
}

function abaDoFluxo(d: DadosPacote): SheetSpec {
  const dias = fluxoRealizado(
    d.contas, d.lancamentos.map(paraRegra), d.transferencias,
    { inicio: d.competencia, fim: fimDoMes(d.competencia) }, 'dia',
  );
  return montarAbasFluxo(`Todas as contas · ${nomeDoMes(d.competencia)}`, linhasComMovimento(dias), 'dia')[0];
}

/** Todos os pendentes, de qualquer data: o vencimento é a data do lançamento. */
function abaDePendentes(d: DadosPacote): SheetSpec {
  const pendentes = d.lancamentos.filter((l) => l.status === 'pendente').sort(porData);
  return {
    name: 'A pagar e a receber',
    aoa: [
      ['Vencimento', 'Tipo', 'Descrição', 'Cliente/Fornecedor', 'Valor', 'Situação'],
      ...pendentes.map((l) => [
        formatarDataBR(l.data), TIPO[l.tipo], l.descricao, l.contraparte ?? '', l.valor,
        l.data < d.hoje ? 'Vencido' : 'A vencer',
      ]),
    ],
  };
}

function abaDeContatos(contatos: Contato[]): SheetSpec {
  return {
    name: 'Contatos',
    aoa: [
      ['Nome', 'Tipo', 'Documento', 'E-mail', 'Telefone'],
      ...contatos.map((c) => [c.nome, TIPO_DE_CONTATO[c.tipo], c.documento ?? '', c.email ?? '', c.telefone ?? '']),
    ],
  };
}

export function montarPacoteContador(d: DadosPacote): SheetSpec[] {
  return [
    abaDeLancamentos(d),
    ...montarAbasDre(d.perfil, mesesDaDre(d), d.regime, 1),
    abaDoFluxo(d),
    abaDePendentes(d),
    abaDeContatos(d.contatos),
  ];
}

/** São 2 arquivos: juntar num só exigiria dependência nova para compactar. */
export async function exportarPacoteContador(d: DadosPacote): Promise<void> {
  await downloadXlsx(`contador-${d.competencia.slice(0, 7)}.xlsx`, montarPacoteContador(d));
  await exportarDrePdf(d.perfil, mesesDaDre(d), d.regime, 1);
}
