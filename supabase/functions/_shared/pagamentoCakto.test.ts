import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type PortasDoPagamento, processarPagamentoAprovado } from './pagamentoCakto';

/** Dublês com memória: a reivindicação fica guardada até ser liberada, como o índice único do banco. */
function dubles(opcoes: Partial<Record<keyof PortasDoPagamento, Error>> & { jaProcessado?: Error } = {}) {
  const chamadas: string[] = [];
  const reivindicadas = new Set<string>();
  const falhas = { ...opcoes };
  const registrar = (nome: keyof PortasDoPagamento, chave?: string) => {
    chamadas.push(chave ? `${nome}:${chave}` : nome);
    const falha = falhas[nome];
    if (falha) throw falha;
  };
  const portas: PortasDoPagamento = {
    jaProcessado: async (chave) => {
      registrar('jaProcessado', chave);
      return false;
    },
    reivindicar: async (chave) => {
      registrar('reivindicar', chave);
      if (reivindicadas.has(chave)) return 'conflito';
      reivindicadas.add(chave);
      return 'ok';
    },
    atualizarAssinatura: async () => registrar('atualizarAssinatura'),
    efeitosSecundarios: async () => registrar('efeitosSecundarios'),
    liberar: async (chave) => {
      registrar('liberar', chave);
      reivindicadas.delete(chave);
    },
    avisar: async (chave) => registrar('avisar', chave),
  };
  return { portas, chamadas, falhas };
}

describe('processarPagamentoAprovado', () => {
  let erros: ReturnType<typeof vi.spyOn>;
  let avisos: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    erros = vi.spyOn(console, 'error').mockImplementation(() => {});
    avisos = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('pagamento novo atualiza a assinatura e avisa depois', async () => {
    const { portas, chamadas } = dubles();
    await expect(processarPagamentoAprovado(portas, 'tx-1')).resolves.toBe('processado');
    expect(chamadas).toEqual([
      'jaProcessado:tx-1', 'reivindicar:tx-1', 'atualizarAssinatura', 'efeitosSecundarios', 'avisar:tx-1',
    ]);
  });

  it('repetido não atualiza', async () => {
    const antigo = dubles();
    antigo.portas.jaProcessado = async () => true;
    await expect(processarPagamentoAprovado(antigo.portas, 'tx-1')).resolves.toBe('repetido');
    expect(antigo.chamadas).toEqual([]);

    const concorrente = dubles();
    concorrente.portas.reivindicar = async () => 'conflito';
    await expect(processarPagamentoAprovado(concorrente.portas, 'tx-1')).resolves.toBe('repetido');
    expect(concorrente.chamadas).toEqual(['jaProcessado:tx-1']);
  });

  it('falha ao atualizar libera e relança', async () => {
    const original = new Error('upsert falhou');
    const { portas, chamadas, falhas } = dubles({ atualizarAssinatura: original });
    await expect(processarPagamentoAprovado(portas, 'tx-1')).rejects.toBe(original);
    expect(chamadas).toEqual(['jaProcessado:tx-1', 'reivindicar:tx-1', 'atualizarAssinatura', 'liberar:tx-1']);
    expect(erros).not.toHaveBeenCalled();

    // Reenvio da Cakto: a reivindicação foi liberada, então o pagamento é processado.
    delete falhas.atualizarAssinatura;
    chamadas.length = 0;
    await expect(processarPagamentoAprovado(portas, 'tx-1')).resolves.toBe('processado');
    expect(chamadas).toContain('atualizarAssinatura');
  });

  it('falha ao liberar não esconde o erro original', async () => {
    const original = new Error('upsert falhou');
    const { portas } = dubles({ atualizarAssinatura: original, liberar: new Error('delete falhou') });
    await expect(processarPagamentoAprovado(portas, 'tx-1')).rejects.toBe(original);
    expect(erros).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(erros.mock.calls[0][0]))).toEqual({
      nivel: 'error', evento: 'cakto.reivindicacao_presa', transaction_id: 'tx-1', erro: 'delete falhou',
    });
  });

  it('aviso que falha não derruba o pagamento', async () => {
    const { portas, chamadas } = dubles({ avisar: new Error('update falhou') });
    await expect(processarPagamentoAprovado(portas, 'tx-1')).resolves.toBe('processado');
    expect(chamadas).not.toContain('liberar:tx-1');
    expect(JSON.parse(String(avisos.mock.calls[0][0]))).toMatchObject({
      nivel: 'warn', evento: 'cakto.notificacao_falhou', transaction_id: 'tx-1',
    });
  });
});
