# Financy — Open Finance: base pronta e agregadores

> Nenhum banco é sincronizado hoje e nenhum agregador foi contratado. Este documento registra o que já existe no
> código, quanto custa contratar um agregador e o que fazer quando contratar (spec §9.2 e §17).

## 1. O que já existe

| Peça | Estado | Onde |
|---|---|---|
| `conexoes_bancarias` (provedor, id do item no agregador, instituição, status `ativa`/`expirada`/`erro`/`revogada`, último sync, validade do consentimento) | Tabela **vazia**. Só o backend (`service_role`) cria e altera; o dono lê e apaga. | `supabase/migrations/20261217120300_importacao_open_finance.sql` |
| `contas_financeiras.provedor`, `id_externo` e `conexao_id` | Colunas opcionais, sem uso. | `supabase/migrations/20261217120100_contas_e_lancamentos.sql` e `20261217120300_importacao_open_finance.sql` |
| `transacoes_externas`: área de revisão (valor com sinal, status `pendente`/`importada`/`ignorada`) | Em uso pela importação de extrato. Única por `(conta_id, provedor, id_externo)`. | `supabase/migrations/20261217120300_importacao_open_finance.sql` |
| RPC `confirmar_importacao` | Cria receita ou despesa paga na conta; origem `importacao` (ofx/csv) ou `open_finance` (qualquer outro provedor). Exige assinatura ativa. | idem |
| Importação OFX, CSV e planilha, com revisão, sugestão de categoria pelo histórico e aviso de possível duplicado | Em uso em Contas e cartões. | `src/features/contas/importacao/`, `supabase/functions/_shared/ofx.ts` |

## 2. Agregadores

Valores de referência de dezembro de 2026; confirme com o fornecedor.

| Agregador | Preço |
|---|---|
| Pluggy | cerca de R$ 2.500/mês, com até 500 conexões |
| Belvo | R$ 1.500 a 6.000/mês |
| TecnoSpeed | R$ 1.500 + R$ 540/mês |
| Klavi | sob consulta |

**Conta de equilíbrio.** A conexão bancária será um adicional de cerca de R$ 14,90/mês. São precisos cerca de
**170 assinantes** com o adicional para cobrir uma mensalidade de R$ 2.500. A conta não considera taxas de pagamento,
impostos, suporte nem conexões acima do limite do contrato.

## 3. Requisitos

- **LGPD:** finalidade declarada, base legal por consentimento, política de privacidade citando o agregador, contrato
  de operador com o fornecedor e guardar só o necessário (inclusive em `transacoes_externas.payload`). Apagar o perfil
  ou os dados do usuário já leva conexões e transações (chaves com `ON DELETE CASCADE`), mas é preciso também revogar o
  item no agregador.
- **Consentimento:** pedido no fluxo do agregador, com validade gravada em `consentimento_expira_em`, aviso antes de
  vencer e botão para desconectar que revoga no agregador e apaga a conexão. Senha de banco nunca passa pelo Financy.
- **Webhook de sync:** endpoint próprio para o agregador avisar sobre transações novas, erro e expiração, com
  assinatura conferida e reenvio sem efeito duplicado.
- **Secrets com falha fechada:** credenciais e segredo do webhook só nas functions; sem o secret a function recusa a
  chamada (`variavel()` em `supabase/functions/_shared/supabase.ts`). O front não ganha variável de ambiente nova.

## 4. Passo a passo da integração

1. Contratar o agregador e criar o ambiente de teste.
2. **Function de sync** (nova): autentica no agregador, cria a linha em `conexoes_bancarias` depois do consentimento,
   busca contas e transações e atende o webhook. Ações do usuário exigem assinatura ativa, o adicional e a posse do
   perfil (`supabase/functions/_shared/acesso.ts`).
3. **Contas:** o usuário associa cada conta do banco a uma conta do perfil; gravar `provedor`, `id_externo` e
   `conexao_id` em `contas_financeiras`.
4. **Mapeamento para `transacoes_externas`:** `conta_id` (conta associada), `provedor` (nome do agregador),
   `id_externo` (id da transação no agregador), `data`, `descricao`, `valor` (positivo entra, negativo sai),
   `status = 'pendente'`, `categoria_sugerida` e `payload`. Inserir com `ON CONFLICT DO NOTHING`.
5. **Mesma revisão da importação:** a tela de revisão e `confirmar_importacao` já atendem (origem `open_finance`).
   Dois pontos precisam ser resolvidos antes de publicar:
   - a deduplicação é por provedor: a mesma transação importada antes por OFX não é barrada, só avisada como possível
     duplicado;
   - `confirmar_importacao` só cria receita ou despesa: pagamento de fatura e transferência entre contas do próprio
     usuário precisam ser ignorados na revisão ou tratados como transferência, senão contam em dobro.
6. **Adicional no catálogo** (`supabase/functions/_shared/planos.ts`): recurso novo, preço e oferta na Cakto. O
   `cakto-webhook` hoje só entende planos: a venda de um adicional precisa de tratamento próprio, para não substituir o
   plano do cliente.
7. Testar no ambiente de teste do agregador (sync, reenvio, expiração, desconexão) e só então publicar a oferta.

## 5. O que não entra antes da contratação

- Function de sync, webhook do agregador e secrets dele.
- Botão "conectar banco" ou tela de conexões.
- Menção a Open Finance ou ao adicional na oferta, na Central de Ajuda, no tour ou no suporte.
