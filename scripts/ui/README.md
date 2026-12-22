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
- **Porta:** `CAPTURAS_PORTA` (padrão 4173). O preview sobe em `127.0.0.1` (o bloco `server` do `vite.config.ts` usa `::`,
  que não existe em alguns ambientes).
- **Playwright:** precisa estar instalado (`require('playwright')`) com o Chromium; o script não instala nada.
- **Rede:** só `127.0.0.1` e o host do Supabase (simulado) são atendidos; o resto é bloqueado.
- **Tabela ou RPC nova:** o script imprime "Sem simulação" para o que respondeu vazio; acrescente a resposta em `fixtures.mjs`.
