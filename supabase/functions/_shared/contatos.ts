// Comparação de nomes de clientes e fornecedores (texto livre, inclusive vindo do WhatsApp).
// O banco repete a mesma regra em public.normalizar_nome; a paridade é testada com os exemplos de contatos.test.ts.

/** Sem acento, em minúsculas, com espaços únicos e sem espaço nas pontas. */
export function normalizarNome(nome: string): string {
  return nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
