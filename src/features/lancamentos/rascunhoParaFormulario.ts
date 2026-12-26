// Converte o rascunho da IA nos valores iniciais do LancamentoForm. Nada é salvo até o usuário confirmar.
import type { NovoLancamento } from '@/features/financeiro/modelo';
import type { RascunhoLancamento } from '@/shared/lib/rascunho';

export type InicialDoFormulario = Partial<NovoLancamento> & { id?: number };

export function rascunhoParaFormulario(r: RascunhoLancamento): InicialDoFormulario {
  const inicial: InicialDoFormulario = {
    tipo: r.tipo,
    descricao: r.descricao,
    data: r.data,
    status: r.status,
  };
  if (r.valor !== null) inicial.valor = r.valor;
  if (r.categoria) inicial.categoria = r.categoria;
  if (r.contaId) inicial.contaId = r.contaId;
  if (r.contraparte) inicial.contraparte = r.contraparte;
  if (r.parcelas) inicial.parcelas = r.parcelas;
  return inicial;
}

/** Quando a IA falha: formulário vazio com o texto digitado na descrição. */
export function inicialDeFallback(texto: string): InicialDoFormulario {
  const descricao = texto.trim().slice(0, 120);
  return descricao ? { descricao } : {};
}
