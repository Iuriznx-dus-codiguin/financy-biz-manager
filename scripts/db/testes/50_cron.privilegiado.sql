-- A-04: os jobs que chamam functions enviam x-cron-secret lido do Vault; o de recorrências chama SQL.
SELECT vault.create_secret('segredo-de-teste', 'cron_secret');

DO $$
DECLARE
  j record;
  r record;
BEGIN
  FOR j IN SELECT * FROM cron.job WHERE jobname IN ('daily-transaction-reminder', 'process-scheduled-webhooks-daily') LOOP
    EXECUTE j.command;
  END LOOP;

  IF (SELECT count(*) FROM net.requisicoes) <> 2 THEN RAISE EXCEPTION 'FALHA: jobs não chamaram as functions'; END IF;
  FOR r IN SELECT * FROM net.requisicoes LOOP
    IF r.headers ->> 'x-cron-secret' <> 'segredo-de-teste' THEN
      RAISE EXCEPTION 'FALHA: % sem x-cron-secret', r.url;
    END IF;
    IF r.headers ->> 'Authorization' NOT LIKE 'Bearer eyJ%' THEN
      RAISE EXCEPTION 'FALHA: % sem a chave do gateway', r.url;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM net.requisicoes WHERE url LIKE '%/daily-transaction-reminder')
     OR NOT EXISTS (SELECT 1 FROM net.requisicoes WHERE url LIKE '%/process-scheduled-webhooks') THEN
    RAISE EXCEPTION 'FALHA: URLs dos jobs mudaram';
  END IF;
  IF (SELECT schedule FROM cron.job WHERE jobname = 'daily-transaction-reminder') <> '0 23 * * *'
     OR (SELECT schedule FROM cron.job WHERE jobname = 'process-scheduled-webhooks-daily') <> '0 10 * * *' THEN
    RAISE EXCEPTION 'FALHA: horários dos jobs mudaram';
  END IF;

  -- recorrências: executa o comando do job de verdade
  EXECUTE (SELECT command FROM cron.job WHERE jobname = 'process-recurring-transactions');
END $$;

-- O Vault de produção guarda o segredo como 'cron_secret_token': sem 'cron_secret', o header leva esse valor.
DELETE FROM vault.secrets WHERE name = 'cron_secret';
SELECT vault.create_secret('segredo-do-token', 'cron_secret_token');
DO $$
DECLARE
  j record;
BEGIN
  DELETE FROM net.requisicoes;
  FOR j IN SELECT * FROM cron.job WHERE jobname IN ('daily-transaction-reminder', 'process-scheduled-webhooks-daily') LOOP
    EXECUTE j.command;
  END LOOP;
  IF (SELECT count(*) FROM net.requisicoes) <> 2 THEN RAISE EXCEPTION 'FALHA: jobs não chamaram as functions'; END IF;
  IF EXISTS (SELECT 1 FROM net.requisicoes WHERE headers ->> 'x-cron-secret' IS DISTINCT FROM 'segredo-do-token') THEN
    RAISE EXCEPTION 'FALHA: com só cron_secret_token no Vault o header não leva o segredo';
  END IF;

  -- sem nenhum dos dois, o header vai vazio (a function responde 401: falha fechada)
  DELETE FROM vault.secrets WHERE name = 'cron_secret_token';
  DELETE FROM net.requisicoes;
  FOR j IN SELECT * FROM cron.job WHERE jobname IN ('daily-transaction-reminder', 'process-scheduled-webhooks-daily') LOOP
    EXECUTE j.command;
  END LOOP;
  IF (SELECT count(*) FROM net.requisicoes) <> 2
     OR EXISTS (SELECT 1 FROM net.requisicoes WHERE headers ->> 'x-cron-secret' IS DISTINCT FROM '') THEN
    RAISE EXCEPTION 'FALHA: sem segredo no Vault o header deveria ir vazio';
  END IF;
END $$;
