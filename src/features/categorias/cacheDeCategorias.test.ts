import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { alterarListaNoCache } from './cacheDeCategorias';

const CHAVE = ['categorias-personalizadas', 'usuario', 'perfil'];
const acrescentar = (nome: string) => (lista: string[]) => [...lista, nome];

/** Consulta com um observador, como a de uma tela aberta. `ler` é o "banco". */
async function observar(ler: () => Promise<string[]>) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 300_000 } } });
  const observador = new QueryObserver<string[]>(cliente, { queryKey: CHAVE, queryFn: ler });
  const desligar = observador.subscribe(() => {});
  await cliente.refetchQueries({ queryKey: CHAVE }, { cancelRefetch: false }).catch(() => {});
  return { cliente, desligar };
}

describe('alterarListaNoCache', () => {
  it('depois de uma leitura que falhou, não grava uma lista parcial: relê a lista inteira', async () => {
    const banco = ['Aluguel', 'Pets'];
    let falhar = true;
    const { cliente, desligar } = await observar(async () => {
      if (falhar) throw new Error('500');
      return [...banco];
    });
    banco.push('Nova');
    falhar = false;
    await alterarListaNoCache(cliente, CHAVE, acrescentar('Nova'));
    expect(cliente.getQueryData(CHAVE)).toEqual(['Aluguel', 'Pets', 'Nova']);
    desligar();
  });

  it('se a releitura também falha, a consulta continua sem dados e com erro', async () => {
    const { cliente, desligar } = await observar(async () => { throw new Error('500'); });
    await alterarListaNoCache(cliente, CHAVE, acrescentar('Nova'));
    expect(cliente.getQueryData(CHAVE)).toBeUndefined();
    expect(cliente.getQueryState(CHAVE)?.status).toBe('error');
    desligar();
  });

  it('com a lista lida, altera na hora e relê (a ordem por nome vem do banco)', async () => {
    const banco = ['Aluguel', 'Pets'];
    const { cliente, desligar } = await observar(async () => [...banco].sort());
    banco.push('Mercado');
    const gravacao = alterarListaNoCache(cliente, CHAVE, acrescentar('Mercado'));
    await gravacao;
    expect(cliente.getQueryData(CHAVE)).toEqual(['Aluguel', 'Mercado', 'Pets']);
    desligar();
  });

  it('uma primeira leitura em andamento, iniciada antes da gravação, não vale', async () => {
    const banco = ['Aluguel'];
    let liberar = () => {};
    let leituras = 0;
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const observador = new QueryObserver<string[]>(cliente, {
      queryKey: CHAVE,
      queryFn: async () => {
        const foto = [...banco];
        if (++leituras === 1) await new Promise<void>((ok) => { liberar = ok; });
        return foto;
      },
    });
    const desligar = observador.subscribe(() => {});
    banco.push('Nova');
    const gravacao = alterarListaNoCache(cliente, CHAVE, acrescentar('Nova'));
    setTimeout(() => liberar(), 10);
    await gravacao;
    expect(cliente.getQueryData(CHAVE)).toEqual(['Aluguel', 'Nova']);
    desligar();
  });
});
