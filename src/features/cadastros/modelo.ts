// Clientes e fornecedores e membros da folha, e os mapeadores das linhas do banco.
export interface Contato {
  id: string;
  nome: string;
  tipo: 'cliente' | 'fornecedor' | 'ambos';
  documento: string | null;
  email: string | null;
  telefone: string | null;
}

export interface MembroFolha {
  id: string;
  nome: string;
  tipo: 'funcionario' | 'pro_labore';
  valor: number;
  periodicidade: 'mensal' | 'quinzenal' | 'semanal';
  diaPagamento: number;
  ativo: boolean;
}

export const ROTULOS_TIPO_CONTATO: Record<Contato['tipo'], string> = {
  cliente: 'Cliente', fornecedor: 'Fornecedor', ambos: 'Cliente e fornecedor',
};

export const ROTULOS_TIPO_MEMBRO: Record<MembroFolha['tipo'], string> = {
  funcionario: 'Funcionário', pro_labore: 'Pró-labore',
};

export const AVISO_DA_CONTA_A_PAGAR = 'Salvar cria a conta a pagar recorrente na categoria Salários (ou Pró-labore).';

type Linha = Record<string, unknown>;

const texto = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));

export function deLinhaContato(linha: Linha): Contato {
  return {
    id: String(linha.id),
    nome: String(linha.nome),
    tipo: linha.tipo as Contato['tipo'],
    documento: texto(linha.documento),
    email: texto(linha.email),
    telefone: texto(linha.telefone),
  };
}

/** `tipo` e `dia_pagamento` só existem depois da migração da folha: sem eles, funcionário no dia 5 (os padrões). */
export function deLinhaMembro(linha: Linha): MembroFolha {
  const { periodicidade } = linha;
  return {
    id: String(linha.id),
    nome: String(linha.nome),
    tipo: linha.tipo === 'pro_labore' ? 'pro_labore' : 'funcionario',
    valor: Number(linha.salario),
    // Registro antigo com outra periodicidade vale mensal, como no banco.
    periodicidade: periodicidade === 'quinzenal' || periodicidade === 'semanal' ? periodicidade : 'mensal',
    diaPagamento: Number(linha.dia_pagamento ?? 5),
    ativo: linha.status === 'ativo',
  };
}
