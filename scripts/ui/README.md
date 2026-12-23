# Capturas de tela com o Supabase simulado

Gera imagens das telas sem backend: o Chromium do Playwright abre o `dist/` servido por `vite preview`, com uma sessão
falsa no `localStorage`, e todas as chamadas ao Supabase (`/auth/v1`, `/rest/v1`, RPCs, functions) são respondidas por
`fixtures.mjs`. Os dados são inventados (usuário com Empresa Pro ativo, perfis pessoal e empresarial, contas, cartão,
lançamentos pagos e pendentes, um parcelado e um vindo do WhatsApp); nada vem de produção.

```bash
npm run build                                  # as capturas usam o dist/
node scripts/ui/capturas.mjs /contas           # uma ou mais rotas; padrão: /contas
rm -rf dist                                    # dist/ não é versionado
```

- **Saída:** `$CAPTURAS_DIR` (padrão `/tmp/financy-capturas`), um arquivo por combinação:
  `<rota>-<claro|escuro>-<desktop|celular>.png` (desktop 1440x900; celular = iPhone 13). O script avisa se a página
  tiver rolagem horizontal.
- **Diálogos:** `CAPTURAS_CLIQUE="Revisar" node scripts/ui/capturas.mjs /contas` clica no botão com esse nome (regex) antes de
  capturar; o arquivo ganha o sufixo `-clique`. Na rota `/contas`, "Revisar" abre a revisão do extrato importado.
- **Perfil:** `CAPTURAS_PERFIL=personal|business node scripts/ui/capturas.mjs /dashboard` troca o perfil atual das fixtures
  (padrão `business`, "Ateliê Exemplo"; `personal` é "Pessoal"). Contas, lançamentos e transferências pertencem ao perfil
  escolhido, então os dois modos mostram os mesmos dados com o menu de cada um. Com a variável definida, o arquivo ganha
  o sufixo `-personal` ou `-business`; para fotografar os dois, rode duas vezes.
- **Onboarding:** `CAPTURAS_ONBOARDING=1 CAPTURAS_PERFIL=personal node scripts/ui/capturas.mjs /dashboard` responde sem
  `onboarding_data` (o app mostra o onboarding) e abre no passo 1, 2 ou 3 com um rascunho preenchido
  (`rascunhoDoOnboarding` em `fixtures.mjs`); o arquivo ganha o sufixo `-passo<n>`. Com `CAPTURAS_CLIQUE="Continuar"`
  dá para ver o passo seguinte ou os erros dos campos.
- **Porta:** `CAPTURAS_PORTA` (padrão 4173). O preview sobe em `127.0.0.1` (o bloco `server` do `vite.config.ts` usa `::`,
  que não existe em alguns ambientes).
- **Playwright:** precisa estar instalado (`require('playwright')`) com o Chromium; o script não instala nada.
- **Rede:** só `127.0.0.1` e o host do Supabase (simulado) são atendidos; o resto é bloqueado.
- **Tabela ou RPC nova:** o script imprime "Sem simulação" para o que respondeu vazio; acrescente a resposta em `fixtures.mjs`.
