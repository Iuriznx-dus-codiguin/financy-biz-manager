// Retirada do sócio: validação do formulário e argumentos da RPC registrar_retirada. Funções puras (retirada.test.ts).
import type { MembroFolha } from '@/features/cadastros/modelo';
import { ehDataISO, hojeISO } from '@/shared/lib/datas';
import { interpretarValor } from '@/shared/lib/dinheiro';
import type { RpcsNovas } from '@/shared/lib/rpcNovas';

export interface FormRetirada {
  tipo: 'pro_labore' | 'distribuicao_lucros';
  valor: string;
  data: string;
  contaEmpresaId: string | null;
  /** Nulo = não lançar no pessoal. */
  perfilPessoalId: string | null;
  socio: string;
}

export function validarRetirada(f: FormRetirada, hoje = hojeISO()): Partial<Record<'valor' | 'data', string>> {
  const erros: Partial<Record<'valor' | 'data', string>> = {};
  const valor = interpretarValor(f.valor);
  if (valor === null || valor <= 0) erros.valor = 'Informe um valor maior que zero, como 1.500,00.';
  if (!ehDataISO(f.data)) erros.data = 'Informe a data da retirada.';
  else if (f.data > hoje) erros.data = 'A data da retirada não pode ser depois de hoje.';
  return erros;
}

/** A Folha já gera a conta do pró-labore: registrar a retirada também contaria a despesa duas vezes. */
export function proLaboreJaNaFolha(
  tipo: FormRetirada['tipo'], membros: Pick<MembroFolha, 'tipo' | 'ativo'>[] | undefined,
): boolean {
  return tipo === 'pro_labore' && !!membros?.some((m) => m.ativo && m.tipo === 'pro_labore');
}

/** Só com o formulário já validado. A conta pessoal não é escolhida na tela: o banco usa a principal. */
export function argsDaRetirada(f: FormRetirada, empresaId: string): RpcsNovas['registrar_retirada']['args'] {
  return {
    p_empresa_id: empresaId,
    p_tipo: f.tipo,
    p_valor: interpretarValor(f.valor) as number,
    p_data: f.data,
    p_perfil_pessoal_id: f.perfilPessoalId,
    p_socio: f.socio.trim() || null,
    p_conta_empresa_id: f.contaEmpresaId,
    p_conta_pessoal_id: null,
  };
}
