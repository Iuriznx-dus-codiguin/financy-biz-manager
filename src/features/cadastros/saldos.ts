// Regras da tela Cadastros: quanto cada contato deve (ou tem a receber) e a validação do membro da folha.
import type { Lancamento } from '@/features/financeiro/modelo';
import { normalizarNome } from '@/shared/lib/contatos';
import { deCentavos, paraCentavos } from '@/shared/lib/dinheiro';
import type { Contato, MembroFolha } from './modelo';

export interface SaldoDoContato { aReceber: number; aReceberVencido: number; aPagar: number; aPagarVencido: number }

/** Pendentes de cada contato (chave: id). Contato sem pendência não aparece no mapa. */
export function saldosPorContato(lancamentos: Lancamento[], contatos: Contato[], hoje: string): Map<string, SaldoDoContato> {
  const porNome = new Map(contatos.map((c) => [normalizarNome(c.nome), c.id]));
  const centavos = new Map<string, SaldoDoContato>();
  for (const l of lancamentos) {
    if (l.status !== 'pendente') continue;
    // Sem vínculo gravado, o nome digitado liga ao contato.
    const id = l.contatoId ?? porNome.get(normalizarNome(l.contraparte ?? ''));
    if (!id) continue;
    const s = centavos.get(id) ?? { aReceber: 0, aReceberVencido: 0, aPagar: 0, aPagarVencido: 0 };
    const valor = paraCentavos(l.valor);
    const vencido = l.data < hoje ? valor : 0;
    if (l.tipo === 'receita') {
      s.aReceber += valor;
      s.aReceberVencido += vencido;
    } else {
      s.aPagar += valor;
      s.aPagarVencido += vencido;
    }
    centavos.set(id, s);
  }
  return new Map([...centavos].map(([id, s]) => [id, {
    aReceber: deCentavos(s.aReceber),
    aReceberVencido: deCentavos(s.aReceberVencido),
    aPagar: deCentavos(s.aPagar),
    aPagarVencido: deCentavos(s.aPagarVencido),
  }]));
}

/** Erros do formulário por campo; vazio quando dá para salvar. O banco valida de novo. */
export function validarMembro(m: Omit<MembroFolha, 'id'>): Partial<Record<'nome' | 'valor' | 'diaPagamento', string>> {
  const erros: Partial<Record<'nome' | 'valor' | 'diaPagamento', string>> = {};
  if (!m.nome.trim()) erros.nome = 'Informe o nome da pessoa.';
  if (!(Number.isFinite(m.valor) && paraCentavos(m.valor) > 0)) erros.valor = 'Informe um valor maior que zero.';
  if (!Number.isInteger(m.diaPagamento) || m.diaPagamento < 1 || m.diaPagamento > 31) {
    erros.diaPagamento = 'Informe um dia entre 1 e 31.';
  }
  return erros;
}
