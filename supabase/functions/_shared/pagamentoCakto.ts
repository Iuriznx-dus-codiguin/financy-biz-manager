// Fluxo do pagamento aprovado da Cakto. A idempotência é uma reivindicação em payment_notifications
// (índice único em transaction_id); o acesso ao banco entra pelas portas, para testar com dublês.
import { log } from './logger.ts';

export interface PortasDoPagamento {
  /** payment_notifications OU receita antiga com cakto_transaction_id. */
  jaProcessado(chave: string): Promise<boolean>;
  /** Insert em payment_notifications com processed: true (o front ainda não vê). */
  reivindicar(chave: string): Promise<'ok' | 'conflito'>;
  /** Upsert em user_subscriptions; lança em erro. */
  atualizarAssinatura(): Promise<void>;
  /** subscribers e agenda do n8n; nunca lança. */
  efeitosSecundarios(): Promise<void>;
  /** Apaga a reivindicação; lança em erro. */
  liberar(chave: string): Promise<void>;
  /** processed: false, e o front mostra "pagamento confirmado"; lança em erro. */
  avisar(chave: string): Promise<void>;
}

const mensagem = (erro: unknown): string => (erro instanceof Error ? erro.message : String(erro));

export async function processarPagamentoAprovado(
  portas: PortasDoPagamento,
  chave: string,
): Promise<'processado' | 'repetido'> {
  if (await portas.jaProcessado(chave)) return 'repetido';
  if ((await portas.reivindicar(chave)) === 'conflito') return 'repetido';

  try {
    await portas.atualizarAssinatura();
  } catch (erro) {
    // Sem liberar, o reenvio da Cakto seria tratado como repetido e a assinatura nunca ativaria.
    try {
      await portas.liberar(chave);
    } catch (erroAoLiberar) {
      log('error', 'cakto.reivindicacao_presa', { transaction_id: chave, erro: mensagem(erroAoLiberar) });
    }
    throw erro;
  }

  await portas.efeitosSecundarios();

  try {
    await portas.avisar(chave);
  } catch (erro) {
    log('warn', 'cakto.notificacao_falhou', { transaction_id: chave, erro: mensagem(erro) });
  }
  return 'processado';
}
